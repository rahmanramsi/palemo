package handlers

import (
	"context"

	"github.com/oapi-codegen/nullable"

	"github.com/palemo/palemo/v2/api/internal/activity"
	"github.com/palemo/palemo/v2/api/internal/api/gen"
	"github.com/palemo/palemo/v2/api/internal/platform/pagination"
	"github.com/palemo/palemo/v2/api/internal/platform/reqctx"
)

type ActivityHandlers struct {
	*Deps
}

func (h *ActivityHandlers) actSvc() *activity.Service {
	return &activity.Service{InTx: h.InTx}
}

func activityLimit(limit *gen.ActivityLimit) (int, error) {
	if limit == nil {
		return activity.DefaultLimit, nil
	}
	if *limit < 1 || *limit > activity.MaxLimit {
		return 0, errParam("limit", "limit must be between 1 and 50.")
	}
	return int(*limit), nil
}

func activityListOut(p pagination.Page[activity.Entry]) gen.ActivityList {
	next, prev := pageCursors(p)
	return gen.ActivityList{Items: mapItems(p.Items, activityEntryOut), NextCursor: next, PrevCursor: prev}
}

func activityEntryOut(e activity.Entry) gen.ActivityEntry {
	out := gen.ActivityEntry{
		Id: e.ID, At: e.At, Action: e.Action, Fields: e.Fields,
		Actor:   nullable.NewNullNullable[gen.UserSummary](),
		Entity:  gen.ActivityEntity{Type: gen.AuditEntityType(e.Entity.Type), Id: e.Entity.ID, Name: nullableOf(e.Entity.Name)},
		Changes: make([]gen.ActivityChange, 0, len(e.Changes)),
		Checkin: nullable.NewNullNullable[gen.ActivityCheckin](),
	}
	if c := e.Checkin; c != nil {
		out.Checkin = nullable.NewNullableWithValue(gen.ActivityCheckin{PeriodStart: dateOut(c.PeriodStart),
			Period: objNullablePeriod(c.Period), ValueBefore: objFloat(c.Before), ValueAfter: objFloat(c.After)})
	}
	if e.Actor != nil {
		out.Actor = nullable.NewNullableWithValue(gen.UserSummary{Id: e.Actor.ID, Name: e.Actor.Name})
	}
	for _, c := range e.Changes {
		out.Changes = append(out.Changes, gen.ActivityChange{Field: c.Field, Before: anyOut(c.Before), After: anyOut(c.After),
			BeforeName: nullableOf(c.BeforeName), AfterName: nullableOf(c.AfterName),
			BeforePeople: activityPeopleOut(c.BeforePeople), AfterPeople: activityPeopleOut(c.AfterPeople)})
	}
	return out
}

func activityPeopleOut(people []activity.Person) nullable.Nullable[[]gen.ActivityPerson] {
	if people == nil {
		return nullable.NewNullNullable[[]gen.ActivityPerson]()
	}
	out := make([]gen.ActivityPerson, 0, len(people))
	for _, person := range people {
		out = append(out, gen.ActivityPerson{UserId: person.UserID, Name: nullableOf(person.Name), Role: person.Role})
	}
	return nullable.NewNullableWithValue(out)
}

func anyOut(v any) nullable.Nullable[any] {
	if v == nil {
		return nullable.NewNullNullable[any]()
	}
	return nullable.NewNullableWithValue(v)
}

func (h *ActivityHandlers) ListTaskActivity(ctx context.Context, req gen.ListTaskActivityRequestObject) (gen.ListTaskActivityResponseObject, error) {
	limit, err := activityLimit(req.Params.Limit)
	if err != nil {
		return nil, err
	}
	page, err := h.actSvc().ForTask(ctx, req.TaskId, req.Params.Cursor, limit)
	if err != nil {
		return nil, err
	}
	return gen.ListTaskActivity200JSONResponse{Body: activityListOut(page),
		Headers: gen.ListTaskActivity200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *ActivityHandlers) ListProjectActivity(ctx context.Context, req gen.ListProjectActivityRequestObject) (gen.ListProjectActivityResponseObject, error) {
	limit, err := activityLimit(req.Params.Limit)
	if err != nil {
		return nil, err
	}
	page, err := h.actSvc().ForProject(ctx, req.ProjectId, req.Params.Cursor, limit)
	if err != nil {
		return nil, err
	}
	return gen.ListProjectActivity200JSONResponse{Body: activityListOut(page),
		Headers: gen.ListProjectActivity200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *ActivityHandlers) ListObjectiveActivity(ctx context.Context, req gen.ListObjectiveActivityRequestObject) (gen.ListObjectiveActivityResponseObject, error) {
	limit, err := activityLimit(req.Params.Limit)
	if err != nil {
		return nil, err
	}
	page, err := h.actSvc().ForObjective(ctx, req.ObjectiveId, req.Params.Cursor, limit)
	if err != nil {
		return nil, err
	}
	return gen.ListObjectiveActivity200JSONResponse{Body: activityListOut(page),
		Headers: gen.ListObjectiveActivity200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *ActivityHandlers) ListKpiActivity(ctx context.Context, req gen.ListKpiActivityRequestObject) (gen.ListKpiActivityResponseObject, error) {
	limit, err := activityLimit(req.Params.Limit)
	if err != nil {
		return nil, err
	}
	page, err := h.actSvc().ForKpi(ctx, req.KpiId, req.Params.Cursor, limit)
	if err != nil {
		return nil, err
	}
	return gen.ListKpiActivity200JSONResponse{Body: activityListOut(page),
		Headers: gen.ListKpiActivity200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *ActivityHandlers) ListDivisionActivity(ctx context.Context, req gen.ListDivisionActivityRequestObject) (gen.ListDivisionActivityResponseObject, error) {
	limit, err := activityLimit(req.Params.Limit)
	if err != nil {
		return nil, err
	}
	page, err := h.actSvc().ForDivision(ctx, req.DivisionId, req.Params.Cursor, limit)
	if err != nil {
		return nil, err
	}
	return gen.ListDivisionActivity200JSONResponse{Body: activityListOut(page),
		Headers: gen.ListDivisionActivity200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *ActivityHandlers) ListKnowledgeActivity(ctx context.Context, req gen.ListKnowledgeActivityRequestObject) (gen.ListKnowledgeActivityResponseObject, error) {
	limit, err := activityLimit(req.Params.Limit)
	if err != nil {
		return nil, err
	}
	page, err := h.actSvc().ForKnowledge(ctx, req.KnowledgeId, req.Params.Cursor, limit)
	if err != nil {
		return nil, err
	}
	return gen.ListKnowledgeActivity200JSONResponse{Body: activityListOut(page),
		Headers: gen.ListKnowledgeActivity200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}
