package handlers

import (
	"context"
	"strings"
	"time"
	"unicode/utf8"
	"uuid"

	"github.com/oapi-codegen/nullable"

	"github.com/palemo/palemo/v2/api/internal/api/gen"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/reqctx"
	"github.com/palemo/palemo/v2/api/internal/projects"
)

// ProjectHandlers implements project templates, projects and project people
// (PLAN phase 2: J-M2, J-V5): listProjectTemplates, getProjectTemplate,
// createProjectTemplate, deleteProjectTemplate, listProjects, createProject
// (optionally from a template), getProject, updateProject, deleteProject,
// setProjectPeople. Service layer: internal/projects. Owner: wave-3
// projects agent (this file and projects_*.go only).
type ProjectHandlers struct {
	*Deps
}

func (h *ProjectHandlers) projSvc(ctx context.Context) *projects.Service {
	return &projects.Service{InTx: h.InTx, Today: func() time.Time { return h.TodayFor(ctx) }}
}

// Contract limits (openapi.yaml Project*, ProjectTemplate*).
const (
	projMaxDescription     = 4000
	projMaxTypeLen         = 64
	projMaxTaskDescription = 10000
	projMaxChecklistTitle  = 500
)

// ---- mapping ----------------------------------------------------------

func projOut(p projects.Project) gen.Project {
	return gen.Project{
		Id: p.ID, DivisionId: p.DivisionID, Name: p.Name, Description: nullableOf(p.Description),
		ProjectType: nullableOf(p.ProjectType), Status: gen.ProjectStatus(p.Status),
		StartDate: dateOut(p.StartDate), FinishDate: dateOut(p.FinishDate), TemplateId: nullableOf(p.TemplateID),
		TasksTotal: p.TasksTotal, TasksDone: p.TasksDone, Progress: p.Progress, Risk: gen.Risk(p.Risk),
		CompletedAt: nullableTimeOut(p.CompletedAt), Version: p.Version, CreatedBy: p.CreatedBy,
		CreatedAt: p.CreatedAt, UpdatedAt: p.UpdatedAt,
		CreatedByUser:   userRefOut(&p.CreatedBy, p.CreatedByName),
		StatusChangedAt: nullableTimeOut(p.StatusChangedAt),
		StatusChangedBy: userRefOut(p.StatusChangedBy, p.StatusChangedByName),
		StatusReason:    nullableOf(p.StatusReason),
	}
}

// userRefOut is a nullable {id, name} user reference: null when the id is
// absent or the user's name did not resolve (user no longer exists).
func userRefOut(id *uuid.UUID, name *string) nullable.Nullable[gen.UserSummary] {
	if id == nil || name == nil {
		return nullable.NewNullNullable[gen.UserSummary]()
	}
	return nullable.NewNullableWithValue(gen.UserSummary{Id: *id, Name: *name})
}

// projItemsOut maps a page of projects for GET /projects, with per-row
// Project.permissions computed from the row only (no extra query).
func projItemsOut(ctx context.Context, items []projects.Project) []gen.Project {
	out := mapItems(items, projOut)
	if pr, ok := caller(ctx); ok {
		for i := range out {
			out[i].Permissions = projPerms(pr, items[i])
		}
	}
	return out
}

func projDetailOut(ctx context.Context, p projects.Project) gen.ProjectDetail {
	b := projOut(p)
	people := make([]gen.PersonAssignment, 0, len(p.People))
	for _, x := range p.People {
		s := gen.UserSummary{Id: x.UserID, Name: x.Name}
		if x.UserRole != "" {
			r := gen.Role(x.UserRole)
			s.Role = &r
		}
		people = append(people, gen.PersonAssignment{User: s, Role: gen.PeopleRole(x.Role)})
	}
	d := gen.ProjectDetail{
		Id: b.Id, DivisionId: b.DivisionId, Name: b.Name, Description: b.Description, ProjectType: b.ProjectType,
		Status: b.Status, StartDate: b.StartDate, FinishDate: b.FinishDate, TemplateId: b.TemplateId,
		TasksTotal: b.TasksTotal, TasksDone: b.TasksDone, Progress: b.Progress, Risk: b.Risk,
		CompletedAt: b.CompletedAt, Version: b.Version, CreatedBy: b.CreatedBy, CreatedAt: b.CreatedAt,
		UpdatedAt: b.UpdatedAt, People: people,
		CreatedByUser: b.CreatedByUser, StatusChangedAt: b.StatusChangedAt, StatusChangedBy: b.StatusChangedBy,
		StatusReason: b.StatusReason, KnowledgeLinks: knowledgeLinksOut(p.KnowledgeLinks),
	}
	if pr, ok := caller(ctx); ok {
		d.Permissions = projPerms(pr, p)
	}
	return d
}

