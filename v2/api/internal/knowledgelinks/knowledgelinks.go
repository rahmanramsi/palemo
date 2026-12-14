// Package knowledgelinks links knowledge items to objectives, KPIs, projects
// and tasks, and to project template tasks (owner decision 2026-12-13 #4;
// migration 000030: knowledge_links, template_task_knowledge_links).
//
// Do not import internal/knowledge from this package (that package imports
// this one): knowledge readability is evaluated in SQL (db/queries/
// knowledge_links.sql, predicate "KR") with the same rule as GET /knowledge
// (knowledge.ReadResource: owning division readable, author, shared with a
// readable division or one of the caller's non-deleted teams; manager and
// admin read all). Deleted items and targets are filtered on read; the
// parity of KR with GET /knowledge/{id} is tested in internal/server
// (TestKnowledgeLinkReadParity).
//
// Writes authorize the target with the same action and facts as the target's
// own write path (objective: ActionObjectiveWrite with the past-year rule;
// KPI: ActionKpiLinkKnowledge = ActionKpiWrite or the KPI's PIC; project:
// ActionProjectWrite; task: ActionTaskLinkKnowledge, which also allows the
// task's assignee), lock the target row (the per-target
// cap is checked under the lock) and audit knowledge_link.create/delete on
// the target entity with ids only.
package knowledgelinks

import (
	"context"
	"errors"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/palemo/palemo/v2/api/internal/audit"
	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/progress"
)

// Bounds (openapi.yaml KnowledgeLinkItem / RelatedKnowledge / KnowledgeDetail).
const (
	MaxPerTarget     = 10 // direct links per objective/KPI/project/task/template task (422 knowledge_link_limit)
	MaxRelated       = 10 // TaskDetail.related_knowledge
	MaxLinkedTargets = 50 // KnowledgeDetail.linked_targets
)

// CodeLinkLimit is the 422 problem code when a target already has
// MaxPerTarget direct links.
const CodeLinkLimit = "knowledge_link_limit"

// TargetType is the contract KnowledgeLinkTargetType.
type TargetType string

// Target types.
const (
	TargetObjective TargetType = "objective"
	TargetKpi       TargetType = "kpi"
	TargetProject   TargetType = "project"
	TargetTask      TargetType = "task"
)

// InheritedFrom values (contract KnowledgeInheritedFrom).
const (
	FromTask    = "task"
	FromKpi     = "kpi"
	FromProject = "project"
)

// Target identifies one linkable record.
type Target struct {
	Type TargetType
	ID   uuid.UUID
}

// Ref is a readable knowledge item (contract KnowledgeRef).
type Ref struct {
	ID         uuid.UUID
	Title      string
	Kind       string
	DivisionID uuid.UUID
	Format     string // markdown | docx (knowledge_items.content_format)
}

// Link is a direct link on a target (contract KnowledgeLinkItem).
type Link struct {
	Ref
	LinkedAt time.Time
	LinkedBy uuid.UUID
}

// Related is one TaskDetail.related_knowledge entry.
type Related struct {
	Ref
	InheritedFrom string // FromTask | FromKpi | FromProject
}

// LinkedTarget is one KnowledgeDetail.linked_targets entry.
type LinkedTarget struct {
	Type       TargetType
	ID         uuid.UUID
	Name       string // objective/KPI/project name or task title
	DivisionID uuid.UUID
	LinkedAt   time.Time
}

// AddResult is the outcome of Add (contract KnowledgeLink; Created false →
// 200 already linked, true → 201).
type AddResult struct {
	Target  Target
	Ref     Ref
	Created bool
	At      time.Time
	By      uuid.UUID
}

// TxRunner runs fn in the caller's tenant transaction (handlers.Deps.InTx).
type TxRunner func(ctx context.Context, fn func(tx pgx.Tx) error) error

// Service implements the link mutations.
type Service struct {
	InTx TxRunner
	// Today returns the calendar date in the organization time zone
	// (handlers.Deps.TodayFor) for the past-year rule of objectives/KPIs;
	// nil = today in the principal's time zone.
	Today func() time.Time
}

// ---- shared helpers -----------------------------------------------------------

// MaxTemplateTasks bounds the template task index (ProjectTemplateInput.tasks
// maxItems 100; the column CHECK allows 0..999).
const MaxTemplateTasks = 100

