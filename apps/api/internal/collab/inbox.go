package collab

import (
	"context"
	"hash/fnv"
	"maps"
	"slices"
	"strconv"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/api/internal/authz"
	"github.com/palemo/palemo/api/internal/platform/apperr"
	"github.com/palemo/palemo/api/internal/platform/db/q"
	"github.com/palemo/palemo/api/internal/platform/intconv"
	"github.com/palemo/palemo/api/internal/platform/pagination"
	"github.com/palemo/palemo/api/internal/reviewroute"
	"github.com/palemo/palemo/api/internal/tasknum"
)

const (
	FilterAll       = "all"
	FilterUnread    = "unread"
	StateActive     = "active"
	StateArchived   = "archived"
	UnreadCountCap  = 100
	otherDivisions  = 100
	MaxReadSubjects = 100
	groupScanBudget = 2100
	groupScanChunk  = 51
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
	ID           uuid.UUID
	Kind         string
	Actor        *Person
	CommentID    *uuid.UUID
	TaskStatus   *string
	Digest       *Digest
	CreatedAt    time.Time
	ArchivedAt   *time.Time
	ReturnedAt   *time.Time
	SnoozedUntil *time.Time
	Read         bool
	NoteExcerpt  *string
}

type NotificationTask struct {
	ID     uuid.UUID
	Key    string
	Title  string
	Status string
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
	SubjectType          string
	SubjectID            uuid.UUID
	Task                 *NotificationTask
	Kpi                  *NotificationKpi
	Division             *NotificationDivision
	Latest               Notification
	ReceivedAt           time.Time
	UnreadCount          int32
	TotalCount           int32
	ArchivedAt           *time.Time
	ReturnedFromSnoozeAt *time.Time
	SnoozedUpdates       *int32
}

type groupQuery struct {
	tenantID, userID, divisionID uuid.UUID
	archived, unreadOnly         bool
}

