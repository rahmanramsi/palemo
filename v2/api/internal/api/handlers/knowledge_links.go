package handlers

import (
	"context"
	"time"
	"uuid"

	"github.com/palemo/palemo/v2/api/internal/api/gen"
	"github.com/palemo/palemo/v2/api/internal/knowledgelinks"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/reqctx"
)

// KnowledgeLinkHandlers implements the knowledge link operations (owner
// decision 2026-12-13 #4): add/remove{Objective,Kpi,Project,Task}KnowledgeLink.
// Service layer: internal/knowledgelinks (authz on the target, KR read
// predicate on the item, cap, audit). The POSTs run in the idempotency
// transaction (Idempotency-Key is required by the contract).
type KnowledgeLinkHandlers struct {
	*Deps
}

func (h *KnowledgeLinkHandlers) svc(ctx context.Context) *knowledgelinks.Service {
	return &knowledgelinks.Service{InTx: h.InTx, Today: func() time.Time { return h.TodayFor(ctx) }}
}

// ---- mapping (shared with the objective/KPI/project/task/template/knowledge mappers) ----

func knowledgeRefOut(r knowledgelinks.Ref) gen.KnowledgeRef {
	return gen.KnowledgeRef{Id: r.ID, Title: r.Title, Kind: gen.KnowledgeKind(r.Kind), DivisionId: r.DivisionID,
		Format: gen.KnowledgeFormat(r.Format)}
}

func knowledgeLinkItemOut(l knowledgelinks.Link) gen.KnowledgeLinkItem {
	return gen.KnowledgeLinkItem{Id: l.ID, Title: l.Title, Kind: gen.KnowledgeKind(l.Kind), DivisionId: l.DivisionID,
		Format: gen.KnowledgeFormat(l.Format), LinkedAt: l.LinkedAt, LinkedBy: l.LinkedBy}
}

// knowledgeLinksOut maps a direct-link list (nil → []).
func knowledgeLinksOut(ls []knowledgelinks.Link) []gen.KnowledgeLinkItem {
	return mapItems(ls, knowledgeLinkItemOut)
}

func relatedKnowledgeOut(r knowledgelinks.Related) gen.RelatedKnowledge {
	return gen.RelatedKnowledge{Id: r.ID, Title: r.Title, Kind: gen.KnowledgeKind(r.Kind), DivisionId: r.DivisionID,
		Format: gen.KnowledgeFormat(r.Format), InheritedFrom: gen.KnowledgeInheritedFrom(r.InheritedFrom)}
}

func knowledgeLinkOut(r knowledgelinks.AddResult) gen.KnowledgeLink {
	return gen.KnowledgeLink{TargetType: gen.KnowledgeLinkTargetType(r.Target.Type), TargetId: r.Target.ID,
		Knowledge: knowledgeRefOut(r.Ref), LinkedAt: r.At, LinkedBy: r.By}
}

// linkIDsIn validates an optional knowledge id list (template task
// knowledge_ids): at most MaxPerTarget, no nil id, no duplicates.
func linkIDsIn(v *apperr.ValidationError, field string, in *[]uuid.UUID) []uuid.UUID {
	if in == nil {
		return nil
	}
	if len(*in) > knowledgelinks.MaxPerTarget {
		v.Add(field, "too_many", "At most 10 knowledge items.")
		return nil
	}
	seen := make(map[uuid.UUID]bool, len(*in))
	out := make([]uuid.UUID, 0, len(*in))
	for j, id := range *in {
		f := apperr.Index(field, j)
		switch {
		case id == uuid.Nil():
			v.Add(f, "invalid_format", "Must be a valid id.")
		case seen[id]:
			v.Add(f, "not_allowed", "Duplicate knowledge item.")
		default:
			seen[id] = true
			out = append(out, id)
		}
	}
	return out
}

