package projects

import (
	"context"
	"errors"
	"time"
	"uuid"

	"encoding/json/v2"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/palemo/palemo/v2/api/internal/audit"
	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/knowledgelinks"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/platform/pagination"
)

// Template bounds (openapi.yaml ProjectTemplateCreate; foundation decision 6).
const (
	MaxTemplateTasks     = 100
	MaxTemplateChecklist = 30
	MaxOffsetDays        = 3650
)

// TemplateTask is one task of a template structure (offsets in days
// relative to the project start_date).
type TemplateTask struct {
	Title           string   `json:"title"`
	Description     *string  `json:"description"`
	OffsetStartDays int32    `json:"offset_start_days"`
	OffsetDueDays   int32    `json:"offset_due_days"`
	Checklist       []string `json:"checklist"`
	// KnowledgeIDs (input only) are the knowledge items to link to this
	// task; Knowledge (output only) the linked items the caller may read.
	// Both live in template_task_knowledge_links, never in structure_json.
	KnowledgeIDs []uuid.UUID          `json:"-"`
	Knowledge    []knowledgelinks.Ref `json:"-"`
}

// Structure is the stored template structure (project_templates.structure_json).
// DurationDays is the largest offset_due_days (0 without tasks).
type Structure struct {
	DurationDays int32          `json:"duration_days"`
	Tasks        []TemplateTask `json:"tasks"`
}

// Template is a project template; Tasks is nil for list items.
type Template struct {
	ID           uuid.UUID
	Name         string
	Description  *string
	ProjectType  *string
	DurationDays int32
	TaskCount    int32
	Tasks        []TemplateTask
	Version      int32
	CreatedAt    time.Time
	UpdatedAt    time.Time
}

var errTemplateNameTaken = apperr.New(apperr.ErrConflict, httpx.CodeConflict,
	"A project template with this name already exists.")

// decodeStructure parses and re-checks a stored structure (bounded; a row
// written outside the API is treated as corrupt, not trusted).
func decodeStructure(b []byte) (Structure, error) {
	var st Structure
	if err := json.Unmarshal(b, &st); err != nil {
		return Structure{}, err
	}
	if len(st.Tasks) > MaxTemplateTasks {
		return Structure{}, errors.New("projects: template structure exceeds bounds")
	}
	for _, t := range st.Tasks {
		if len(t.Checklist) > MaxTemplateChecklist || t.OffsetStartDays < 0 || t.OffsetDueDays < t.OffsetStartDays || t.OffsetDueDays > MaxOffsetDays {
			return Structure{}, errors.New("projects: template structure exceeds bounds")
		}
	}
	return st, nil
}

func templateFrom(id uuid.UUID, name string, desc, typ pgtype.Text, st Structure, version int32, created, updated pgtype.Timestamptz) Template {
	tasks := st.Tasks
	if tasks == nil {
		tasks = []TemplateTask{}
	}
	for i := range tasks {
		if tasks[i].Checklist == nil {
			tasks[i].Checklist = []string{}
		}
	}
	return Template{
		ID: id, Name: name, Description: textPtr(desc), ProjectType: textPtr(typ),
		DurationDays: st.DurationDays, TaskCount: int32(len(tasks)), Tasks: tasks, //nolint:gosec // bounded
		Version: version, CreatedAt: created.Time.UTC(), UpdatedAt: updated.Time.UTC(),
	}
}

type templateListRow = q.ListProjectTemplatesRow

// TemplateList is the search/sort input of GET /project-templates: Q is the
// lower-cased trimmed name substring ("" = none), Sort name or created_at.
type TemplateList struct {
	Q    string
	Sort pagination.Sort
}

