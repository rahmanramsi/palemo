package handlers

import (
	"context"

	"github.com/oapi-codegen/nullable"

	"github.com/palemo/palemo/api/internal/api/gen"
	"github.com/palemo/palemo/api/internal/pins"
	"github.com/palemo/palemo/api/internal/platform/apperr"
	"github.com/palemo/palemo/api/internal/platform/reqctx"
)

func (h *MeHandlers) pinSvc() *pins.Service { return &pins.Service{InTx: h.InTx} }

func pinOut(p pins.Pin) gen.Pin {
	out := gen.Pin{Id: p.ID, ItemType: gen.PinItemType(p.ItemType), ItemId: p.ItemID, Position: p.Position,
		CreatedAt: p.CreatedAt, Task: nullable.NewNullNullable[gen.PinTask](), Project: nullable.NewNullNullable[gen.PinProject](),
		Knowledge: nullable.NewNullNullable[gen.PinKnowledge]()}
	if p.Task != nil {
		out.Task = nullable.NewNullableWithValue(gen.PinTask{Id: p.Task.ID, Key: p.Task.Key, Title: p.Task.Title,
			Status: gen.TaskStatus(p.Task.Status)})
	}
	if p.Project != nil {
		out.Project = nullable.NewNullableWithValue(gen.PinProject{Id: p.Project.ID, Name: p.Project.Name,
			Status: gen.ProjectStatus(p.Project.Status)})
	}
	if p.Knowledge != nil {
		out.Knowledge = nullable.NewNullableWithValue(gen.PinKnowledge{Id: p.Knowledge.ID, Title: p.Knowledge.Title,
			Kind: gen.KnowledgeKind(p.Knowledge.Kind), Status: gen.KnowledgeStatus(p.Knowledge.Status), DivisionId: p.Knowledge.DivisionID})
	}
	return out
}

func (h *MeHandlers) ListMyPins(ctx context.Context, req gen.ListMyPinsRequestObject) (gen.ListMyPinsResponseObject, error) {
	ps, err := h.pinSvc().List(ctx, req.Params.DivisionId)
	if err != nil {
		return nil, err
	}
	items := make([]gen.Pin, 0, len(ps))
	for _, p := range ps {
		items = append(items, pinOut(p))
	}
	return gen.ListMyPins200JSONResponse{Body: gen.PinList{Items: items},
		Headers: gen.ListMyPins200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *MeHandlers) CreateMyPin(ctx context.Context, req gen.CreateMyPinRequestObject) (gen.CreateMyPinResponseObject, error) {
	if req.Body == nil {
		return nil, errEmptyBody
	}
	if !req.Body.ItemType.Valid() {
		v := &apperr.ValidationError{}
		v.Add("item_type", "not_allowed", "Unknown item type.")
		return nil, v
	}
	p, created, err := h.pinSvc().Create(ctx, req.Params.DivisionId, string(req.Body.ItemType), req.Body.ItemId)
	if err != nil {
		return nil, err
	}
	if created {
		return gen.CreateMyPin201JSONResponse{Body: pinOut(p),
			Headers: gen.CreateMyPin201ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
	}
	return gen.CreateMyPin200JSONResponse{Body: pinOut(p),
		Headers: gen.CreateMyPin200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *MeHandlers) MoveMyPin(ctx context.Context, req gen.MoveMyPinRequestObject) (gen.MoveMyPinResponseObject, error) {
	if req.Body == nil {
		return nil, errEmptyBody
	}
	after, _ := nullableIn(req.Body.AfterId)
	before, _ := nullableIn(req.Body.BeforeId)
	p, err := h.pinSvc().Move(ctx, req.Params.DivisionId, pins.MoveInput{PinID: req.Body.PinId, AfterID: after, BeforeID: before})
	if err != nil {
		return nil, err
	}
	return gen.MoveMyPin200JSONResponse{Body: pinOut(p),
		Headers: gen.MoveMyPin200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *MeHandlers) DeleteMyPin(ctx context.Context, req gen.DeleteMyPinRequestObject) (gen.DeleteMyPinResponseObject, error) {
	if err := h.pinSvc().Delete(ctx, req.Params.DivisionId, req.PinId); err != nil {
		return nil, err
	}
	return gen.DeleteMyPin204Response{Headers: gen.NoContentResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}