// readFilter is the KR parameters for p: restricted=false for admin/manager,
// otherwise the readable division set (authz.ReadableDivisions, never nil).
func readFilter(p authz.Principal) (restricted bool, ids []uuid.UUID) {
	vis := authz.ReadableDivisions(p)
	if vis.All {
		return false, []uuid.UUID{}
	}
	if vis.IDs == nil {
		return true, []uuid.UUID{}
	}
	return true, vis.IDs
}

// cols returns the per-type FK columns of t (exactly one non-nil).
func cols(t Target) (objective, kpi, project, task *uuid.UUID) {
	id := t.ID
	switch t.Type {
	case TargetObjective:
		return &id, nil, nil, nil
	case TargetKpi:
		return nil, &id, nil, nil
	case TargetProject:
		return nil, nil, &id, nil
	default:
		return nil, nil, nil, &id
	}
}

func ts(t pgtype.Timestamptz) time.Time { return t.Time.UTC() }

func notFoundIfNoRows(err error) error {
	if errors.Is(err, pgx.ErrNoRows) {
		return apperr.ErrNotFound
	}
	return err
}

// errKnowledgeNotFound: knowledge_id missing, deleted, other tenant or not
// readable — one answer for all (existence is never revealed).
func errKnowledgeNotFound(field string) error {
	v := &apperr.ValidationError{}
	v.Add(field, "not_found", "Knowledge item not found.")
	return v
}

var errLinkLimit = apperr.New(apperr.ErrValidation, CodeLinkLimit,
	"A record holds at most 10 knowledge links.")

// ---- reads inside an existing tenant transaction ---------------------------

// ListForTarget returns the direct links of one target that p may read,
// newest first, at most MaxPerTarget. The caller has already authorized
// reading the target. Used by the objective/KPI/project detail builders.
func ListForTarget(ctx context.Context, qq *q.Queries, p authz.Principal, t Target) ([]Link, error) {
	restricted, ids := readFilter(p)
	o, k, pr, tk := cols(t)
	rows, err := qq.KnowledgeLinksForTarget(ctx, q.KnowledgeLinksForTargetParams{
		TenantID: p.TenantID, ObjectiveID: o, KpiID: k, ProjectID: pr, TaskID: tk,
		Restricted: restricted, DivisionIds: ids, UserID: p.UserID, RowLimit: MaxPerTarget,
	})
	if err != nil {
		return nil, err
	}
	out := make([]Link, 0, len(rows))
	for _, r := range rows {
		out = append(out, Link{
			Ref:      Ref{ID: r.ID, Title: r.Title, Kind: r.Kind, DivisionID: r.DivisionID, Format: r.ContentFormat},
			LinkedAt: ts(r.LinkedAt), LinkedBy: r.LinkedBy,
		})
	}
	return out, nil
}

// ListForKnowledge returns the live records knowledgeID is linked to that p
// may read (same visibility as reading each record), newest link first, at
// most MaxLinkedTargets; truncated reports that more readable ones exist.
// The caller has already authorized reading the knowledge item. Called by
// the KnowledgeDetail builder (internal/knowledge).
func ListForKnowledge(ctx context.Context, qq *q.Queries, p authz.Principal, knowledgeID uuid.UUID) (targets []LinkedTarget, truncated bool, err error) {
	restricted, ids := readFilter(p)
	rows, err := qq.KnowledgeLinkedTargets(ctx, q.KnowledgeLinkedTargetsParams{
		TenantID: p.TenantID, KnowledgeID: knowledgeID, Restricted: restricted, DivisionIds: ids,
		UserID: p.UserID, RowLimit: MaxLinkedTargets + 1,
	})
	if err != nil {
		return nil, false, err
	}
	if len(rows) > MaxLinkedTargets {
		rows, truncated = rows[:MaxLinkedTargets], true
	}
	targets = make([]LinkedTarget, 0, len(rows))
	for _, r := range rows {
		targets = append(targets, LinkedTarget{Type: TargetType(r.TargetType), ID: r.TargetID, Name: r.Name,
			DivisionID: r.DivisionID, LinkedAt: ts(r.LinkedAt)})
	}
	return targets, truncated, nil
}

