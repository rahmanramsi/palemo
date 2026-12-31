package handlers

import (
	"context"

	"github.com/oapi-codegen/nullable"

	"github.com/palemo/palemo/api/internal/api/gen"
	"github.com/palemo/palemo/api/internal/org"
	"github.com/palemo/palemo/api/internal/platform/pagination"
	"github.com/palemo/palemo/api/internal/platform/reqctx"
	"github.com/palemo/palemo/api/internal/tasks"
)

func timelineGroupOut(g tasks.TimelineGroup) gen.ProjectTimelineGroup {
	out := gen.ProjectTimelineGroup{Key: g.Key, Total: g.Total, Status: nullable.NewNullNullable[gen.TaskStatus](),
		Assignee: nullable.NewNullNullable[gen.UserSummary]()}
	if g.Status != "" {
		out.Status = nullable.NewNullableWithValue(gen.TaskStatus(g.Status))
	}
	if g.Assignee != nil {
		out.Assignee = nullable.NewNullableWithValue(personOut(*g.Assignee))
	}
	return out
}

func (h *TaskHandlers) GetProjectTimeline(ctx context.Context, req gen.GetProjectTimelineRequestObject) (gen.GetProjectTimelineResponseObject, error) {
	pr := req.Params
	if pr.Limit != nil && (*pr.Limit < 1 || *pr.Limit > pagination.MaxLimit) {
		return nil, errParam("limit", "limit must be between 1 and 100.")
	}
	lq := org.ListQuery{Cursor: pr.Cursor, Limit: pagination.MaxLimit}
	if pr.Limit != nil {
		lq.Limit = int(*pr.Limit)
	}
	f := tasks.TimelineFilter{Range: tasks.DateRange{From: dateIn(pr.From), To: dateIn(pr.To)}, GroupBy: tasks.TimelineByStatus}
	if !f.Range.FitsTimeline() {
		return nil, errParam("from", "The range must be 1 to 400 days.")
	}
	if pr.GroupBy != nil {
		if !pr.GroupBy.Valid() {
			return nil, errParam("group_by", "group_by must be status or assignee.")
		}
		f.GroupBy = string(*pr.GroupBy)
	}
	in := taskFilterIn{projectID: &req.ProjectId, assigneeID: pr.AssigneeId, label: pr.LabelId, unassigned: pr.Unassigned,
		status: pr.Status, q: pr.Q}
	if pr.Due != nil {
		d := string(*pr.Due)
		in.due, in.dueValid = &d, pr.Due.Valid()
	}
	var err error
	if f.ListFilter, err = taskFilter(in); err != nil {
		return nil, err
	}
	t, err := h.taskSvc(ctx).Timeline(ctx, f, lq)
	if err != nil {
		return nil, err
	}
	return gen.GetProjectTimeline200JSONResponse{Body: gen.ProjectTimeline{
		Groups: mapItems(t.Groups, timelineGroupOut),
		Rows: mapItems(t.Rows, func(r tasks.TimelineRow) gen.ProjectTimelineRow {
			return gen.ProjectTimelineRow{Group: r.Group, Row: r.Row, TaskId: r.TaskID}
		}),
		Tasks: tasksOut(ctx, t.Tasks), UndatedTotal: t.UndatedTotal,
		FirstDate: nullableDateOut(t.FirstDate), LastDate: nullableDateOut(t.LastDate), NextCursor: nullableStr(t.NextCursor),
	}, Headers: gen.GetProjectTimeline200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}
