package handlers

import (
	"context"

	"github.com/palemo/palemo/v2/api/internal/api/gen"
	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/platform/reqctx"
	"github.com/palemo/palemo/v2/api/internal/tasks"
)

func labelOut(l tasks.Label) gen.Label {
	return gen.Label{Id: l.ID, DivisionId: l.DivisionID, Name: l.Name, Color: gen.LabelColor(l.Color),
		Version: l.Version, CreatedAt: l.CreatedAt, UpdatedAt: l.UpdatedAt}
}

func labelColorIn(c *gen.LabelColor) (*string, error) {
	if c == nil {
		return nil, nil
	}
	if !c.Valid() {
		return nil, errParam("color", "Unknown color.")
	}
	s := string(*c)
	return &s, nil
}

func (h *TaskHandlers) ListDivisionLabels(ctx context.Context, req gen.ListDivisionLabelsRequestObject) (gen.ListDivisionLabelsResponseObject, error) {
	ls, err := h.taskSvc(ctx).ListLabels(ctx, req.DivisionId)
	if err != nil {
		return nil, err
	}
	manage := false
	if p, ok := caller(ctx); ok {
		manage = authz.Can(p, authz.ActionLabelWrite, authz.Resource{DivisionID: req.DivisionId})
	}
	return gen.ListDivisionLabels200JSONResponse{Body: gen.LabelList{Items: mapItems(ls, labelOut), CanManage: manage},
		Headers: gen.ListDivisionLabels200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *TaskHandlers) CreateLabel(ctx context.Context, req gen.CreateLabelRequestObject) (gen.CreateLabelResponseObject, error) {
	if req.Body == nil {
		return nil, errEmptyBody
	}
	color, err := labelColorIn(&req.Body.Color)
	if err != nil {
		return nil, err
	}
	name := req.Body.Name
	l, err := h.taskSvc(ctx).CreateLabel(ctx, req.DivisionId, tasks.LabelInput{Name: &name, Color: color})
	if err != nil {
		return nil, err
	}
	return gen.CreateLabel201JSONResponse{Body: labelOut(l), Headers: gen.CreateLabel201ResponseHeaders{
		ETag: ETag(l.Version), XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *TaskHandlers) UpdateLabel(ctx context.Context, req gen.UpdateLabelRequestObject) (gen.UpdateLabelResponseObject, error) {
	if req.Body == nil {
		return nil, errEmptyBody
	}
	version, err := ParseIfMatch(req.Params.IfMatch)
	if err != nil {
		return nil, err
	}
	color, err := labelColorIn(req.Body.Color)
	if err != nil {
		return nil, err
	}
	if req.Body.Name == nil && color == nil {
		return nil, errNoFields()
	}
	l, err := h.taskSvc(ctx).UpdateLabel(ctx, req.LabelId, version, tasks.LabelInput{Name: req.Body.Name, Color: color})
	if err != nil {
		return nil, err
	}
	return gen.UpdateLabel200JSONResponse{Body: labelOut(l), Headers: gen.UpdateLabel200ResponseHeaders{
		ETag: ETag(l.Version), XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *TaskHandlers) DeleteLabel(ctx context.Context, req gen.DeleteLabelRequestObject) (gen.DeleteLabelResponseObject, error) {
	if err := h.taskSvc(ctx).DeleteLabel(ctx, req.LabelId); err != nil {
		return nil, err
	}
	return gen.DeleteLabel204Response{Headers: gen.DeleteLabel204ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *TaskHandlers) SetTaskLabels(ctx context.Context, req gen.SetTaskLabelsRequestObject) (gen.SetTaskLabelsResponseObject, error) {
	if req.Body == nil {
		return nil, errEmptyBody
	}
	t, err := h.taskSvc(ctx).SetTaskLabels(ctx, req.TaskId, req.Body.LabelIds)
	if err != nil {
		return nil, err
	}
	body, err := h.withReviewsOfAuthorizedTask(ctx, taskDetailOut(ctx, t))
	if err != nil {
		return nil, err
	}
	return gen.SetTaskLabels200JSONResponse{Body: body, Headers: gen.SetTaskLabels200ResponseHeaders{
		ETag: ETag(t.Version), XRequestId: reqctx.RequestID(ctx)}}, nil
}
