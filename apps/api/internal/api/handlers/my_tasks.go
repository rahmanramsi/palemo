package handlers

import (
	"context"

	"github.com/palemo/palemo/api/internal/api/gen"
	"github.com/palemo/palemo/api/internal/platform/apperr"
	"github.com/palemo/palemo/api/internal/platform/reqctx"
	"github.com/palemo/palemo/api/internal/tasks"
)

func myPlaceOut(p tasks.MyPlace) gen.MyTaskPlace {
	return gen.MyTaskPlace{Group: gen.MyTaskGroupName(p.Group), Version: p.Version}
}

func (h *TaskHandlers) ListMyAssignedTasks(ctx context.Context, req gen.ListMyAssignedTasksRequestObject) (gen.ListMyAssignedTasksResponseObject, error) {
	pr := req.Params
	lq, err := listQuery(pr.Cursor, pr.Limit)
	if err != nil {
		return nil, err
	}
	f := tasks.MyListFilter{DivisionID: pr.DivisionId, LabelID: pr.LabelId, ProjectID: pr.ProjectId}
	if pr.Group != nil {
		if !pr.Group.Valid() {
			return nil, errParam("group", "group must be new, today, next_week or later.")
		}
		f.Group = string(*pr.Group)
	} else if pr.Cursor != nil {
		return nil, errParam("cursor", "cursor requires group.")
	}
	if pr.Due != nil {
		if !pr.Due.Valid() {
			return nil, errParam("due", "due must be today, overdue, week or none.")
		}
		f.Due = string(*pr.Due)
	}
	if f.Q, err = taskQueryIn(pr.Q); err != nil {
		return nil, err
	}
	groups, err := h.taskSvc(ctx).ListMine(ctx, f, lq)
	if err != nil {
		return nil, err
	}
	return gen.ListMyAssignedTasks200JSONResponse{Body: gen.MyTaskGroupList{Groups: mapItems(groups, func(g tasks.MyGroup) gen.MyTaskGroup {
		items := rangeTasksOut(ctx, g.Items)
		for i := range items {
			at := myPlaceOut(g.Places[i])
			items[i].MyPlace = &at
		}
		return gen.MyTaskGroup{Group: gen.MyTaskGroupName(g.Group), Total: g.Total, Items: items, NextCursor: nullableStr(g.NextCursor)}
	})}, Headers: gen.ListMyAssignedTasks200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *TaskHandlers) MoveMyAssignedTask(ctx context.Context, req gen.MoveMyAssignedTaskRequestObject) (gen.MoveMyAssignedTaskResponseObject, error) {
	version, err := ParseIfMatch(req.Params.IfMatch)
	if err != nil {
		return nil, err
	}
	if req.Body == nil {
		return nil, errEmptyBody
	}
	if !req.Body.Group.Valid() {
		v := &apperr.ValidationError{}
		v.Add("group", "not_allowed", "Unknown group.")
		return nil, v
	}
	after, _ := nullableIn(req.Body.AfterId)
	before, _ := nullableIn(req.Body.BeforeId)
	at, err := h.taskSvc(ctx).MoveMine(ctx, req.Params.DivisionId, tasks.MyMove{TaskID: req.TaskId, Version: version,
		Group: string(req.Body.Group), AfterID: after, BeforeID: before})
	if err != nil {
		return nil, err
	}
	return gen.MoveMyAssignedTask200JSONResponse{Body: myPlaceOut(at), Headers: gen.MoveMyAssignedTask200ResponseHeaders{
		ETag: ETag(at.Version), XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *TaskHandlers) UndoMyAssignedTaskMove(ctx context.Context, req gen.UndoMyAssignedTaskMoveRequestObject) (gen.UndoMyAssignedTaskMoveResponseObject, error) {
	version, err := ParseIfMatch(req.Params.IfMatch)
	if err != nil {
		return nil, err
	}
	at, err := h.taskSvc(ctx).UndoMineMove(ctx, req.Params.DivisionId, req.TaskId, version)
	if err != nil {
		return nil, err
	}
	return gen.UndoMyAssignedTaskMove200JSONResponse{Body: myPlaceOut(at), Headers: gen.UndoMyAssignedTaskMove200ResponseHeaders{
		ETag: ETag(at.Version), XRequestId: reqctx.RequestID(ctx)}}, nil
}