// RelatedForTask returns TaskDetail.related_knowledge: the task's direct
// links plus those of its KPI (kpiID) and project (projectID), deduplicated
// (task > kpi > project), direct first then newest link first, readable by p
// and live only, at most MaxRelated — in one query. The caller has already
// authorized reading the task.
func RelatedForTask(ctx context.Context, qq *q.Queries, p authz.Principal, taskID uuid.UUID, kpiID, projectID *uuid.UUID) ([]Related, error) {
	restricted, ids := readFilter(p)
	rows, err := qq.KnowledgeLinksRelatedForTask(ctx, q.KnowledgeLinksRelatedForTaskParams{
		TenantID: p.TenantID, TaskID: &taskID, KpiID: kpiID, ProjectID: projectID,
		Restricted: restricted, DivisionIds: ids, UserID: p.UserID, RowLimit: MaxRelated,
	})
	if err != nil {
		return nil, err
	}
	out := make([]Related, 0, len(rows))
	for _, r := range rows {
		out = append(out, Related{
			Ref:           Ref{ID: r.ID, Title: r.Title, Kind: r.Kind, DivisionID: r.DivisionID, Format: r.ContentFormat},
			InheritedFrom: r.InheritedFrom,
		})
	}
	return out, nil
}

// ---- mutations (own transaction, authz, audit) -------------------------------

func (s *Service) today(p authz.Principal) time.Time {
	if s.Today != nil {
		return s.Today()
	}
	return progress.DateOf(time.Now(), p.Loc())
}

// lockTarget locks the live target row and authorizes the link change with
// the target's write rule (not readable → 404, readable without the right →
// 403).
func (s *Service) lockTarget(ctx context.Context, qq *q.Queries, p authz.Principal, t Target) error {
	switch t.Type {
	case TargetObjective:
		r, err := qq.KnowledgeLinkLockObjective(ctx, q.KnowledgeLinkLockObjectiveParams{TenantID: p.TenantID, ID: t.ID})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		return authz.Require(ctx, authz.ActionObjectiveWrite, authz.Resource{DivisionID: r.DivisionID,
			PastYear: progress.IsPastYear(int(r.Year), s.today(p))})
	case TargetKpi:
		r, err := qq.KnowledgeLinkLockKpi(ctx, q.KnowledgeLinkLockKpiParams{TenantID: p.TenantID, ID: t.ID})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		return authz.Require(ctx, authz.ActionKpiLinkKnowledge, authz.Resource{DivisionID: r.DivisionID,
			IsPIC: r.PicID != nil && *r.PicID == p.UserID, PastYear: progress.IsPastYear(int(r.ObjectiveYear), s.today(p))})
	case TargetProject:
		r, err := qq.KnowledgeLinkLockProject(ctx, q.KnowledgeLinkLockProjectParams{TenantID: p.TenantID, ID: t.ID})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		return authz.Require(ctx, authz.ActionProjectWrite, authz.Resource{DivisionID: r.DivisionID,
			IsCreator: r.CreatedBy == p.UserID})
	case TargetTask:
		r, err := qq.KnowledgeLinkLockTask(ctx, q.KnowledgeLinkLockTaskParams{TenantID: p.TenantID, ID: t.ID})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		return authz.Require(ctx, authz.ActionTaskLinkKnowledge, authz.Resource{DivisionID: r.DivisionID,
			IsCreator: r.CreatedBy == p.UserID, IsAssignee: r.AssigneeID != nil && *r.AssigneeID == p.UserID})
	}
	return apperr.ErrNotFound
}

// readableItem returns the live item if p may read it (pgx.ErrNoRows otherwise).
func readableItem(ctx context.Context, qq *q.Queries, p authz.Principal, id uuid.UUID) (Ref, error) {
	restricted, ids := readFilter(p)
	r, err := qq.KnowledgeLinkReadableItem(ctx, q.KnowledgeLinkReadableItemParams{TenantID: p.TenantID, ID: id,
		Restricted: restricted, DivisionIds: ids, UserID: p.UserID})
	if err != nil {
		return Ref{}, err
	}
	return Ref{ID: r.ID, Title: r.Title, Kind: r.Kind, DivisionID: r.DivisionID, Format: r.ContentFormat}, nil
}

// linkFields are the audited business fields (ids only).
func linkFields(t Target, knowledgeID uuid.UUID) audit.Fields {
	return audit.Fields{"knowledge_id": knowledgeID.String(), "target_type": string(t.Type), "target_id": t.ID.String()}
}

