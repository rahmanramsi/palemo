package collab

import (
	"context"
	"slices"
	"strconv"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/platform/pagination"
)

const (
	FilterAll       = "all"
	FilterUnread    = "unread"
	UnreadCountCap  = 100
	MaxReadSubjects = 100
)

const (
	SubjectTask         = "task"
	SubjectKpi          = "kpi"
	SubjectDivision     = "division"
	SubjectOrganization = "organization"
	ScopeDivision       = "division"
	ScopeOrganization   = "organization"
)

type Digest struct {
	OverdueTasks   int32
	PendingReviews int32
}

type Notification struct {
	ID         uuid.UUID
	Kind       string
	Actor      *Person
	CommentID  *uuid.UUID
	TaskStatus *string
	Digest     *Digest
	CreatedAt  time.Time
	Read       bool
}

type NotificationTask struct {
	ID    uuid.UUID
	Title string
}

type NotificationKpi struct {
	ID   uuid.UUID
	Name string
}

type NotificationDivision struct {
	ID   uuid.UUID
	Name string
}

type NotificationGroup struct {
	SubjectType string
	SubjectID   uuid.UUID
	Task        *NotificationTask
	Kpi         *NotificationKpi
	Division    *NotificationDivision
	Latest      Notification
	UnreadCount int32
	TotalCount  int32
}

type UnreadCount struct {
	Count  int32
	Capped bool
	ETag   string
}

type groupRow = q.ListNotificationGroupsBeforeRow

func commentKind(kind string) bool { return kind == KindMentioned || kind == KindCommentAdded }

type subjectRef struct {
	TaskID     *uuid.UUID
	KpiID      *uuid.UUID
	DivisionID *uuid.UUID
	Scope      string
}

func (r subjectRef) kind() string {
	switch {
	case r.TaskID != nil:
		return SubjectTask
	case r.KpiID != nil:
		return SubjectKpi
	case r.DivisionID != nil:
		return SubjectDivision
	case r.Scope == ScopeOrganization:
		return SubjectOrganization
	}
	return ""
}

type visibility struct {
	tasks     map[uuid.UUID]taskRef
	kpis      map[uuid.UUID]NotificationKpi
	divisions map[uuid.UUID]NotificationDivision
	org       bool
}

func (v visibility) visible(r subjectRef) bool {
	switch r.kind() {
	case SubjectTask:
		_, ok := v.tasks[*r.TaskID]
		return ok
	case SubjectKpi:
		_, ok := v.kpis[*r.KpiID]
		return ok
	case SubjectDivision:
		_, ok := v.divisions[*r.DivisionID]
		return ok
	case SubjectOrganization:
		return v.org
	}
	return false
}

func resolveSubjects(ctx context.Context, qq *q.Queries, p authz.Principal, refs []subjectRef) (visibility, error) {
	var taskIDs, kpiIDs, divisionIDs []uuid.UUID
	for _, r := range refs {
		switch r.kind() {
		case SubjectTask:
			taskIDs = appendUnique(taskIDs, *r.TaskID)
		case SubjectKpi:
			kpiIDs = appendUnique(kpiIDs, *r.KpiID)
		case SubjectDivision:
			divisionIDs = appendUnique(divisionIDs, *r.DivisionID)
		}
	}
	v := visibility{kpis: map[uuid.UUID]NotificationKpi{}, divisions: map[uuid.UUID]NotificationDivision{},
		org: p.SeesAllDivisions()}
	var err error
	if v.tasks, err = readableTasks(ctx, qq, p, taskIDs); err != nil {
		return v, err
	}
	if len(kpiIDs) > 0 {
		ks, err := qq.CollabKpis(ctx, q.CollabKpisParams{TenantID: p.TenantID, UserID: p.UserID, Ids: kpiIDs})
		if err != nil {
			return v, err
		}
		for _, k := range ks {
			if authz.Decide(p, authz.ActionKpiRead, authz.Resource{DivisionID: k.DivisionID, IsPIC: k.IsPic}).Allowed() {
				v.kpis[k.ID] = NotificationKpi{ID: k.ID, Name: k.Name}
			}
		}
	}
	if len(divisionIDs) > 0 {
		ds, err := qq.CollabDivisions(ctx, q.CollabDivisionsParams{TenantID: p.TenantID, Ids: divisionIDs})
		if err != nil {
			return v, err
		}
		scope := authz.DashboardDivisions(p)
		for _, d := range ds {
			if scope.All || slices.Contains(scope.IDs, d.ID) {
				v.divisions[d.ID] = NotificationDivision{ID: d.ID, Name: d.Name}
			}
		}
	}
	return v, nil
}