// ListTemplates lists the tenant's templates filtered by f.Q and ordered by
// f.Sort (name or created_at, then id).
func (s *Service) ListTemplates(ctx context.Context, cursor *string, limit int, f TemplateList) (pagination.Page[Template], error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return pagination.Page[Template]{}, err
	}
	if err := authz.Require(ctx, authz.ActionTemplateRead, authz.Resource{}); err != nil {
		return pagination.Page[Template]{}, err
	}
	fh := pagination.FilterHash("project_templates:"+f.Sort.Tag(), pagination.Filters{"q": f.Q})
	var out pagination.Page[Template]
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		resolve := func(id uuid.UUID) ([]string, error) {
			n, err := qq.GetProjectTemplateName(ctx, q.GetProjectTemplateNameParams{TenantID: p.TenantID, ID: id})
			if errors.Is(err, pgx.ErrNoRows) {
				return nil, pagination.ErrInvalidCursor
			}
			return []string{n}, err
		}
		fetch := func(after []string, id uuid.UUID, limit int32, backward bool) ([]templateListRow, error) {
			shape := f.Sort.ShapeOf(after == nil, backward)
			if f.Sort.Key == "created_at" {
				at, err := pagination.TimeBound(after, shape)
				if err != nil {
					return nil, err
				}
				if shape == pagination.After {
					rs, err := qq.ListProjectTemplatesByCreated(ctx, q.ListProjectTemplatesByCreatedParams{TenantID: p.TenantID, Q: f.Q, AfterAt: at, AfterID: id, RowLimit: limit})
					return convRows(rs, func(r q.ListProjectTemplatesByCreatedRow) templateListRow { return templateListRow(r) }), err
				}
				rs, err := qq.ListProjectTemplatesByCreatedBefore(ctx, q.ListProjectTemplatesByCreatedBeforeParams{TenantID: p.TenantID, Q: f.Q, BeforeAt: at, BeforeID: id, RowLimit: limit})
				return convRows(rs, func(r q.ListProjectTemplatesByCreatedBeforeRow) templateListRow { return templateListRow(r) }), err
			}
			name, err := pagination.NameBound(after)
			if err != nil {
				return nil, err
			}
			switch shape {
			case pagination.After:
				return qq.ListProjectTemplates(ctx, q.ListProjectTemplatesParams{TenantID: p.TenantID, Q: f.Q, AfterName: name, AfterID: id, RowLimit: limit})
			case pagination.Before:
				rs, err := qq.ListProjectTemplatesBefore(ctx, q.ListProjectTemplatesBeforeParams{TenantID: p.TenantID, Q: f.Q, BeforeName: name, BeforeID: id, RowLimit: limit})
				return convRows(rs, func(r q.ListProjectTemplatesBeforeRow) templateListRow { return templateListRow(r) }), err
			default:
				rs, err := qq.ListProjectTemplatesLast(ctx, q.ListProjectTemplatesLastParams{TenantID: p.TenantID, Q: f.Q, RowLimit: limit})
				return convRows(rs, func(r q.ListProjectTemplatesLastRow) templateListRow { return templateListRow(r) }), err
			}
		}
		key := func(r templateListRow) ([]string, uuid.UUID) {
			if f.Sort.Key == "created_at" {
				return []string{pagination.TimeValue(r.CreatedAt)}, r.ID
			}
			return []string{r.Name}, r.ID
		}
		page, err := pagination.Keyset(cursor, limit, fh, key, resolve, fetch)
		if err != nil {
			return err
		}
		out = pagination.MapPage(page, func(r templateListRow) Template {
			return Template{
				ID: r.ID, Name: r.Name, Description: textPtr(r.Description), ProjectType: textPtr(r.ProjectType),
				DurationDays: r.DurationDays, TaskCount: r.TaskCount, Version: r.Version,
				CreatedAt: r.CreatedAt.Time.UTC(), UpdatedAt: r.UpdatedAt.Time.UTC(),
			}
		})
		return nil
	})
	return out, err
}

// GetTemplate returns a template with its structure.
func (s *Service) GetTemplate(ctx context.Context, id uuid.UUID) (Template, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Template{}, err
	}
	if err := authz.Require(ctx, authz.ActionTemplateRead, authz.Resource{}); err != nil {
		return Template{}, err
	}
	var out Template
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		r, err := q.New(tx).GetProjectTemplate(ctx, q.GetProjectTemplateParams{TenantID: p.TenantID, ID: id})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		st, err := decodeStructure(r.StructureJson)
		if err != nil {
			return err
		}
		out = templateFrom(r.ID, r.Name, r.Description, r.ProjectType, st, r.Version, r.CreatedAt, r.UpdatedAt)
		return withTaskKnowledge(ctx, q.New(tx), p, &out)
	})
	return out, err
}

