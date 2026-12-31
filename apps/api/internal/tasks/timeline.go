package tasks

import (
	"context"
	"errors"
	"slices"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/api/internal/authz"
	"github.com/palemo/palemo/api/internal/org"
	"github.com/palemo/palemo/api/internal/platform/apperr"
	"github.com/palemo/palemo/api/internal/platform/db/q"
	"github.com/palemo/palemo/api/internal/platform/intconv"
	"github.com/palemo/palemo/api/internal/platform/pagination"
)

const (
	MaxTimelineDays    = 400
	TimelineByStatus   = "status"
	TimelineByAssignee = "assignee"
)

type TimelineFilter struct {
	ListFilter
	Range   DateRange
	GroupBy string
}

func (r DateRange) FitsTimeline() bool {
	return !r.To.Before(r.From) && r.To.Before(r.From.AddDate(0, 0, MaxTimelineDays))
}

type TimelineGroup struct {
	Key      string
	Status   string
	Assignee *org.Person
	Total    int32
}

type TimelineRow struct {
	Group  string
	Row    int32
	TaskID uuid.UUID
}

type Timeline struct {
	Groups       []TimelineGroup
	Rows         []TimelineRow
	Tasks        []Task
	UndatedTotal int32
	FirstDate    *time.Time
	LastDate     *time.Time
	NextCursor   *string
}