func appendUnique(ids []uuid.UUID, id uuid.UUID) []uuid.UUID {
	if slices.Contains(ids, id) {
		return ids
	}
	return append(ids, id)
}

func refOf(r groupRow) subjectRef {
	return subjectRef{TaskID: r.TaskID, KpiID: r.KpiID, DivisionID: r.DivisionID, Scope: r.DigestScope.String}
}

func subjectOf(r groupRow) uuid.UUID {
	if r.SubjectID == nil {
		return uuid.Nil()
	}
	return *r.SubjectID
}

func (s *Service) Inbox(ctx context.Context, filter string, cursor *string, limit int) (pagination.Page[NotificationGroup], error) {
	p, err := principal(ctx)
	if err != nil {
		return pagination.Page[NotificationGroup]{}, err
	}
	minUnread := int32(0)
	if filter == FilterUnread {
		minUnread = 1
	}
	var out pagination.Page[NotificationGroup]
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		fh := pagination.FilterHash("latest_at_desc", pagination.Filters{"filter": filter})
		resolve := func(id uuid.UUID) ([]string, error) {
			at, err := qq.NotificationGroupLatestAt(ctx, q.NotificationGroupLatestAtParams{TenantID: p.TenantID, RecipientID: p.UserID, SubjectID: id})
			if err != nil || !at.Valid {
				return nil, pagination.ErrInvalidCursor
			}
			return []string{pagination.TimeValue(at)}, nil
		}
		fetch := func(after []string, id uuid.UUID, lim int32, backward bool) ([]groupRow, error) {
			if backward {
				at, err := pagination.TimeBound(after, pagination.After)
				if err != nil {
					return nil, err
				}
				rs, err := qq.ListNotificationGroupsAfter(ctx, q.ListNotificationGroupsAfterParams{TenantID: p.TenantID,
					RecipientID: p.UserID, MinUnread: minUnread, AfterAt: at, AfterID: id, RowLimit: lim})
				return convRows(rs, func(r q.ListNotificationGroupsAfterRow) groupRow { return groupRow(r) }), err
			}
			shape := pagination.Before
			if after == nil {
				shape = pagination.Last
				id = uuid.Max()
			}
			at, err := pagination.TimeBound(after, shape)
			if err != nil {
				return nil, err
			}
			return qq.ListNotificationGroupsBefore(ctx, q.ListNotificationGroupsBeforeParams{TenantID: p.TenantID,
				RecipientID: p.UserID, MinUnread: minUnread, BeforeAt: at, BeforeID: id, RowLimit: lim})
		}
		key := func(r groupRow) ([]string, uuid.UUID) {
			return []string{pagination.TimeValue(r.LatestAt)}, subjectOf(r)
		}
		page, err := pagination.Keyset(cursor, limit, fh, key, resolve, fetch)
		if err != nil {
			return err
		}
		refs := make([]subjectRef, 0, len(page.Items))
		actorIDs := []uuid.UUID{}
		for _, r := range page.Items {
			refs = append(refs, refOf(r))
			if r.ActorID != nil {
				actorIDs = append(actorIDs, *r.ActorID)
			}
		}
		vis, err := resolveSubjects(ctx, qq, p, refs)
		if err != nil {
			return err
		}
		names, err := qq.CollabUserNames(ctx, q.CollabUserNamesParams{TenantID: p.TenantID, Ids: actorIDs})
		if err != nil {
			return err
		}
		people := make(map[uuid.UUID]Person, len(names))
		for _, n := range names {
			people[n.ID] = Person{ID: n.ID, Name: n.DisplayName, Role: n.Role}
		}
		items := make([]NotificationGroup, 0, len(page.Items))
		for _, r := range page.Items {
			items = append(items, groupFrom(r, vis, people))
		}
		out = pagination.Page[NotificationGroup]{Items: items, NextCursor: page.NextCursor, PrevCursor: page.PrevCursor}
		return nil
	})
	return out, err
}