type UnreadCount struct {
	Count             int32
	Capped            bool
	OtherDivisionIDs  []uuid.UUID
	ReviewDivisionIDs []uuid.UUID
	ETag              string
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
	v := visibility{tasks: map[uuid.UUID]taskRef{}, kpis: map[uuid.UUID]NotificationKpi{}, divisions: map[uuid.UUID]NotificationDivision{},
		org: p.SeesAllDivisions()}
	tasks, err := readableTasks(ctx, qq, p, taskIDs)
	if err != nil {
		return v, err
	}
	v.tasks = tasks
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
		for _, d := range ds {
			if authz.Can(p, authz.ActionDashboardDivision, authz.Resource{DivisionID: d.ID}) {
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

func subjectOf(r groupRow) uuid.UUID { return subjectOrNil(r.SubjectID) }

func subjectOrNil(id *uuid.UUID) uuid.UUID {
	if id == nil {
		return uuid.Nil()
	}
	return *id
}

func inboxScope(ctx context.Context, divisionID uuid.UUID, a authz.Action) (authz.Principal, uuid.UUID, error) {
	p, err := principal(ctx)
	if err != nil {
		return p, uuid.Nil(), err
	}
	sc, err := authz.DivisionScope(ctx, divisionID)
	if err != nil {
		return p, uuid.Nil(), err
	}
	if err := authz.Require(ctx, a, authz.Resource{DivisionID: sc.DivisionID}); err != nil {
		return p, uuid.Nil(), err
	}
	return p, sc.DivisionID, nil
}

func requireLiveDivision(ctx context.Context, qq *q.Queries, tenantID, divisionID uuid.UUID) error {
	live, err := qq.RefDivisions(ctx, q.RefDivisionsParams{TenantID: tenantID, Ids: []uuid.UUID{divisionID}})
	if err != nil {
		return err
	}
	if len(live) == 0 {
		return apperr.ErrNotFound
	}
	return nil
}

func (v visibility) merge(o visibility) visibility {
	maps.Copy(v.tasks, o.tasks)
	maps.Copy(v.kpis, o.kpis)
	maps.Copy(v.divisions, o.divisions)
	v.org = o.org
	return v
}

func (v visibility) listed(r subjectRef) bool {
	switch r.kind() {
	case SubjectTask, SubjectKpi:
		return v.visible(r)
	}
	return true
}

type groupFetch func(after []string, id uuid.UUID, lim int32, backward bool) ([]groupRow, error)

type groupScan struct {
	rows      []groupRow
	vis       visibility
	more      bool
	stopped   bool
	stopAfter []string
	stopID    uuid.UUID
}

func groupKey(r groupRow) ([]string, uuid.UUID) {
	return []string{pagination.TimeValue(r.SortAt)}, subjectOf(r)
}

func scanVisibleGroups(ctx context.Context, qq *q.Queries, p authz.Principal, cur pagination.Cursor, size int, fetch groupFetch) (groupScan, error) {
	out := groupScan{vis: visibility{tasks: map[uuid.UUID]taskRef{}, kpis: map[uuid.UUID]NotificationKpi{},
		divisions: map[uuid.UUID]NotificationDivision{}}}
	after, id := cur.Values, uuid.Nil()
	if !cur.IsZero() {
		id = cur.ID
	}
	backward := cur.Dir == pagination.Prev
	chunk := max(size+1, groupScanChunk)
	for scanned := 0; ; {
		raw, err := fetch(after, id, intconv.SaturateInt32(chunk), backward)
		if err != nil {
			return out, err
		}
		refs := make([]subjectRef, 0, len(raw))
		for _, r := range raw {
			refs = append(refs, refOf(r))
		}
		vis, err := resolveSubjects(ctx, qq, p, refs)
		if err != nil {
			return out, err
		}
		out.vis = out.vis.merge(vis)
		for i, r := range raw {
			if out.vis.listed(refs[i]) {
				out.rows = append(out.rows, r)
			}
			if len(out.rows) > size {
				out.rows, out.more = out.rows[:size], true
				return out, nil
			}
		}
		scanned += len(raw)
		if len(raw) < chunk {
			return out, nil
		}
		after, id = groupKey(raw[len(raw)-1])
		if scanned >= groupScanBudget {
			out.more, out.stopped, out.stopAfter, out.stopID = true, true, after, id
			return out, nil
		}
	}
}

func groupPage(cur pagination.Cursor, fh string, sc groupScan) (rows []groupRow, next, prev *string, err error) {
	backward := cur.Dir == pagination.Prev
	rows = sc.rows
	if backward {
		slices.Reverse(rows)
	}
	encode := func(dir pagination.Direction, vals []string, id uuid.UUID) (*string, error) {
		s, err := pagination.Encode(pagination.Cursor{Dir: dir, Values: vals, ID: id}, fh)
		if err != nil {
			return nil, err
		}
		return &s, nil
	}
	at := func(i int) ([]string, uuid.UUID) { return groupKey(rows[i]) }
	type end struct {
		ok   bool
		vals []string
		id   uuid.UUID
	}
	var newer, older end
	if len(rows) > 0 {
		v, i := at(0)
		newer = end{true, v, i}
		v, i = at(len(rows) - 1)
		older = end{true, v, i}
	} else if !cur.IsZero() {
		newer = end{true, cur.Values, cur.ID}
		older = newer
	}
	hasOlder, hasNewer := sc.more, !cur.IsZero()
	if backward {
		hasOlder, hasNewer = !cur.IsZero(), sc.more
	}
	if sc.stopped {
		if backward {
			newer = end{true, sc.stopAfter, sc.stopID}
		} else {
			older = end{true, sc.stopAfter, sc.stopID}
		}
	}
	if hasOlder && older.ok {
		if next, err = encode(pagination.Next, older.vals, older.id); err != nil {
			return nil, nil, nil, err
		}
	}
	if hasNewer && newer.ok {
		if prev, err = encode(pagination.Prev, newer.vals, newer.id); err != nil {
			return nil, nil, nil, err
		}
	}
	return rows, next, prev, nil
}

func (s *Service) Inbox(ctx context.Context, divisionID uuid.UUID, state, filter string, cursor *string, limit int) (pagination.Page[NotificationGroup], error) {
	p, divisionID, err := inboxScope(ctx, divisionID, authz.ActionMeRead)
	if err != nil {
		return pagination.Page[NotificationGroup]{}, err
	}
	archived, unreadOnly := state == StateArchived, filter == FilterUnread
	sort := "received_at_desc"
	if archived {
		sort = "archived_at_desc"
	}
	fh := pagination.FilterHash(sort, pagination.Filters{"filter": filter, "state": state, "division_id": divisionID.String()})
	cur, err := pagination.Decode(cursor, fh)
	if err != nil {
		return pagination.Page[NotificationGroup]{}, err
	}
	if !cur.IsZero() && len(cur.Values) == 0 {
		return pagination.Page[NotificationGroup]{}, pagination.ErrInvalidCursor
	}
	size := limit
	if size < 1 || size > pagination.MaxLimit {
		size = pagination.DefaultLimit
	}
	var out pagination.Page[NotificationGroup]
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if err := requireLiveDivision(ctx, qq, p.TenantID, divisionID); err != nil {
			return err
		}
		gq := groupQuery{tenantID: p.TenantID, userID: p.UserID, divisionID: divisionID, archived: archived, unreadOnly: unreadOnly}
		sc, err := scanVisibleGroups(ctx, qq, p, cur, size, groupFetcher(ctx, qq, gq))
		if err != nil {
			return err
		}
		rows, next, prev, err := groupPage(cur, fh, sc)
		if err != nil {
			return err
		}
		actorIDs := []uuid.UUID{}
		for _, r := range rows {
			if r.ActorID != nil {
				actorIDs = appendUnique(actorIDs, *r.ActorID)
			}
		}
		names, err := qq.CollabUserNames(ctx, q.CollabUserNamesParams{TenantID: p.TenantID, Ids: actorIDs})
		if err != nil {
			return err
		}
		people := make(map[uuid.UUID]Person, len(names))
		for _, n := range names {
			people[n.ID] = Person{ID: n.ID, Name: n.DisplayName, TenantRole: n.TenantRole.String}
		}
		notices := make([]reviewNotice, 0, len(rows))
		for _, r := range rows {
			if ref := refOf(r); ref.TaskID != nil && sc.vis.visible(ref) {
				notices = append(notices, reviewNotice{kind: r.Kind, reviewID: r.SourceID, taskID: *ref.TaskID})
			}
		}
		excerpts, err := reviewExcerpts(ctx, qq, p.TenantID, notices)
		if err != nil {
			return err
		}
		items := make([]NotificationGroup, 0, len(rows))
		for _, r := range rows {
			g := groupFrom(r, sc.vis, people)
			if r.TaskID != nil {
				g.Latest.NoteExcerpt = excerpts[reviewNotice{kind: r.Kind, reviewID: r.SourceID, taskID: *r.TaskID}]
			}
			if archived {
				g.ArchivedAt = tsPtr(r.SortAt)
			}
			items = append(items, g)
		}
		out = pagination.Page[NotificationGroup]{Items: items, NextCursor: next, PrevCursor: prev}
		return nil
	})
	return out, err
}

func groupFetcher(ctx context.Context, qq *q.Queries, g groupQuery) groupFetch {
	return func(after []string, id uuid.UUID, lim int32, backward bool) ([]groupRow, error) {
		if backward {
			at, err := pagination.TimeBound(after, pagination.After)
			if err != nil {
				return nil, err
			}
			if g.archived {
				rs, err := qq.ListArchivedNotificationGroupsAfter(ctx, q.ListArchivedNotificationGroupsAfterParams{TenantID: g.tenantID,
					RecipientID: g.userID, DivisionID: g.divisionID, AfterAt: at, AfterID: id, UnreadOnly: g.unreadOnly, RowLimit: lim})
				return convRows(rs, func(r q.ListArchivedNotificationGroupsAfterRow) groupRow { return groupRow(r) }), err
			}
			rs, err := qq.ListNotificationGroupsAfter(ctx, q.ListNotificationGroupsAfterParams{TenantID: g.tenantID,
				RecipientID: g.userID, DivisionID: g.divisionID, AfterAt: at, AfterID: id, UnreadOnly: g.unreadOnly, RowLimit: lim})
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
		if g.archived {
			rs, err := qq.ListArchivedNotificationGroupsBefore(ctx, q.ListArchivedNotificationGroupsBeforeParams{TenantID: g.tenantID,
				RecipientID: g.userID, DivisionID: g.divisionID, BeforeAt: at, BeforeID: id, UnreadOnly: g.unreadOnly, RowLimit: lim})
			return convRows(rs, func(r q.ListArchivedNotificationGroupsBeforeRow) groupRow { return groupRow(r) }), err
		}
		return qq.ListNotificationGroupsBefore(ctx, q.ListNotificationGroupsBeforeParams{TenantID: g.tenantID,
			RecipientID: g.userID, DivisionID: g.divisionID, BeforeAt: at, BeforeID: id, UnreadOnly: g.unreadOnly, RowLimit: lim})
	}
}

func groupFrom(r groupRow, vis visibility, people map[uuid.UUID]Person) NotificationGroup {
	ref := refOf(r)
	g := NotificationGroup{SubjectType: ref.kind(), SubjectID: subjectOf(r), UnreadCount: r.UnreadCount, TotalCount: r.TotalCount,
		ReceivedAt: r.LatestAt.Time.UTC(), Latest: Notification{ID: r.ID, Kind: r.Kind, CreatedAt: r.CreatedAt.Time.UTC(),
			ArchivedAt: tsPtr(r.ArchivedAt), ReturnedAt: tsPtr(r.ReturnedAt), Read: r.ReadAt.Valid}}
	if r.TaskStatus.Valid {
		st := r.TaskStatus.String
		g.Latest.TaskStatus = &st
	}
	if r.SnoozeReturnedAt.Valid && r.SnoozedUpdates.Valid {
		g.ReturnedFromSnoozeAt = tsPtr(r.SnoozeReturnedAt)
		n := r.SnoozedUpdates.Int32
		g.SnoozedUpdates = &n
	}
	if r.OverdueCount.Valid && r.ReviewCount.Valid {
		g.Latest.Digest = &Digest{OverdueTasks: r.OverdueCount.Int32, PendingReviews: r.ReviewCount.Int32}
	}
	if vis.visible(ref) {
		switch g.SubjectType {
		case SubjectTask:
			t := vis.tasks[*ref.TaskID]
			g.Task = &NotificationTask{ID: t.ID, Key: tasknum.Key(t.TaskPrefix, t.Number), Title: t.Title, Status: t.Status}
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

func (s *Service) UnreadCount(ctx context.Context, divisionID uuid.UUID) (UnreadCount, error) {
	p, divisionID, err := inboxScope(ctx, divisionID, authz.ActionMeRead)
	if err != nil {
		return UnreadCount{}, err
	}
	var out UnreadCount
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if err := requireLiveDivision(ctx, qq, p.TenantID, divisionID); err != nil {
			return err
		}
		var rows []q.ListUnreadNotificationSubjectsRow
		var vis visibility
		visible := 0
		for _, lim := range []int32{UnreadCountCap + 1, groupScanBudget + 1} {
			rows, err = qq.ListUnreadNotificationSubjects(ctx, q.ListUnreadNotificationSubjectsParams{TenantID: p.TenantID,
				RecipientID: p.UserID, DivisionID: divisionID, RowLimit: lim})
			if err != nil {
				return err
			}
			refs := make([]subjectRef, 0, len(rows))
			for _, r := range rows {
				refs = append(refs, subjectRef{TaskID: r.TaskID, KpiID: r.KpiID, DivisionID: r.DivisionID, Scope: r.DigestScope.String})
			}
			if vis, err = resolveSubjects(ctx, qq, p, refs); err != nil {
				return err
			}
			visible = 0
			for _, r := range refs {
				if vis.listed(r) {
					visible++
				}
			}
			if visible > UnreadCountCap || len(rows) < int(lim) {
				break
			}
		}
		newest, newestAt := uuid.Nil(), int64(0)
		for _, r := range rows {
			if vis.listed(subjectRef{TaskID: r.TaskID, KpiID: r.KpiID, DivisionID: r.DivisionID, Scope: r.DigestScope.String}) {
				newest, newestAt = subjectOrNil(r.SubjectID), r.LatestAt.Time.UnixMicro()
				break
			}
		}
		out.Count = intconv.SaturateInt32(min(visible, UnreadCountCap))
		out.Capped = visible > UnreadCountCap
		out.OtherDivisionIDs, err = otherDivisionsWithUnread(ctx, qq, p, divisionID)
		if err != nil {
			return err
		}
		if out.ReviewDivisionIDs, err = otherDivisionsWithPendingReview(ctx, qq, p, divisionID); err != nil {
			return err
		}
		out.ETag = `"` + divisionID.String() + "-" + strconv.Itoa(int(out.Count)) + "-" + newest.String() + "-" +
			strconv.FormatInt(newestAt, 10) + "-" + fingerprint(out.OtherDivisionIDs) + "-" + fingerprint(out.ReviewDivisionIDs) + `"`
		return nil
	})
	return out, err
}

func otherDivisionsWithUnread(ctx context.Context, qq *q.Queries, p authz.Principal, active uuid.UUID) ([]uuid.UUID, error) {
	ids, err := qq.ListOtherDivisionsWithUnread(ctx, q.ListOtherDivisionsWithUnreadParams{TenantID: p.TenantID, RecipientID: p.UserID,
		ActiveDivisionID: active, SeesAllDivisions: p.SeesAllDivisions(), MemberDivisionIds: memberDivisions(p), RowLimit: otherDivisions})
	if err != nil {
		return nil, err
	}
	return slices.DeleteFunc(ids, func(id uuid.UUID) bool { return !p.CanReadDivision(id) }), nil
}

func otherDivisionsWithPendingReview(ctx context.Context, qq *q.Queries, p authz.Principal, active uuid.UUID) ([]uuid.UUID, error) {
	ids, err := qq.ListOtherDivisionsWithPendingReview(ctx, q.ListOtherDivisionsWithPendingReviewParams{TenantID: p.TenantID, UserID: p.UserID,
		ActiveDivisionID: active, SupervisedDivisionIds: p.SupervisedDivisions(), RolePool: string(reviewroute.RolePool(p)),
		SeesAllDivisions: p.SeesAllDivisions(), MemberDivisionIds: memberDivisions(p), RowLimit: otherDivisions})
	if err != nil {
		return nil, err
	}
	return slices.DeleteFunc(ids, func(id uuid.UUID) bool { return !p.CanReadDivision(id) }), nil
}

func memberDivisions(p authz.Principal) []uuid.UUID {
	members := make([]uuid.UUID, 0, len(p.Memberships))
	for _, m := range p.Memberships {
		members = append(members, m.DivisionID)
	}
	return members
}

func fingerprint(ids []uuid.UUID) string {
	h := fnv.New64a()
	for _, id := range ids {
		h.Write([]byte(id.String()))
	}
	return strconv.FormatUint(h.Sum64(), 36)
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