func projTemplateOut(t projects.Template) gen.ProjectTemplate {
	return gen.ProjectTemplate{
		Id: t.ID, Name: t.Name, Description: nullableOf(t.Description), ProjectType: nullableOf(t.ProjectType),
		DurationDays: t.DurationDays, TaskCount: t.TaskCount, Version: t.Version,
		CreatedAt: t.CreatedAt, UpdatedAt: t.UpdatedAt,
	}
}

func projTemplateDetailOut(t projects.Template) gen.ProjectTemplateDetail {
	tasks := make([]gen.ProjectTemplateTask, 0, len(t.Tasks))
	for _, x := range t.Tasks {
		tasks = append(tasks, gen.ProjectTemplateTask{
			Title: x.Title, Description: nullableOf(x.Description), OffsetStartDays: x.OffsetStartDays,
			OffsetDueDays: x.OffsetDueDays, Checklist: x.Checklist, Knowledge: mapItems(x.Knowledge, knowledgeRefOut),
		})
	}
	return gen.ProjectTemplateDetail{
		Id: t.ID, Name: t.Name, Description: nullableOf(t.Description), ProjectType: nullableOf(t.ProjectType),
		DurationDays: t.DurationDays, TaskCount: t.TaskCount, Version: t.Version,
		CreatedAt: t.CreatedAt, UpdatedAt: t.UpdatedAt, Tasks: tasks,
	}
}

// ---- validation -------------------------------------------------------

// projLabel validates an optional single-line label (project_type): a
// blank string or null clears it.
func projLabel(v *apperr.ValidationError, field string, n nullable.Nullable[string], maxLen int) (val *string, set bool) {
	val, set = optionalText(v, field, n, maxLen)
	if val != nil && strings.ContainsAny(*val, "\r\n\t") {
		v.Add(field, "invalid_format", "Must be a single line of text.")
	}
	return val, set
}

func projTemplateTasks(v *apperr.ValidationError, in []gen.ProjectTemplateTaskInput) []projects.TemplateTask {
	if in == nil {
		v.Add("tasks", "required", "Required (send [] for no tasks).")
		return nil
	}
	if len(in) > projects.MaxTemplateTasks {
		v.Add("tasks", "too_many", "At most 100 tasks.")
		return nil
	}
	out := make([]projects.TemplateTask, 0, len(in))
	for i, t := range in {
		f := apperr.Index("tasks", i)
		task := projects.TemplateTask{
			Title:           requiredName(v, f+".title", t.Title, maxNameLen),
			OffsetStartDays: t.OffsetStartDays, OffsetDueDays: t.OffsetDueDays, Checklist: []string{},
		}
		task.Description, _ = optionalText(v, f+".description", t.Description, projMaxTaskDescription)
		if t.OffsetStartDays < 0 || t.OffsetStartDays > projects.MaxOffsetDays {
			v.Add(f+".offset_start_days", "out_of_range", "Must be 0 to 3650.")
		}
		switch {
		case t.OffsetDueDays < 0 || t.OffsetDueDays > projects.MaxOffsetDays:
			v.Add(f+".offset_due_days", "out_of_range", "Must be 0 to 3650.")
		case t.OffsetDueDays < t.OffsetStartDays:
			v.Add(f+".offset_due_days", "out_of_range", "Must be on or after offset_start_days.")
		}
		task.KnowledgeIDs = linkIDsIn(v, f+".knowledge_ids", t.KnowledgeIds)
		if t.Checklist != nil {
			if len(*t.Checklist) > projects.MaxTemplateChecklist {
				v.Add(f+".checklist", "too_many", "At most 30 checklist items.")
			} else {
				for j, c := range *t.Checklist {
					task.Checklist = append(task.Checklist, requiredName(v, apperr.Index(f+".checklist", j), c, projMaxChecklistTitle))
				}
			}
		}
		out = append(out, task)
	}
	return out
}

