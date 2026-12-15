package handlers

import (
	"context"
	"uuid"

	"github.com/oapi-codegen/nullable"

	"github.com/palemo/palemo/v2/api/internal/api/gen"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/reqctx"
	"github.com/palemo/palemo/v2/api/internal/timetracking"
)

type TimeHandlers struct {
	*Deps
}

func (h *TimeHandlers) timeSvc() *timetracking.Service {
	return &timetracking.Service{InTx: h.InTx}
}

func timeEntryOut(e timetracking.Entry) gen.TimeEntry {
	return gen.TimeEntry{
		Id: e.ID, TaskId: e.TaskID, TaskTitle: e.TaskTitle, UserId: e.UserID, StartedAt: e.StartedAt,
		EndedAt: nullableTimeOut(e.EndedAt), DurationSeconds: nullableOf(e.DurationSeconds()),
		AutoClosed: e.AutoClosed, CreatedAt: e.CreatedAt,
	}
}

func (h *TimeHandlers) GetMyActiveTimeEntry(ctx context.Context, _ gen.GetMyActiveTimeEntryRequestObject) (gen.GetMyActiveTimeEntryResponseObject, error) {
	e, dbClockNow, err := h.timeSvc().Active(ctx)
	if err != nil {
		return nil, err
	}
	body := gen.ActiveTimeEntry{Entry: nullable.NewNullNullable[gen.TimeEntry](), ServerTime: h.NowTime().UTC()}
	if e != nil {
		body.Entry = nullable.NewNullableWithValue(timeEntryOut(*e))
	}
	if dbClockNow != nil {
		body.ServerTime = *dbClockNow
	}
	return gen.GetMyActiveTimeEntry200JSONResponse{Body: body,
		Headers: gen.GetMyActiveTimeEntry200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *TimeHandlers) ListMyTimeEntries(ctx context.Context, req gen.ListMyTimeEntriesRequestObject) (gen.ListMyTimeEntriesResponseObject, error) {
	pr := req.Params
	lq, err := listQuery(pr.Cursor, pr.Limit)
	if err != nil {
		return nil, err
	}
	f := timetracking.ListFilter{}
	if pr.TaskId != nil {
		if *pr.TaskId == uuid.Nil() {
			return nil, errParam("task_id", "task_id must be a valid id.")
		}
		id := *pr.TaskId
		f.TaskID = &id
	}
	if pr.From != nil {
		t := pr.From.UTC()
		f.From = &t
	}
	if pr.To != nil {
		t := pr.To.UTC()
		f.To = &t
	}
	if f.From != nil && f.To != nil {
		v := &apperr.ValidationError{}
		switch {
		case !f.To.After(*f.From):
			v.Add("to", "out_of_range", "Must be after from.")
		case f.To.Sub(*f.From) > timetracking.MaxRange:
			v.Add("to", "out_of_range", "The range may span at most 366 days.")
		}
		if err := v.OrNil(); err != nil {
			return nil, err
		}
	}
	page, err := h.timeSvc().List(ctx, f, lq.Cursor, lq.Limit)
	if err != nil {
		return nil, err
	}
	next, prev := pageCursors(page)
	return gen.ListMyTimeEntries200JSONResponse{
		Body:    gen.TimeEntryList{Items: mapItems(page.Items, timeEntryOut), NextCursor: next, PrevCursor: prev},
		Headers: gen.ListMyTimeEntries200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *TimeHandlers) StartTimer(ctx context.Context, req gen.StartTimerRequestObject) (gen.StartTimerResponseObject, error) {
	if req.Body == nil {
		return nil, errEmptyBody
	}
	if req.Body.TaskId == uuid.Nil() {
		v := &apperr.ValidationError{}
		v.Add("task_id", "required", "Required.")
		return nil, v
	}
	e, err := h.timeSvc().Start(ctx, req.Body.TaskId)
	if err != nil {
		return nil, err
	}
	return gen.StartTimer200JSONResponse{Body: timeEntryOut(e),
		Headers: gen.StartTimer200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *TimeHandlers) StopTimer(ctx context.Context, _ gen.StopTimerRequestObject) (gen.StopTimerResponseObject, error) {
	e, err := h.timeSvc().Stop(ctx)
	if err != nil {
		return nil, err
	}
	return gen.StopTimer200JSONResponse{Body: timeEntryOut(e),
		Headers: gen.StopTimer200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}