func groupFrom(r groupRow, vis visibility, people map[uuid.UUID]Person) NotificationGroup {
	ref := refOf(r)
	g := NotificationGroup{SubjectType: ref.kind(), SubjectID: subjectOf(r), UnreadCount: r.UnreadCount, TotalCount: r.TotalCount,
		Latest: Notification{ID: r.ID, Kind: r.Kind, CreatedAt: r.CreatedAt.Time.UTC(), Read: r.ReadAt.Valid}}
	if r.TaskStatus.Valid {
		st := r.TaskStatus.String
		g.Latest.TaskStatus = &st
	}
	if r.OverdueCount.Valid && r.ReviewCount.Valid {
		g.Latest.Digest = &Digest{OverdueTasks: r.OverdueCount.Int32, PendingReviews: r.ReviewCount.Int32}
	}
	if vis.visible(ref) {
		switch g.SubjectType {
		case SubjectTask:
			t := vis.tasks[*ref.TaskID]
			g.Task = &NotificationTask{ID: t.ID, Title: t.Title}
			if commentKind(r.Kind) {
				c := r.SourceID
				g.Latest.CommentID = &c
			}
		case SubjectKpi:
			k := vis.kpis[*ref.KpiID]
			g.Kpi = &k
		case SubjectDivision:
			d := vis.divisions[*ref.DivisionID]
			g.Division = &d
		}
	} else {
		g.Latest.Digest = nil
	}
	if r.ActorID != nil {
		if a, ok := people[*r.ActorID]; ok {
			g.Latest.Actor = &a
		}
	}
	return g
}

func (s *Service) UnreadCount(ctx context.Context) (UnreadCount, error) {
	p, err := principal(ctx)
	if err != nil {
		return UnreadCount{}, err
	}
	var out UnreadCount
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		rows, err := qq.ListUnreadNotificationSubjects(ctx, q.ListUnreadNotificationSubjectsParams{TenantID: p.TenantID, RecipientID: p.UserID})
		if err != nil {
			return err
		}
		refs := make([]subjectRef, 0, len(rows))
		for _, r := range rows {
			refs = append(refs, subjectRef{TaskID: r.TaskID, KpiID: r.KpiID, DivisionID: r.DivisionID, Scope: r.DigestScope.String})
		}
		vis, err := resolveSubjects(ctx, qq, p, refs)
		if err != nil {
			return err
		}
		newest := uuid.Nil()
		for i, r := range rows {
			if vis.visible(refs[i]) {
				if out.Count == 0 {
					newest = r.ID
				}
				out.Count++
			}
		}
		out.Capped = len(rows) >= UnreadCountCap && out.Count >= UnreadCountCap
		out.ETag = `"` + strconv.Itoa(int(out.Count)) + "-" + newest.String() + `"`
		return nil
	})
	return out, err
}

func (s *Service) MarkRead(ctx context.Context, subjectIDs []uuid.UUID) error {
	p, err := principal(ctx)
	if err != nil {
		return err
	}
	return s.InTx(ctx, func(tx pgx.Tx) error {
		return q.New(tx).MarkNotificationsReadForSubjects(ctx, q.MarkNotificationsReadForSubjectsParams{TenantID: p.TenantID,
			RecipientID: p.UserID, SubjectIds: subjectIDs})
	})
}

func (s *Service) MarkAllRead(ctx context.Context) error {
	p, err := principal(ctx)
	if err != nil {
		return err
	}
	return s.InTx(ctx, func(tx pgx.Tx) error {
		return q.New(tx).MarkAllNotificationsRead(ctx, q.MarkAllNotificationsReadParams{TenantID: p.TenantID, RecipientID: p.UserID})
	})
}
