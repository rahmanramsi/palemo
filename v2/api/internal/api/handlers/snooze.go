package handlers

import (
	"context"

	"github.com/oapi-codegen/nullable"

	"github.com/palemo/palemo/v2/api/internal/api/gen"
	"github.com/palemo/palemo/v2/api/internal/collab"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/reqctx"
)

func snoozeOut(s collab.Snooze) gen.Snooze {
	out := gen.Snooze{TaskId: s.TaskID, Task: gen.NotificationTask{Id: s.Task.ID, Key: s.Task.Key, Title: s.Task.Title,
		Status: gen.TaskStatus(s.Task.Status)}, Until: s.Until, CreatedAt: s.CreatedAt, Reminder: s.Reminder,
		UnreadCount: s.UnreadCount, TotalCount: s.TotalCount, Latest: nullable.NewNullNullable[gen.Notification]()}
	if s.Latest != nil {
		out.Latest = nullable.NewNullableWithValue(notificationOut(*s.Latest))
	}
	return out
}

func snoozeRequest(body *gen.SnoozeInput) (collab.SnoozeRequest, error) {
	if body == nil {
		return collab.SnoozeRequest{}, errEmptyBody
	}
	var r collab.SnoozeRequest
	if body.Preset.IsSpecified() && !body.Preset.IsNull() {
		p := body.Preset.MustGet()
		if !p.Valid() || !collab.SnoozePreset(string(p)) {
			v := &apperr.ValidationError{}
			v.Add("preset", "not_allowed", "Unknown preset.")
			return r, v
		}
		r.Preset = string(p)
	}
	if body.Until.IsSpecified() && !body.Until.IsNull() {
		u := body.Until.MustGet()
		r.Until = &u
	}
	return r, nil
}

func (h *CollabHandlers) ListMySnoozes(ctx context.Context, req gen.ListMySnoozesRequestObject) (gen.ListMySnoozesResponseObject, error) {
	lq, err := listQuery(req.Params.Cursor, req.Params.Limit)
	if err != nil {
		return nil, err
	}
	page, err := h.svc().ListSnoozes(ctx, req.Params.DivisionId, lq.Cursor, lq.Limit)
	if err != nil {
		return nil, err
	}
	next, prev := pageCursors(page)
	return gen.ListMySnoozes200JSONResponse{Body: gen.SnoozeList{Items: mapItems(page.Items, snoozeOut), NextCursor: next,
		PrevCursor: prev}, Headers: gen.ListMySnoozes200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *CollabHandlers) GetMySnooze(ctx context.Context, req gen.GetMySnoozeRequestObject) (gen.GetMySnoozeResponseObject, error) {
	s, err := h.svc().GetSnooze(ctx, req.Params.DivisionId, req.TaskId)
	if err != nil {
		return nil, err
	}
	out := gen.TaskSnoozeState{Snooze: nullable.NewNullNullable[gen.Snooze]()}
	if s != nil {
		out.Snooze = nullable.NewNullableWithValue(snoozeOut(*s))
	}
	return gen.GetMySnooze200JSONResponse{Body: out, Headers: gen.GetMySnooze200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *CollabHandlers) SnoozeMyTask(ctx context.Context, req gen.SnoozeMyTaskRequestObject) (gen.SnoozeMyTaskResponseObject, error) {
	r, err := snoozeRequest(req.Body)
	if err != nil {
		return nil, err
	}
	res, err := h.svc().SnoozeTask(ctx, req.Params.DivisionId, req.TaskId, r, h.NowTime())
	if err != nil {
		return nil, err
	}
	body := gen.SnoozeResult{Snooze: snoozeOut(res.Snooze), PreviousUntil: nullableTime(res.PreviousUntil)}
	if res.Created {
		return gen.SnoozeMyTask201JSONResponse{Body: body, Headers: gen.SnoozeMyTask201ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
	}
	return gen.SnoozeMyTask200JSONResponse{Body: body, Headers: gen.SnoozeMyTask200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *CollabHandlers) DeleteMySnooze(ctx context.Context, req gen.DeleteMySnoozeRequestObject) (gen.DeleteMySnoozeResponseObject, error) {
	undo := req.Params.Undo != nil && bool(*req.Params.Undo)
	if err := h.svc().CancelSnooze(ctx, req.Params.DivisionId, req.TaskId, undo); err != nil {
		return nil, err
	}
	return gen.DeleteMySnooze204Response{Headers: gen.NoContentResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *CollabHandlers) ReturnMySnooze(ctx context.Context, req gen.ReturnMySnoozeRequestObject) (gen.ReturnMySnoozeResponseObject, error) {
	if err := h.svc().ReturnSnooze(ctx, req.Params.DivisionId, req.TaskId, h.NowTime()); err != nil {
		return nil, err
	}
	return gen.ReturnMySnooze204Response{Headers: gen.NoContentResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}