// auditLink records action on the target entity.
func auditLink(ctx context.Context, tx pgx.Tx, action string, t Target, before, after audit.Fields) error {
	switch t.Type {
	case TargetObjective:
		return audit.Record(ctx, tx, audit.Event{Action: action, EntityType: audit.EntityObjective, EntityID: t.ID, Before: before, After: after})
	case TargetKpi:
		return audit.Record(ctx, tx, audit.Event{Action: action, EntityType: audit.EntityKPI, EntityID: t.ID, Before: before, After: after})
	case TargetProject:
		return audit.Record(ctx, tx, audit.Event{Action: action, EntityType: audit.EntityProject, EntityID: t.ID, Before: before, After: after})
	default:
		return audit.Record(ctx, tx, audit.Event{Action: action, EntityType: audit.EntityTask, EntityID: t.ID, Before: before, After: after})
	}
}

// Add links knowledgeID to t: authorizes the target (unreadable → 404, no
// right → 403), requires a live readable item (422 knowledge_id not_found),
// enforces MaxPerTarget under a lock on the target row (422 CodeLinkLimit),
// is a no-op returning Created=false when already linked, and audits
// knowledge_link.create. Runs inside the idempotency transaction.
func (s *Service) Add(ctx context.Context, t Target, knowledgeID uuid.UUID) (AddResult, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return AddResult{}, err
	}
	var out AddResult
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if err := s.lockTarget(ctx, qq, p, t); err != nil {
			return err
		}
		ref, err := readableItem(ctx, qq, p, knowledgeID)
		if errors.Is(err, pgx.ErrNoRows) {
			return errKnowledgeNotFound("knowledge_id")
		}
		if err != nil {
			return err
		}
		o, k, pr, tk := cols(t)
		cur, err := qq.KnowledgeLinkFind(ctx, q.KnowledgeLinkFindParams{TenantID: p.TenantID, KnowledgeID: knowledgeID,
			ObjectiveID: o, KpiID: k, ProjectID: pr, TaskID: tk})
		switch {
		case err == nil:
			out = AddResult{Target: t, Ref: ref, Created: false, At: ts(cur.CreatedAt), By: cur.CreatedBy}
			return nil
		case !errors.Is(err, pgx.ErrNoRows):
			return err
		}
		n, err := qq.KnowledgeLinkCount(ctx, q.KnowledgeLinkCountParams{TenantID: p.TenantID,
			ObjectiveID: o, KpiID: k, ProjectID: pr, TaskID: tk})
		if err != nil {
			return err
		}
		if n >= MaxPerTarget {
			return errLinkLimit
		}
		row, err := qq.KnowledgeLinkInsert(ctx, q.KnowledgeLinkInsertParams{TenantID: p.TenantID, KnowledgeID: knowledgeID,
			ObjectiveID: o, KpiID: k, ProjectID: pr, TaskID: tk, CreatedBy: p.UserID})
		if err != nil {
			return err
		}
		out = AddResult{Target: t, Ref: ref, Created: true, At: ts(row.CreatedAt), By: p.UserID}
		return auditLink(ctx, tx, "knowledge_link.create", t, nil, linkFields(t, knowledgeID))
	})
	return out, err
}

// Remove deletes the direct link (404 when the target or item is not
// readable or the link does not exist) and audits knowledge_link.delete.
func (s *Service) Remove(ctx context.Context, t Target, knowledgeID uuid.UUID) error {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return err
	}
	return s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if err := s.lockTarget(ctx, qq, p, t); err != nil {
			return err
		}
		if _, err := readableItem(ctx, qq, p, knowledgeID); err != nil {
			return notFoundIfNoRows(err)
		}
		o, k, pr, tk := cols(t)
		cur, err := qq.KnowledgeLinkFind(ctx, q.KnowledgeLinkFindParams{TenantID: p.TenantID, KnowledgeID: knowledgeID,
			ObjectiveID: o, KpiID: k, ProjectID: pr, TaskID: tk})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		if err := qq.KnowledgeLinkDelete(ctx, q.KnowledgeLinkDeleteParams{TenantID: p.TenantID, ID: cur.ID}); err != nil {
			return err
		}
		return auditLink(ctx, tx, "knowledge_link.delete", t, linkFields(t, knowledgeID), nil)
	})
}

