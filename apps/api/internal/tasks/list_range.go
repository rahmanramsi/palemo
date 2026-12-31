package tasks

import (
	"context"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/palemo/palemo/api/internal/authz"
	"github.com/palemo/palemo/api/internal/platform/db/q"
	"github.com/palemo/palemo/api/internal/tasknum"
)

const (
	MaxRangeDays = 42
	orderRange   = "range_due_id"
)

type DateRange struct {
	From time.Time
	To   time.Time
}

func (r DateRange) Valid() bool {
	return !r.To.Before(r.From) && r.To.Before(r.From.AddDate(0, 0, MaxRangeDays))
}

func rangeArgs(a filterArgs, d pgtype.Date, id uuid.UUID, limit int32) q.ListTasksInRangeParams {
	return q.ListTasksInRangeParams{TenantID: a.TenantID, IncludeSubtasks: a.IncludeSubtasks, Statuses: a.Statuses,
		ByIds: a.ByIds, MatchIds: a.MatchIds, ByText: a.ByText, Q: a.Q, DivisionID: a.DivisionID,
		ByKpi: a.ByKpi, KpiID: a.KpiID, ByProject: a.ByProject, ProjectID: a.ProjectID, NoProject: a.NoProject,
		ByStandalone: a.ByStandalone, Standalone: a.Standalone, ByAssignee: a.ByAssignee, AssigneeID: a.AssigneeID,
		Unassigned: a.Unassigned, RangeFrom: a.RangeFrom, RangeTo: a.RangeTo, ByLabel: a.ByLabel, LabelID: a.LabelID,
		ByFollowed: a.ByFollowed, FollowerID: a.FollowerID,
		AfterDue: d, AfterID: id, RowLimit: limit}
}

func rangeBeforeArgs(a filterArgs, d pgtype.Date, id uuid.UUID, limit int32) q.ListTasksInRangeBeforeParams {
	return q.ListTasksInRangeBeforeParams{TenantID: a.TenantID, IncludeSubtasks: a.IncludeSubtasks, Statuses: a.Statuses,
		ByIds: a.ByIds, MatchIds: a.MatchIds, ByText: a.ByText, Q: a.Q, DivisionID: a.DivisionID,
		ByKpi: a.ByKpi, KpiID: a.KpiID, ByProject: a.ByProject, ProjectID: a.ProjectID, NoProject: a.NoProject,
		ByStandalone: a.ByStandalone, Standalone: a.Standalone, ByAssignee: a.ByAssignee, AssigneeID: a.AssigneeID,
		Unassigned: a.Unassigned, RangeFrom: a.RangeFrom, RangeTo: a.RangeTo, ByLabel: a.ByLabel, LabelID: a.LabelID,
		ByFollowed: a.ByFollowed, FollowerID: a.FollowerID,
		BeforeDue: d, BeforeID: id, RowLimit: limit}
}

func attachParents(ctx context.Context, qq *q.Queries, p authz.Principal, ts []Task) error {
	ids := make([]uuid.UUID, 0, len(ts))
	for _, t := range ts {
		if t.ParentTaskID != nil {
			ids = append(ids, *t.ParentTaskID)
		}
	}
	if len(ids) == 0 {
		return nil
	}
	rows, err := qq.TaskParentRefs(ctx, q.TaskParentRefsParams{TenantID: p.TenantID, Ids: ids})
	if err != nil {
		return err
	}
	by := make(map[uuid.UUID]ParentRef, len(rows))
	for _, r := range rows {
		if authz.Decide(p, authz.ActionTaskRead, authz.Resource{DivisionID: r.DivisionID, IsCreator: r.CreatedBy == p.UserID}).Allowed() {
			by[r.ID] = ParentRef{ID: r.ID, Key: tasknum.Key(r.TaskPrefix, r.Number), Title: r.Title}
		}
	}
	for i := range ts {
		if ts[i].ParentTaskID == nil {
			continue
		}
		if r, ok := by[*ts[i].ParentTaskID]; ok {
			ts[i].Parent = &r
		}
	}
	return nil
}
