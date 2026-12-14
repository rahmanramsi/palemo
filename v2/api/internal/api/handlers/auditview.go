package handlers

import (
	"context"
	"uuid"

	"github.com/oapi-codegen/nullable"

	"github.com/palemo/palemo/v2/api/internal/api/gen"
	"github.com/palemo/palemo/v2/api/internal/audit"
	"github.com/palemo/palemo/v2/api/internal/auditview"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/reqctx"
)

// AuditHandlers implements the audit view (PLAN phase 7: J-A3):
// listAuditEvents. Service layer: internal/auditview. Owner: wave-4
// auditcarry agent (this file and auditview_*.go only).
type AuditHandlers struct {
	*Deps
}

func (h *AuditHandlers) auditSvc() *auditview.Service {
	return &auditview.Service{InTx: h.InTx}
}

// ListAuditEvents lists the tenant's audit trail, newest first (admin only;
// the route policy decides before the handler, the service re-checks).
func (h *AuditHandlers) ListAuditEvents(ctx context.Context, req gen.ListAuditEventsRequestObject) (gen.ListAuditEventsResponseObject, error) {
	pr := req.Params
	lq, err := listQuery(pr.Cursor, pr.Limit)
	if err != nil {
		return nil, err
	}
	var entityType *string
	if pr.EntityType != nil {
		et := string(*pr.EntityType)
		if !pr.EntityType.Valid() || !audit.ValidEntityType(et) {
			return nil, errParam("entity_type", "Unknown entity_type.")
		}
		entityType = &et
	}
	v := &apperr.ValidationError{}
	if pr.EntityId != nil && pr.EntityType == nil {
		v.Add("entity_type", "required", "entity_type is required with entity_id.")
	}
	if pr.From != nil && pr.To != nil {
		switch d := pr.To.Sub(*pr.From); {
		case d <= 0:
			v.Add("to", "out_of_range", "to must be after from.")
		case d > auditview.MaxRange:
			v.Add("to", "out_of_range", "The range may span at most 366 days.")
		}
	}
	if err := v.OrNil(); err != nil {
		return nil, err
	}
	page, err := h.auditSvc().List(ctx, auditview.Filter{EntityType: entityType, EntityID: pr.EntityId,
		ActorID: pr.ActorId, From: pr.From, To: pr.To}, lq)
	if err != nil {
		return nil, err
	}
	next, prev := pageCursors(page)
	return gen.ListAuditEvents200JSONResponse{Body: gen.AuditEventList{Items: mapItems(page.Items, auditEventOut),
		NextCursor: next, PrevCursor: prev},
		Headers: gen.ListAuditEvents200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

// GetAuditEvent returns one event of the tenant (admin only, same rule as
// the list; another tenant's or unknown id → 404), stripped like the list.
func (h *AuditHandlers) GetAuditEvent(ctx context.Context, req gen.GetAuditEventRequestObject) (gen.GetAuditEventResponseObject, error) {
	e, err := h.auditSvc().Get(ctx, req.EventId)
	if err != nil {
		return nil, err
	}
	return gen.GetAuditEvent200JSONResponse{Body: auditEventOut(e),
		Headers: gen.GetAuditEvent200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func auditEventOut(e auditview.Event) gen.AuditEvent {
	obj := func(m map[string]any) nullable.Nullable[map[string]any] {
		if m == nil {
			return nullable.NewNullNullable[map[string]any]()
		}
		return nullable.NewNullableWithValue(m)
	}
	id := func(u *uuid.UUID) nullable.Nullable[uuid.UUID] {
		if u == nil {
			return nullable.NewNullNullable[uuid.UUID]()
		}
		return nullable.NewNullableWithValue(*u)
	}
	actor := nullable.NewNullNullable[gen.UserSummary]()
	if e.Actor != nil {
		actor = nullable.NewNullableWithValue(gen.UserSummary{Id: e.Actor.ID, Name: e.Actor.Name})
	}
	return gen.AuditEvent{Id: e.ID, CreatedAt: e.CreatedAt, ActorType: gen.AuditActorType(e.ActorType), ActorId: id(e.ActorID),
		Actor: actor, Action: e.Action, EntityType: gen.AuditEntityType(e.EntityType), EntityId: id(e.EntityID), RequestId: nullableStr(e.RequestID),
		Before: obj(e.Before), After: obj(e.After), Refs: auditRefsOut(e.Refs)}
}

func auditRefsOut(rs map[uuid.UUID]auditview.Ref) map[string]gen.AuditRef {
	out := make(map[string]gen.AuditRef, len(rs))
	for id, r := range rs {
		out[id.String()] = gen.AuditRef{Type: gen.AuditRefType(r.Type), Name: r.Name}
	}
	return out
}