func projStatusFilter(s *gen.ProjectStatus) (*string, error) {
	if s == nil {
		return nil, nil
	}
	if !s.Valid() {
		return nil, errParam("status", "Unknown status.")
	}
	v := string(*s)
	return &v, nil
}

func projRiskFilter(r *gen.Risk) (*string, error) {
	if r == nil {
		return nil, nil
	}
	if !r.Valid() {
		return nil, errParam("risk", "Unknown risk.")
	}
	v := string(*r)
	return &v, nil
}

func projIfMatchOptional(v *gen.IfMatchOptional) (*int32, error) {
	if v == nil {
		return nil, nil
	}
	s := string(*v)
	n, present, err := ParseIfMatchOptional(&s)
	if err != nil || !present {
		return nil, err
	}
	return &n, nil
}

// projStatusReason validates ProjectUpdate.status_reason: only together
// with status cancelled (422 not_allowed otherwise), trimmed, 1..500
// characters, no control characters except line breaks.
func projStatusReason(v *apperr.ValidationError, raw string, status *gen.ProjectUpdateStatus) *string {
	if status == nil || *status != gen.ProjectUpdateStatus(projects.StatusCancelled) {
		v.Add("status_reason", "not_allowed", "A reason can only be given when cancelling (status cancelled).")
		return nil
	}
	s := strings.TrimSpace(raw)
	switch {
	case s == "":
		v.Add("status_reason", "required", "Must not be empty.")
	case utf8.RuneCountInString(s) > projects.MaxStatusReason:
		v.Add("status_reason", "too_long", "At most 500 characters.")
	case !utf8.ValidString(s) || hasControl(s):
		v.Add("status_reason", "invalid_format", "Contains invalid characters.")
	}
	return &s
}

// ---- templates --------------------------------------------------------

