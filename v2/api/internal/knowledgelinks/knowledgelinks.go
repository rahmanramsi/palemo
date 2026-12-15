package knowledgelinks

import (
	"context"
	"errors"
	"slices"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/palemo/palemo/v2/api/internal/audit"
	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/platform/intconv"
	"github.com/palemo/palemo/v2/api/internal/progress"
)

const (
	MaxPerTarget     = 10
	MaxRelated       = 10
	MaxLinkedTargets = 50
)

const CodeLinkLimit = "knowledge_link_limit"

type TargetType string

const (
	TargetObjective TargetType = "objective"
	TargetKpi       TargetType = "kpi"
	TargetProject   TargetType = "project"
	TargetTask      TargetType = "task"
)

const (
	FromTask    = "task"
	FromKpi     = "kpi"
	FromProject = "project"
)

type Target struct {
	Type TargetType
	ID   uuid.UUID
}

type Ref struct {
	ID         uuid.UUID
	Title      string
	Kind       string
	DivisionID uuid.UUID
	Format     string
}

type Link struct {
	Ref
	LinkedAt time.Time
	LinkedBy uuid.UUID
}

type Related struct {
	Ref
	InheritedFrom string
}

type LinkedTarget struct {
	Type       TargetType
	ID         uuid.UUID
	Name       string
	DivisionID uuid.UUID
	LinkedAt   time.Time
}

type AddResult struct {
	Target  Target
	Ref     Ref
	Created bool
	At      time.Time
	By      uuid.UUID
}

type TxRunner func(ctx context.Context, fn func(tx pgx.Tx) error) error

type Service struct {
	InTx  TxRunner
	Today func() time.Time
}

const MaxTemplateTasks = 100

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

func errKnowledgeNotFoundHidingExistence(field string) error {
	v := &apperr.ValidationError{}
	v.Add(field, "not_found", "Knowledge item not found.")
	return v
}

var errLinkLimit = apperr.New(apperr.ErrValidation, CodeLinkLimit,
	"A record holds at most 10 knowledge links.")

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

func (s *Service) today(p authz.Principal) time.Time {
	if s.Today != nil {
		return s.Today()
	}
	return progress.DateOf(time.Now(), p.Loc())
}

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
			IsPIC: slices.Contains(r.PicIds, p.UserID), PastYear: progress.IsPastYear(int(r.ObjectiveYear), s.today(p))})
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
			IsCreator: r.CreatedBy == p.UserID, IsAssignee: slices.Contains(r.PicIds, p.UserID)})
	}
	return apperr.ErrNotFound
}

func readableItem(ctx context.Context, qq *q.Queries, p authz.Principal, id uuid.UUID) (Ref, error) {
	restricted, ids := readFilter(p)
	r, err := qq.KnowledgeLinkReadableItem(ctx, q.KnowledgeLinkReadableItemParams{TenantID: p.TenantID, ID: id,
		Restricted: restricted, DivisionIds: ids, UserID: p.UserID})
	if err != nil {
		return Ref{}, err
	}
	return Ref{ID: r.ID, Title: r.Title, Kind: r.Kind, DivisionID: r.DivisionID, Format: r.ContentFormat}, nil
}

func linkFields(t Target, knowledgeID uuid.UUID) audit.Fields {
	return audit.Fields{"knowledge_id": knowledgeID.String(), "target_type": string(t.Type), "target_id": t.ID.String()}
}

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
			return errKnowledgeNotFoundHidingExistence("knowledge_id")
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

func SetTemplateTaskLinks(ctx context.Context, qq *q.Queries, p authz.Principal, templateID uuid.UUID, byTask [][]uuid.UUID) error {
	if err := qq.TemplateTaskKnowledgeLinksDelete(ctx, q.TemplateTaskKnowledgeLinksDeleteParams{
		TenantID: p.TenantID, TemplateID: templateID}); err != nil {
		return err
	}
	var idx []int16
	var all []uuid.UUID
	for i, ids := range byTask {
		if i >= MaxTemplateTasks {
			break
		}
		for _, id := range ids {
			idx = append(idx, intconv.SaturateInt16(i))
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

func CopyTemplateLinks(ctx context.Context, qq *q.Queries, p authz.Principal, templateID uuid.UUID, taskIDs []uuid.UUID) error {
	if len(taskIDs) == 0 {
		return nil
	}
	return qq.TemplateTaskKnowledgeLinksCopy(ctx, q.TemplateTaskKnowledgeLinksCopyParams{TenantID: p.TenantID,
		CreatedBy: p.UserID, TaskIds: taskIDs, TemplateID: templateID})
}