// withTaskKnowledge fills Tasks[i].Knowledge (readable, live items; one query).
func withTaskKnowledge(ctx context.Context, qq *q.Queries, p authz.Principal, t *Template) error {
	refs, err := knowledgelinks.TemplateTaskLinks(ctx, qq, p, t.ID, len(t.Tasks))
	if err != nil {
		return err
	}
	for i := range t.Tasks {
		t.Tasks[i].Knowledge = refs[i]
	}
	return nil
}

// setTaskKnowledge replaces the template's task links with tasks[i].KnowledgeIDs
// (422 tasks[i].knowledge_ids[j] not_found for a missing or unreadable item)
// and returns the number of links for the audit.
func setTaskKnowledge(ctx context.Context, qq *q.Queries, p authz.Principal, templateID uuid.UUID, tasks []TemplateTask) (int, error) {
	byTask := make([][]uuid.UUID, len(tasks))
	n := 0
	for i, t := range tasks {
		byTask[i] = t.KnowledgeIDs
		n += len(t.KnowledgeIDs)
	}
	return n, knowledgelinks.SetTemplateTaskLinks(ctx, qq, p, templateID, byTask)
}

// TemplateInput is a validated createProjectTemplate body.
type TemplateInput struct {
	Name        string
	Description *string
	ProjectType *string
	Tasks       []TemplateTask
}

// CreateTemplate creates a template (manager, admin; idempotent; audited).
func (s *Service) CreateTemplate(ctx context.Context, in TemplateInput) (Template, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Template{}, err
	}
	if err := authz.Require(ctx, authz.ActionTemplateWrite, authz.Resource{}); err != nil {
		return Template{}, err
	}
	st, raw, err := buildStructure(in.Tasks)
	if err != nil {
		return Template{}, err
	}
	var out Template
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		r, err := qq.CreateProjectTemplate(ctx, q.CreateProjectTemplateParams{
			TenantID: p.TenantID, Name: in.Name, Description: ptrText(in.Description),
			ProjectType: ptrText(in.ProjectType), StructureJson: raw, CreatedBy: p.UserID,
		})
		if isUniqueViolation(err, "project_templates_tenant_name_uidx") {
			return errTemplateNameTaken
		}
		if err != nil {
			return err
		}
		links, err := setTaskKnowledge(ctx, qq, p, r.ID, in.Tasks)
		if err != nil {
			return err
		}
		out = templateFrom(r.ID, r.Name, r.Description, r.ProjectType, st, r.Version, r.CreatedAt, r.UpdatedAt)
		if err := withTaskKnowledge(ctx, qq, p, &out); err != nil {
			return err
		}
		after := templateAudit(r.Name, in.Description, in.ProjectType, st, 0)
		after["knowledge_link_count"] = links
		return audit.Record(ctx, tx, audit.Event{
			Action: "project_template.create", EntityType: audit.EntityProjectTemplate, EntityID: r.ID,
			After: after,
		})
	})
	return out, err
}

// DeleteTemplate soft-deletes a template (manager, admin). version nil =
// no If-Match. Projects created from it keep their tasks and template_id.
func (s *Service) DeleteTemplate(ctx context.Context, id uuid.UUID, version *int32) error {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return err
	}
	if err := authz.Require(ctx, authz.ActionTemplateWrite, authz.Resource{}); err != nil {
		return err
	}
	return s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		cur, err := qq.GetProjectTemplate(ctx, q.GetProjectTemplateParams{TenantID: p.TenantID, ID: id})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		v := pgtype.Int4{}
		if version != nil {
			v = pgtype.Int4{Int32: *version, Valid: true}
		}
		if _, err := qq.DeleteProjectTemplate(ctx, q.DeleteProjectTemplateParams{TenantID: p.TenantID, ID: id, Version: v}); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return errVersionMismatch
			}
			return err
		}
		return audit.Record(ctx, tx, audit.Event{
			Action: "project_template.delete", EntityType: audit.EntityProjectTemplate, EntityID: id,
			Before: audit.Fields{"name": cur.Name, "version": cur.Version},
		})
	})
}