// ListProjectTemplates lists the tenant's templates (q, sort; default name, id).
func (h *ProjectHandlers) ListProjectTemplates(ctx context.Context, req gen.ListProjectTemplatesRequestObject) (gen.ListProjectTemplatesResponseObject, error) {
	nl, err := nameList(req.Params.Q, req.Params.Sort)
	if err != nil {
		return nil, err
	}
	lq, err := listQuery(req.Params.Cursor, req.Params.Limit)
	if err != nil {
		return nil, err
	}
	page, err := h.projSvc(ctx).ListTemplates(ctx, lq.Cursor, lq.Limit, projects.TemplateList{Q: nl.Q, Sort: nl.Sort})
	if err != nil {
		return nil, err
	}
	next, prev := pageCursors(page)
	return gen.ListProjectTemplates200JSONResponse{Body: gen.ProjectTemplateList{
		Items: mapItems(page.Items, projTemplateOut), NextCursor: next, PrevCursor: prev,
	}, Headers: gen.ListProjectTemplates200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

// GetProjectTemplate returns a template with its task structure.
func (h *ProjectHandlers) GetProjectTemplate(ctx context.Context, req gen.GetProjectTemplateRequestObject) (gen.GetProjectTemplateResponseObject, error) {
	t, err := h.projSvc(ctx).GetTemplate(ctx, req.TemplateId)
	if err != nil {
		return nil, err
	}
	return gen.GetProjectTemplate200JSONResponse{Body: projTemplateDetailOut(t), Headers: gen.GetProjectTemplate200ResponseHeaders{
		ETag: ETag(t.Version), XRequestId: reqctx.RequestID(ctx)}}, nil
}

// CreateProjectTemplate creates a template (manager, admin; idempotent).
func (h *ProjectHandlers) CreateProjectTemplate(ctx context.Context, req gen.CreateProjectTemplateRequestObject) (gen.CreateProjectTemplateResponseObject, error) {
	if req.Body == nil {
		return nil, errEmptyBody
	}
	b := req.Body
	v := &apperr.ValidationError{}
	in := projects.TemplateInput{Name: requiredName(v, "name", b.Name, maxNameLen)}
	in.Description, _ = optionalText(v, "description", b.Description, projMaxDescription)
	in.ProjectType, _ = projLabel(v, "project_type", b.ProjectType, projMaxTypeLen)
	in.Tasks = projTemplateTasks(v, b.Tasks)
	if err := v.OrNil(); err != nil {
		return nil, err
	}
	t, err := h.projSvc(ctx).CreateTemplate(ctx, in)
	if err != nil {
		return nil, err
	}
	return gen.CreateProjectTemplate201JSONResponse{Body: projTemplateDetailOut(t), Headers: gen.CreateProjectTemplate201ResponseHeaders{
		ETag: ETag(t.Version), Location: apiBase + "/project-templates/" + t.ID.String(), XRequestId: reqctx.RequestID(ctx)}}, nil
}

// UpdateProjectTemplate applies a PATCH with If-Match (manager, admin).
// Validation matches createProjectTemplate; tasks, when present, replace
// the whole list atomically.
func (h *ProjectHandlers) UpdateProjectTemplate(ctx context.Context, req gen.UpdateProjectTemplateRequestObject) (gen.UpdateProjectTemplateResponseObject, error) {
	version, err := ParseIfMatch(req.Params.IfMatch)
	if err != nil {
		return nil, err
	}
	if req.Body == nil {
		return nil, errEmptyBody
	}
	b := req.Body
	if b.Name == nil && !b.Description.IsSpecified() && !b.ProjectType.IsSpecified() && b.Tasks == nil {
		return nil, errNoFields()
	}
	v := &apperr.ValidationError{}
	var in projects.TemplatePatch
	if b.Name != nil {
		n := requiredName(v, "name", *b.Name, maxNameLen)
		in.Name = &n
	}
	in.Description, in.SetDescription = optionalText(v, "description", b.Description, projMaxDescription)
	in.ProjectType, in.SetType = projLabel(v, "project_type", b.ProjectType, projMaxTypeLen)
	if b.Tasks != nil {
		tasks := projTemplateTasks(v, *b.Tasks)
		in.Tasks = &tasks
	}
	if err := v.OrNil(); err != nil {
		return nil, err
	}
	t, err := h.projSvc(ctx).UpdateTemplate(ctx, req.TemplateId, version, in)
	if err != nil {
		return nil, err
	}
	return gen.UpdateProjectTemplate200JSONResponse{Body: projTemplateDetailOut(t), Headers: gen.UpdateProjectTemplate200ResponseHeaders{
		ETag: ETag(t.Version), XRequestId: reqctx.RequestID(ctx)}}, nil
}

// DeleteProjectTemplate soft-deletes a template (manager, admin).
func (h *ProjectHandlers) DeleteProjectTemplate(ctx context.Context, req gen.DeleteProjectTemplateRequestObject) (gen.DeleteProjectTemplateResponseObject, error) {
	version, err := projIfMatchOptional(req.Params.IfMatch)
	if err != nil {
		return nil, err
	}
	if err := h.projSvc(ctx).DeleteTemplate(ctx, req.TemplateId, version); err != nil {
		return nil, err
	}
	return gen.DeleteProjectTemplate204Response{Headers: gen.NoContentResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

// ---- projects ---------------------------------------------------------

// ListProjects lists readable projects with progress and risk.
func (h *ProjectHandlers) ListProjects(ctx context.Context, req gen.ListProjectsRequestObject) (gen.ListProjectsResponseObject, error) {
	lq, err := listQuery(req.Params.Cursor, req.Params.Limit)
	if err != nil {
		return nil, err
	}
	f := projects.ListFilter{Cursor: lq.Cursor, Limit: lq.Limit}
	if f.Q, err = nameQuery(req.Params.Q); err != nil {
		return nil, err
	}
	if f.Sort, err = projSort(req.Params.Sort); err != nil {
		return nil, err
	}
	if req.Params.DivisionId != nil {
		d := uuid.UUID(*req.Params.DivisionId)
		f.DivisionID = &d
	}
	if f.Status, err = projStatusFilter(req.Params.Status); err != nil {
		return nil, err
	}
	if f.Risk, err = projRiskFilter(req.Params.Risk); err != nil {
		return nil, err
	}
	page, err := h.projSvc(ctx).ListProjects(ctx, f)
	if err != nil {
		return nil, err
	}
	next, prev := pageCursors(page)
	return gen.ListProjects200JSONResponse{Body: gen.ProjectList{
		Items: projItemsOut(ctx, page.Items), NextCursor: next, PrevCursor: prev,
	}, Headers: gen.ListProjects200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

// CreateProject creates a project, optionally from a template (idempotent).
func (h *ProjectHandlers) CreateProject(ctx context.Context, req gen.CreateProjectRequestObject) (gen.CreateProjectResponseObject, error) {
	if req.Body == nil {
		return nil, errEmptyBody
	}
	b := req.Body
	v := &apperr.ValidationError{}
	in := projects.CreateInput{DivisionID: b.DivisionId, Name: requiredName(v, "name", b.Name, maxNameLen)}
	if in.DivisionID == uuid.Nil() {
		v.Add("division_id", "required", "Required.")
	}
	in.Description, _ = optionalText(v, "description", b.Description, projMaxDescription)
	in.ProjectType, _ = projLabel(v, "project_type", b.ProjectType, projMaxTypeLen)
	if b.StartDate.IsZero() {
		v.Add("start_date", "required", "Required.")
	}
	if b.FinishDate.IsZero() {
		v.Add("finish_date", "required", "Required.")
	}
	in.StartDate, in.FinishDate = dateIn(b.StartDate), dateIn(b.FinishDate)
	if tid, _ := nullableIn(b.TemplateId); tid != nil {
		if *tid == uuid.Nil() {
			v.Add("template_id", "not_found", "Template not found.")
		}
		in.TemplateID = tid
	}
	if err := v.OrNil(); err != nil {
		return nil, err
	}
	p, err := h.projSvc(ctx).CreateProject(ctx, in)
	if err != nil {
		return nil, err
	}
	return gen.CreateProject201JSONResponse{Body: projDetailOut(ctx, p), Headers: gen.CreateProject201ResponseHeaders{
		ETag: ETag(p.Version), Location: apiBase + "/projects/" + p.ID.String(), XRequestId: reqctx.RequestID(ctx)}}, nil
}

// GetProject returns a readable project with its people.
func (h *ProjectHandlers) GetProject(ctx context.Context, req gen.GetProjectRequestObject) (gen.GetProjectResponseObject, error) {
	p, err := h.projSvc(ctx).GetProject(ctx, req.ProjectId)
	if err != nil {
		return nil, err
	}
	return gen.GetProject200JSONResponse{Body: projDetailOut(ctx, p), Headers: gen.GetProject200ResponseHeaders{
		ETag: ETag(p.Version), XRequestId: reqctx.RequestID(ctx)}}, nil
}

// UpdateProject changes a project (If-Match).
func (h *ProjectHandlers) UpdateProject(ctx context.Context, req gen.UpdateProjectRequestObject) (gen.UpdateProjectResponseObject, error) {
	version, err := ParseIfMatch(req.Params.IfMatch)
	if err != nil {
		return nil, err
	}
	if req.Body == nil {
		return nil, errEmptyBody
	}
	b := req.Body
	if b.Name == nil && !b.Description.IsSpecified() && !b.ProjectType.IsSpecified() &&
		b.StartDate == nil && b.FinishDate == nil && b.Status == nil && b.StatusReason == nil {
		return nil, errNoFields()
	}
	v := &apperr.ValidationError{}
	var in projects.Patch
	if b.Name != nil {
		n := requiredName(v, "name", *b.Name, maxNameLen)
		in.Name = &n
	}
	in.Description, in.SetDescription = optionalText(v, "description", b.Description, projMaxDescription)
	in.ProjectType, in.SetType = projLabel(v, "project_type", b.ProjectType, projMaxTypeLen)
	if b.StartDate != nil {
		d := dateIn(*b.StartDate)
		in.StartDate = &d
	}
	if b.FinishDate != nil {
		d := dateIn(*b.FinishDate)
		in.FinishDate = &d
	}
	if b.Status != nil {
		switch *b.Status {
		case gen.ProjectUpdateStatus(projects.StatusActive), gen.ProjectUpdateStatus(projects.StatusCompleted),
			gen.ProjectUpdateStatus(projects.StatusCancelled):
			s := string(*b.Status)
			in.Status = &s
		default:
			v.Add("status", "not_allowed", "Only active, completed or cancelled can be set.")
		}
	}
	if b.StatusReason != nil {
		in.StatusReason = projStatusReason(v, *b.StatusReason, b.Status)
	}
	if err := v.OrNil(); err != nil {
		return nil, err
	}
	p, err := h.projSvc(ctx).UpdateProject(ctx, req.ProjectId, version, in)
	if err != nil {
		return nil, err
	}
	return gen.UpdateProject200JSONResponse{Body: projDetailOut(ctx, p), Headers: gen.UpdateProject200ResponseHeaders{
		ETag: ETag(p.Version), XRequestId: reqctx.RequestID(ctx)}}, nil
}

// DeleteProject soft-deletes a project without tasks.
func (h *ProjectHandlers) DeleteProject(ctx context.Context, req gen.DeleteProjectRequestObject) (gen.DeleteProjectResponseObject, error) {
	version, err := projIfMatchOptional(req.Params.IfMatch)
	if err != nil {
		return nil, err
	}
	if err := h.projSvc(ctx).DeleteProject(ctx, req.ProjectId, version); err != nil {
		return nil, err
	}
	return gen.DeleteProject204Response{Headers: gen.NoContentResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

// SetProjectPeople replaces the project's members and reviewers (If-Match).
func (h *ProjectHandlers) SetProjectPeople(ctx context.Context, req gen.SetProjectPeopleRequestObject) (gen.SetProjectPeopleResponseObject, error) {
	version, err := ParseIfMatch(req.Params.IfMatch)
	if err != nil {
		return nil, err
	}
	if req.Body == nil {
		return nil, errEmptyBody
	}
	people, err := projPeopleIn(req.Body.People)
	if err != nil {
		return nil, err
	}
	p, err := h.projSvc(ctx).SetProjectPeople(ctx, req.ProjectId, version, people)
	if err != nil {
		return nil, err
	}
	return gen.SetProjectPeople200JSONResponse{Body: projDetailOut(ctx, p), Headers: gen.SetProjectPeople200ResponseHeaders{
		ETag: ETag(p.Version), XRequestId: reqctx.RequestID(ctx)}}, nil
}

// projPeopleIn validates a PeoplePut set: at most 200, each user once,
// role member|reviewer.
func projPeopleIn(in []gen.PersonAssignmentInput) ([]projects.Assignment, error) {
	v := &apperr.ValidationError{}
	if in == nil {
		v.Add("people", "required", "Required (send [] for an empty set).")
		return nil, v
	}
	if len(in) > projects.MaxPeople {
		v.Add("people", "too_many", "At most 200 people.")
		return nil, v
	}
	seen := make(map[uuid.UUID]struct{}, len(in))
	out := make([]projects.Assignment, 0, len(in))
	for i, a := range in {
		f := apperr.Index("people", i)
		if _, dup := seen[a.UserId]; dup || a.UserId == uuid.Nil() {
			v.Add(f+".user_id", "not_allowed", "Duplicate or empty id.")
		}
		seen[a.UserId] = struct{}{}
		if !a.Role.Valid() {
			v.Add(f+".role", "not_allowed", "Unknown role.")
		}
		out = append(out, projects.Assignment{UserID: a.UserId, Role: string(a.Role)})
	}
	return out, v.OrNil()
}