func (s *Service) Timeline(ctx context.Context, f TimelineFilter, lq org.ListQuery) (Timeline, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Timeline{}, err
	}
	projectID := *f.ProjectID
	today := s.Today()
	byPeople := f.GroupBy == TimelineByAssignee
	out := Timeline{Groups: []TimelineGroup{}, Rows: []TimelineRow{}, Tasks: []Task{}}
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		divisionID, err := qq.PinProjectTarget(ctx, q.PinProjectTargetParams{TenantID: p.TenantID, ID: projectID})
		if errors.Is(err, pgx.ErrNoRows) {
			return apperr.ErrNotFound
		}
		if err != nil {
			return err
		}
		if err := authz.Require(ctx, authz.ActionProjectRead, authz.Resource{DivisionID: divisionID}); err != nil {
			return err
		}
		if err := liveDivision(ctx, qq, p.TenantID, divisionID); err != nil {
			return err
		}
		filters := pagination.Filters{"project_id": projectID.String(), "group_by": f.GroupBy,
			"from": dueKey(pgDate(f.Range.From)), "to": dueKey(pgDate(f.Range.To)),
			"assignee_id": optID(f.AssigneeID), "label_id": optID(f.LabelID), "status": statusKey(f.Statuses),
			"due": f.Due}
		if f.Unassigned {
			filters["unassigned"] = "true"
		}
		if f.Q != nil {
			filters["q"] = *f.Q
		}
		ts, err := resolveSearch(ctx, qq, p.TenantID, divisionID, f.Q, false)
		if err != nil {
			return err
		}
		a := listArgs(f.ListFilter, p, divisionID, ts, today)
		filters["due_from"], filters["due_to"] = dueKey(a.DueFrom), dueKey(a.DueTo)
		fh := pagination.FilterHash("timeline:board_rank,id", filters)
		cur, err := pagination.Decode(lq.Cursor, fh)
		if err != nil {
			return err
		}
		rank, after := "", uuid.Nil()
		if !cur.IsZero() {
			if cur.Dir != pagination.Next || len(cur.Values) > 1 {
				return pagination.ErrInvalidCursor
			}
			if len(cur.Values) == 1 {
				rank = cur.Values[0]
			} else {
				at, err := qq.TaskBoardNeighbors(ctx, q.TaskBoardNeighborsParams{TenantID: p.TenantID, Ids: []uuid.UUID{cur.ID}})
				if err != nil {
					return err
				}
				if len(at) != 1 {
					return pagination.ErrInvalidCursor
				}
				rank = at[0].BoardRank
			}
			after = cur.ID
		}
		page, err := qq.ListTimelineTasks(ctx, q.ListTimelineTasksParams{TenantID: a.TenantID, DivisionID: divisionID, ProjectID: projectID,
			Statuses: a.Statuses, OnlyOpen: a.OnlyOpen, ByIds: a.ByIds, MatchIds: a.MatchIds, ByText: a.ByText, Q: a.Q,
			ByAssignee: a.ByAssignee, AssigneeID: a.AssigneeID, Unassigned: a.Unassigned, ByLabel: a.ByLabel, LabelID: a.LabelID,
			DueFrom: a.DueFrom, DueTo: a.DueTo, RangeFrom: pgDate(f.Range.From), RangeTo: pgDate(f.Range.To),
			AfterRank: rank, AfterID: after, RowLimit: intconv.SaturateInt32(lq.Limit + 1)})
		if err != nil {
			return err
		}
		if len(page) > lq.Limit {
			page = page[:lq.Limit]
			last := page[len(page)-1]
			c := pagination.Cursor{Dir: pagination.Next, ID: last.ID}
			if len(last.BoardRank) <= pagination.MaxValueLen {
				c.Values = []string{last.BoardRank}
			}
			next, err := pagination.Encode(c, fh)
			if err != nil {
				return err
			}
			out.NextCursor = &next
		}
		ids := make([]uuid.UUID, 0, len(page))
		for _, r := range page {
			ids = append(ids, r.ID)
		}
		byID, err := s.tasksByID(ctx, qq, p, divisionID, ids)
		if err != nil {
			return err
		}
		for _, id := range ids {
			if t, ok := byID[id]; ok {
				out.Tasks = append(out.Tasks, t)
			}
		}
		if len(ids) > 0 {
			rows, err := qq.ListTimelineRows(ctx, q.ListTimelineRowsParams{TenantID: a.TenantID, DivisionID: divisionID, ProjectID: projectID,
				Statuses: a.Statuses, OnlyOpen: a.OnlyOpen, ByIds: a.ByIds, MatchIds: a.MatchIds, ByText: a.ByText, Q: a.Q,
				ByAssignee: a.ByAssignee, AssigneeID: a.AssigneeID, Unassigned: a.Unassigned, ByLabel: a.ByLabel, LabelID: a.LabelID,
				DueFrom: a.DueFrom, DueTo: a.DueTo, ByPeople: byPeople, PageIds: ids})
			if err != nil {
				return err
			}
			for _, r := range rows {
				out.Rows = append(out.Rows, TimelineRow{Group: r.GroupKey, Row: r.RowIndex, TaskID: r.TaskID})
			}
		}
		groups, err := qq.ListTimelineGroups(ctx, q.ListTimelineGroupsParams{TenantID: a.TenantID, DivisionID: divisionID, ProjectID: projectID,
			Statuses: a.Statuses, OnlyOpen: a.OnlyOpen, ByIds: a.ByIds, MatchIds: a.MatchIds, ByText: a.ByText, Q: a.Q,
			ByAssignee: a.ByAssignee, AssigneeID: a.AssigneeID, Unassigned: a.Unassigned, ByLabel: a.ByLabel, LabelID: a.LabelID,
			DueFrom: a.DueFrom, DueTo: a.DueTo, ByPeople: byPeople})
		if err != nil {
			return err
		}
		out.fillGroups(groups, byPeople)
		out.UndatedTotal, err = qq.CountTimelineUndated(ctx, q.CountTimelineUndatedParams{TenantID: a.TenantID, DivisionID: divisionID, ProjectID: projectID,
			Statuses: a.Statuses, OnlyOpen: a.OnlyOpen, ByIds: a.ByIds, MatchIds: a.MatchIds, ByText: a.ByText, Q: a.Q,
			ByAssignee: a.ByAssignee, AssigneeID: a.AssigneeID, Unassigned: a.Unassigned, ByLabel: a.ByLabel, LabelID: a.LabelID,
			DueFrom: a.DueFrom, DueTo: a.DueTo})
		return err
	})
	return out, err
}

func (t *Timeline) fillGroups(rows []q.ListTimelineGroupsRow, byPeople bool) {
	for _, r := range rows {
		g := TimelineGroup{Key: r.GroupKey, Total: r.Total}
		switch {
		case !byPeople:
			g.Status = r.GroupKey
		case r.UserID != nil:
			who := person(*r.UserID, r.DisplayName.String, r.TenantRole)
			g.Assignee = &who
		}
		t.Groups = append(t.Groups, g)
		if d := datePtr(r.FirstDate); d != nil && (t.FirstDate == nil || d.Before(*t.FirstDate)) {
			t.FirstDate = d
		}
		if d := datePtr(r.LastDate); d != nil && (t.LastDate == nil || d.After(*t.LastDate)) {
			t.LastDate = d
		}
	}
	if !byPeople {
		slices.SortFunc(t.Groups, func(a, b TimelineGroup) int { return statusRank(a.Status) - statusRank(b.Status) })
	}
}