// linkBody validates a KnowledgeLinkCreate body.
func linkBody(b *gen.KnowledgeLinkCreate) (uuid.UUID, error) {
	if b == nil {
		return uuid.UUID{}, errEmptyBody
	}
	if b.KnowledgeId == uuid.Nil() { // absent (decoded as the nil id) or explicitly nil
		v := &apperr.ValidationError{}
		v.Add("knowledge_id", "required", "Required.")
		return uuid.UUID{}, v
	}
	return b.KnowledgeId, nil
}

func linkLocation(coll string, target, knowledgeID uuid.UUID) string {
	return apiBase + "/" + coll + "/" + target.String() + "/knowledge-links/" + knowledgeID.String()
}

// add runs Add for a target; the generated 200/201 response types differ per
// operation, so callers map the result.
func (h *KnowledgeLinkHandlers) add(ctx context.Context, t knowledgelinks.Target, b *gen.KnowledgeLinkCreate) (knowledgelinks.AddResult, error) {
	id, err := linkBody(b)
	if err != nil {
		return knowledgelinks.AddResult{}, err
	}
	return h.svc(ctx).Add(ctx, t, id)
}

func (h *KnowledgeLinkHandlers) remove(ctx context.Context, t knowledgelinks.Target, knowledgeID uuid.UUID) (gen.NoContentResponse, error) {
	if err := h.svc(ctx).Remove(ctx, t, knowledgeID); err != nil {
		return gen.NoContentResponse{}, err
	}
	return gen.NoContentResponse{Headers: gen.NoContentResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

// ---- objectives ----

// AddObjectiveKnowledgeLink links a knowledge item to an objective.
func (h *KnowledgeLinkHandlers) AddObjectiveKnowledgeLink(ctx context.Context, req gen.AddObjectiveKnowledgeLinkRequestObject) (gen.AddObjectiveKnowledgeLinkResponseObject, error) {
	r, err := h.add(ctx, knowledgelinks.Target{Type: knowledgelinks.TargetObjective, ID: req.ObjectiveId}, req.Body)
	if err != nil {
		return nil, err
	}
	if !r.Created {
		return gen.AddObjectiveKnowledgeLink200JSONResponse{Body: knowledgeLinkOut(r),
			Headers: gen.AddObjectiveKnowledgeLink200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
	}
	return gen.AddObjectiveKnowledgeLink201JSONResponse{Body: knowledgeLinkOut(r), Headers: gen.AddObjectiveKnowledgeLink201ResponseHeaders{
		Location: linkLocation("objectives", req.ObjectiveId, r.Ref.ID), XRequestId: reqctx.RequestID(ctx)}}, nil
}

// RemoveObjectiveKnowledgeLink removes a direct link from an objective.
func (h *KnowledgeLinkHandlers) RemoveObjectiveKnowledgeLink(ctx context.Context, req gen.RemoveObjectiveKnowledgeLinkRequestObject) (gen.RemoveObjectiveKnowledgeLinkResponseObject, error) {
	r, err := h.remove(ctx, knowledgelinks.Target{Type: knowledgelinks.TargetObjective, ID: req.ObjectiveId}, req.KnowledgeId)
	if err != nil {
		return nil, err
	}
	return gen.RemoveObjectiveKnowledgeLink204Response(r), nil
}

// ---- KPIs ----

// AddKpiKnowledgeLink links a knowledge item to a KPI.
func (h *KnowledgeLinkHandlers) AddKpiKnowledgeLink(ctx context.Context, req gen.AddKpiKnowledgeLinkRequestObject) (gen.AddKpiKnowledgeLinkResponseObject, error) {
	r, err := h.add(ctx, knowledgelinks.Target{Type: knowledgelinks.TargetKpi, ID: req.KpiId}, req.Body)
	if err != nil {
		return nil, err
	}
	if !r.Created {
		return gen.AddKpiKnowledgeLink200JSONResponse{Body: knowledgeLinkOut(r),
			Headers: gen.AddKpiKnowledgeLink200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
	}
	return gen.AddKpiKnowledgeLink201JSONResponse{Body: knowledgeLinkOut(r), Headers: gen.AddKpiKnowledgeLink201ResponseHeaders{
		Location: linkLocation("kpis", req.KpiId, r.Ref.ID), XRequestId: reqctx.RequestID(ctx)}}, nil
}

// RemoveKpiKnowledgeLink removes a direct link from a KPI.
func (h *KnowledgeLinkHandlers) RemoveKpiKnowledgeLink(ctx context.Context, req gen.RemoveKpiKnowledgeLinkRequestObject) (gen.RemoveKpiKnowledgeLinkResponseObject, error) {
	r, err := h.remove(ctx, knowledgelinks.Target{Type: knowledgelinks.TargetKpi, ID: req.KpiId}, req.KnowledgeId)
	if err != nil {
		return nil, err
	}
	return gen.RemoveKpiKnowledgeLink204Response(r), nil
}

// ---- projects ----

// AddProjectKnowledgeLink links a knowledge item to a project.
func (h *KnowledgeLinkHandlers) AddProjectKnowledgeLink(ctx context.Context, req gen.AddProjectKnowledgeLinkRequestObject) (gen.AddProjectKnowledgeLinkResponseObject, error) {
	r, err := h.add(ctx, knowledgelinks.Target{Type: knowledgelinks.TargetProject, ID: req.ProjectId}, req.Body)
	if err != nil {
		return nil, err
	}
	if !r.Created {
		return gen.AddProjectKnowledgeLink200JSONResponse{Body: knowledgeLinkOut(r),
			Headers: gen.AddProjectKnowledgeLink200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
	}
	return gen.AddProjectKnowledgeLink201JSONResponse{Body: knowledgeLinkOut(r), Headers: gen.AddProjectKnowledgeLink201ResponseHeaders{
		Location: linkLocation("projects", req.ProjectId, r.Ref.ID), XRequestId: reqctx.RequestID(ctx)}}, nil
}

// RemoveProjectKnowledgeLink removes a direct link from a project.
func (h *KnowledgeLinkHandlers) RemoveProjectKnowledgeLink(ctx context.Context, req gen.RemoveProjectKnowledgeLinkRequestObject) (gen.RemoveProjectKnowledgeLinkResponseObject, error) {
	r, err := h.remove(ctx, knowledgelinks.Target{Type: knowledgelinks.TargetProject, ID: req.ProjectId}, req.KnowledgeId)
	if err != nil {
		return nil, err
	}
	return gen.RemoveProjectKnowledgeLink204Response(r), nil
}

// ---- tasks ----

// AddTaskKnowledgeLink links a knowledge item to a task (editors and the assignee).
func (h *KnowledgeLinkHandlers) AddTaskKnowledgeLink(ctx context.Context, req gen.AddTaskKnowledgeLinkRequestObject) (gen.AddTaskKnowledgeLinkResponseObject, error) {
	r, err := h.add(ctx, knowledgelinks.Target{Type: knowledgelinks.TargetTask, ID: req.TaskId}, req.Body)
	if err != nil {
		return nil, err
	}
	if !r.Created {
		return gen.AddTaskKnowledgeLink200JSONResponse{Body: knowledgeLinkOut(r),
			Headers: gen.AddTaskKnowledgeLink200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
	}
	return gen.AddTaskKnowledgeLink201JSONResponse{Body: knowledgeLinkOut(r), Headers: gen.AddTaskKnowledgeLink201ResponseHeaders{
		Location: linkLocation("tasks", req.TaskId, r.Ref.ID), XRequestId: reqctx.RequestID(ctx)}}, nil
}

// RemoveTaskKnowledgeLink removes a direct link from a task.
func (h *KnowledgeLinkHandlers) RemoveTaskKnowledgeLink(ctx context.Context, req gen.RemoveTaskKnowledgeLinkRequestObject) (gen.RemoveTaskKnowledgeLinkResponseObject, error) {
	r, err := h.remove(ctx, knowledgelinks.Target{Type: knowledgelinks.TargetTask, ID: req.TaskId}, req.KnowledgeId)
	if err != nil {
		return nil, err
	}
	return gen.RemoveTaskKnowledgeLink204Response(r), nil
}