// buildStructure normalizes validated tasks into the stored structure
// (duration = largest offset_due_days, empty checklists as []).
func buildStructure(tasks []TemplateTask) (Structure, []byte, error) {
	st := Structure{Tasks: tasks}
	if st.Tasks == nil {
		st.Tasks = []TemplateTask{}
	}
	for i := range st.Tasks {
		st.DurationDays = max(st.DurationDays, st.Tasks[i].OffsetDueDays)
		if st.Tasks[i].Checklist == nil {
			st.Tasks[i].Checklist = []string{}
		}
	}
	raw, err := json.Marshal(st)
	return st, raw, err
}

// templateAudit is the audited summary of a template (no task text).
// version 0 is omitted (create).
func templateAudit(name string, desc, typ *string, st Structure, version int32) audit.Fields {
	checklist := 0
	for _, t := range st.Tasks {
		checklist += len(t.Checklist)
	}
	f := audit.Fields{"name": name, "description": strOrNil(desc), "project_type": strOrNil(typ),
		"task_count": len(st.Tasks), "checklist_item_count": checklist, "duration_days": st.DurationDays}
	if version != 0 {
		f["version"] = version
	}
	return f
}

// TemplatePatch is a validated updateProjectTemplate body. Set* flags mark
// nullable members that were present (nil value = clear); Tasks nil = keep
// the current tasks, non-nil (possibly empty) = replace them all.
type TemplatePatch struct {
	Name           *string
	SetDescription bool
	Description    *string
	SetType        bool
	ProjectType    *string
	Tasks          *[]TemplateTask
}

// UpdateTemplate applies a PATCH with If-Match (manager, admin; audited).
// The row is locked, the patch merged and the whole structure written in
// one statement, so a tasks replacement is atomic.
func (s *Service) UpdateTemplate(ctx context.Context, id uuid.UUID, version int32, in TemplatePatch) (Template, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Template{}, err
	}
	if err := authz.Require(ctx, authz.ActionTemplateWrite, authz.Resource{}); err != nil {
		return Template{}, err
	}
	var out Template
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		cur, err := qq.LockProjectTemplate(ctx, q.LockProjectTemplateParams{TenantID: p.TenantID, ID: id})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		if version != cur.Version {
			return errVersionMismatch
		}
		curSt, err := decodeStructure(cur.StructureJson)
		if err != nil {
			return err
		}
		name, desc, typ := cur.Name, textPtr(cur.Description), textPtr(cur.ProjectType)
		if in.Name != nil {
			name = *in.Name
		}
		if in.SetDescription {
			desc = in.Description
		}
		if in.SetType {
			typ = in.ProjectType
		}
		tasks := curSt.Tasks
		if in.Tasks != nil {
			tasks = *in.Tasks
		}
		st, raw, err := buildStructure(tasks)
		if err != nil {
			return err
		}
		r, err := qq.UpdateProjectTemplate(ctx, q.UpdateProjectTemplateParams{
			Name: name, Description: ptrText(desc), ProjectType: ptrText(typ), StructureJson: raw,
			TenantID: p.TenantID, ID: id, Version: version,
		})
		if isUniqueViolation(err, "project_templates_tenant_name_uidx") {
			return errTemplateNameTaken
		}
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return errVersionMismatch
			}
			return err
		}
		after := templateAudit(r.Name, desc, typ, st, r.Version)
		if in.Tasks != nil {
			// Replacing tasks replaces their knowledge links (task indexes change).
			links, err := setTaskKnowledge(ctx, qq, p, id, *in.Tasks)
			if err != nil {
				return err
			}
			after["knowledge_link_count"] = links
		}
		out = templateFrom(r.ID, r.Name, r.Description, r.ProjectType, st, r.Version, r.CreatedAt, r.UpdatedAt)
		if err := withTaskKnowledge(ctx, qq, p, &out); err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Event{
			Action: "project_template.update", EntityType: audit.EntityProjectTemplate, EntityID: id,
			Before: templateAudit(cur.Name, textPtr(cur.Description), textPtr(cur.ProjectType), curSt, cur.Version),
			After:  after,
		})
	})
	return out, err
}