// ---- project templates (inside the template/project transaction) ------------

// SetTemplateTaskLinks replaces the links of templateID: byTask[i] are the
// knowledge ids of template task i (≤ MaxPerTarget each, no duplicates).
// Each id must be live and readable by p; otherwise it returns an
// apperr validation error with field tasks[i].knowledge_ids[j] code
// not_found. Called when a template is created or its tasks are replaced.
func SetTemplateTaskLinks(ctx context.Context, qq *q.Queries, p authz.Principal, templateID uuid.UUID, byTask [][]uuid.UUID) error {
	if err := qq.TemplateTaskKnowledgeLinksDelete(ctx, q.TemplateTaskKnowledgeLinksDeleteParams{
		TenantID: p.TenantID, TemplateID: templateID}); err != nil {
		return err
	}
	var idx []int16
	var all []uuid.UUID
	for i, ids := range byTask {
		if i >= MaxTemplateTasks {
			break // the template validator bounds tasks; defensive
		}
		for _, id := range ids {
			idx = append(idx, int16(i)) //nolint:gosec // i < MaxTemplateTasks
			all = append(all, id)
		}
	}
	if len(all) == 0 {
		return nil
	}
	restricted, divs := readFilter(p)
	ok, err := qq.KnowledgeLinkReadableIDs(ctx, q.KnowledgeLinkReadableIDsParams{TenantID: p.TenantID, Ids: all,
		Restricted: restricted, DivisionIds: divs, UserID: p.UserID})
	if err != nil {
		return err
	}
	readable := make(map[uuid.UUID]bool, len(ok))
	for _, id := range ok {
		readable[id] = true
	}
	v := &apperr.ValidationError{}
	for i, ids := range byTask {
		for j, id := range ids {
			if !readable[id] {
				v.Add(apperr.Index(apperr.Index("tasks", i)+".knowledge_ids", j), "not_found", "Knowledge item not found.")
			}
		}
	}
	if err := v.OrNil(); err != nil {
		return err
	}
	return qq.TemplateTaskKnowledgeLinksInsert(ctx, q.TemplateTaskKnowledgeLinksInsertParams{TenantID: p.TenantID,
		TemplateID: templateID, CreatedBy: p.UserID, TaskIndexes: idx, KnowledgeIds: all})
}

// TemplateTaskLinks returns, per template task index (len taskCount), the
// linked items p may read (live only) for ProjectTemplateTask.knowledge.
func TemplateTaskLinks(ctx context.Context, qq *q.Queries, p authz.Principal, templateID uuid.UUID, taskCount int) ([][]Ref, error) {
	out := make([][]Ref, taskCount)
	for i := range out {
		out[i] = []Ref{}
	}
	if taskCount == 0 {
		return out, nil
	}
	restricted, ids := readFilter(p)
	rows, err := qq.TemplateTaskKnowledgeLinks(ctx, q.TemplateTaskKnowledgeLinksParams{TenantID: p.TenantID,
		TemplateID: templateID, Restricted: restricted, DivisionIds: ids, UserID: p.UserID,
		RowLimit: MaxTemplateTasks * MaxPerTarget})
	if err != nil {
		return nil, err
	}
	for _, r := range rows {
		i := int(r.TaskIndex)
		if i < 0 || i >= taskCount || len(out[i]) >= MaxPerTarget {
			continue
		}
		out[i] = append(out[i], Ref{ID: r.ID, Title: r.Title, Kind: r.Kind, DivisionID: r.DivisionID, Format: r.ContentFormat})
	}
	return out, nil
}

// CopyTemplateLinks copies the template task links to the tasks created from
// the template: taskIDs[i] is the new task for template task i. Items deleted
// since are skipped; readability is not re-checked (links are filtered on
// read). Called by project creation from a template, in its transaction.
func CopyTemplateLinks(ctx context.Context, qq *q.Queries, p authz.Principal, templateID uuid.UUID, taskIDs []uuid.UUID) error {
	if len(taskIDs) == 0 {
		return nil
	}
	return qq.TemplateTaskKnowledgeLinksCopy(ctx, q.TemplateTaskKnowledgeLinksCopyParams{TenantID: p.TenantID,
		CreatedBy: p.UserID, TaskIds: taskIDs, TemplateID: templateID})
}
