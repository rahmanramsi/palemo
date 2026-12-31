package handlers

import (
	"context"
	"strings"
	"time"
	"unicode/utf8"
	"uuid"

	"github.com/oapi-codegen/nullable"

	"github.com/palemo/palemo/api/internal/api/gen"
	"github.com/palemo/palemo/api/internal/platform/apperr"
	"github.com/palemo/palemo/api/internal/platform/reqctx"
	"github.com/palemo/palemo/api/internal/projects"
)

type ProjectHandlers struct {
	*Deps
}

func (h *ProjectHandlers) projSvc(ctx context.Context) *projects.Service {
	return &projects.Service{InTx: h.InTx, Today: func() time.Time { return h.TodayFor(ctx) }}
}

const projMaxDescription = 4000

func projOut(p projects.Project) gen.Project {
	return gen.Project{
		Id: p.ID, DivisionId: p.DivisionID, Name: p.Name, Description: nullableOf(p.Description),
		Status:    gen.ProjectStatus(p.Status),
		StartDate: dateOut(p.StartDate), FinishDate: dateOut(p.FinishDate),
		TasksTotal: p.TasksTotal, TasksDone: p.TasksDone, Progress: p.Progress, Risk: gen.Risk(p.Risk),
		CompletedAt: nullableTimeOut(p.CompletedAt), Version: p.Version, CreatedBy: p.CreatedBy,
		CreatedAt: p.CreatedAt, UpdatedAt: p.UpdatedAt, Pics: projPicsOut(p.PICs),
		CreatedByUser:   userRefOut(&p.CreatedBy, p.CreatedByName),
		StatusChangedAt: nullableTimeOut(p.StatusChangedAt),
		StatusChangedBy: userRefOut(p.StatusChangedBy, p.StatusChangedByName),
		StatusReason:    nullableOf(p.StatusReason),
	}
}

func projPicsOut(ps []projects.Person) []gen.UserSummary {
	out := make([]gen.UserSummary, 0, len(ps))
	for _, x := range ps {
		out = append(out, gen.UserSummary{Id: x.UserID, Name: x.Name, TenantRole: objTenantRoleOut(x.UserTenantRole)})
	}
	return out
}

func userRefOut(id *uuid.UUID, name *string) nullable.Nullable[gen.UserSummary] {
	if id == nil || name == nil {
		return nullable.NewNullNullable[gen.UserSummary]()
	}
	return nullable.NewNullableWithValue(gen.UserSummary{Id: *id, Name: *name})
}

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
		s := gen.UserSummary{Id: x.UserID, Name: x.Name, TenantRole: objTenantRoleOut(x.UserTenantRole)}
		pic := x.IsPIC
		people = append(people, gen.PersonAssignment{User: s, Role: gen.PeopleRole(x.Role), IsPic: &pic})
	}
	d := gen.ProjectDetail{
		Id: b.Id, DivisionId: b.DivisionId, Name: b.Name, Description: b.Description,
		Status: b.Status, StartDate: b.StartDate, FinishDate: b.FinishDate,
		TasksTotal: b.TasksTotal, TasksDone: b.TasksDone, Progress: b.Progress, Risk: b.Risk,
		CompletedAt: b.CompletedAt, Version: b.Version, CreatedBy: b.CreatedBy, CreatedAt: b.CreatedAt,
		UpdatedAt: b.UpdatedAt, People: people, Pics: b.Pics,
		CreatedByUser: b.CreatedByUser, StatusChangedAt: b.StatusChangedAt, StatusChangedBy: b.StatusChangedBy,
		StatusReason: b.StatusReason,
		HasTasks:     p.HasTasks, FinishDatePassed: p.FinishDatePassed,
	}
	if pr, ok := caller(ctx); ok {
		d.Permissions = projPerms(pr, p)
	}
	return d
}

func projStatusesFilter(in *gen.ProjectStatusFilter) ([]string, error) {
	if in == nil {
		return nil, nil
	}
	if len(*in) == 0 || len(*in) > len(projects.AllStatuses) {
		return nil, errParam("status", "Give 1 to 3 statuses.")
	}
	out := make([]string, 0, len(*in))
	for _, st := range *in {
		if !st.Valid() {
			return nil, errParam("status", "Unknown status.")
		}
		out = append(out, string(st))
	}
	return out, nil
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

func (h *ProjectHandlers) ListProjects(ctx context.Context, req gen.ListProjectsRequestObject) (gen.ListProjectsResponseObject, error) {
	lq, err := listQuery(req.Params.Cursor, req.Params.Limit)
	if err != nil {
		return nil, err
	}
	f := projects.ListFilter{Cursor: lq.Cursor, Limit: lq.Limit, Mine: req.Params.Mine != nil && *req.Params.Mine}
	if f.Q, err = nameQuery(req.Params.Q); err != nil {
		return nil, err
	}
	if f.Sort, err = projSort(req.Params.Sort); err != nil {
		return nil, err
	}
	if f.Statuses, err = projStatusesFilter(req.Params.Status); err != nil {
		return nil, err
	}
	if f.Risk, err = projRiskFilter(req.Params.Risk); err != nil {
		return nil, err
	}
	compact := false
	if req.Params.Fields != nil {
		if !req.Params.Fields.Valid() {
			return nil, errParam("fields", "fields must be full or compact.")
		}
		compact = *req.Params.Fields == gen.ListProjectsParamsFieldsCompact
	}
	var body gen.ListProjects200JSONResponseBody
	if compact {
		if f.Risk != nil {
			return nil, errParam("risk", "risk cannot be combined with fields=compact.")
		}
		page, err := h.projSvc(ctx).ListProjectsCompact(ctx, f)
		if err != nil {
			return nil, err
		}
		next, prev := pageCursors(page)
		items := make([]gen.ProjectCompact, 0, len(page.Items))
		for _, p := range page.Items {
			items = append(items, gen.ProjectCompact{Id: p.ID, DivisionId: p.DivisionID, Name: p.Name,
				Status: gen.ProjectStatus(p.Status), TasksTotal: p.TasksTotal, TasksDone: p.TasksDone,
				CreatedAt: p.CreatedAt, UpdatedAt: p.UpdatedAt})
		}
		err = body.FromProjectCompactList(gen.ProjectCompactList{Fields: gen.ProjectCompactListFieldsCompact, Items: items,
			NextCursor: next, PrevCursor: prev})
		if err != nil {
			return nil, err
		}
	} else {
		page, err := h.projSvc(ctx).ListProjects(ctx, f)
		if err != nil {
			return nil, err
		}
		next, prev := pageCursors(page)
		if err := body.FromProjectList(gen.ProjectList{
			Fields: gen.ProjectListFieldsFull, Items: projItemsOut(ctx, page.Items), NextCursor: next, PrevCursor: prev,
		}); err != nil {
			return nil, err
		}
	}
	return gen.ListProjects200JSONResponse{Body: body, Headers: gen.ListProjects200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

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
	in.Description, _ = optionalMarkdown(v, "description", b.Description, projMaxDescription)
	if b.StartDate.IsZero() {
		v.Add("start_date", "required", "Required.")
	}
	if b.FinishDate.IsZero() {
		v.Add("finish_date", "required", "Required.")
	}
	in.StartDate, in.FinishDate = dateIn(b.StartDate), dateIn(b.FinishDate)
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

func (h *ProjectHandlers) GetProject(ctx context.Context, req gen.GetProjectRequestObject) (gen.GetProjectResponseObject, error) {
	p, err := h.projSvc(ctx).GetProject(ctx, req.ProjectId)
	if err != nil {
		return nil, err
	}
	return gen.GetProject200JSONResponse{Body: projDetailOut(ctx, p), Headers: gen.GetProject200ResponseHeaders{
		ETag: ETag(p.Version), XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *ProjectHandlers) UpdateProject(ctx context.Context, req gen.UpdateProjectRequestObject) (gen.UpdateProjectResponseObject, error) {
	version, err := ParseIfMatch(req.Params.IfMatch)
	if err != nil {
		return nil, err
	}
	if req.Body == nil {
		return nil, errEmptyBody
	}
	b := req.Body
	if b.Name == nil && !b.Description.IsSpecified() &&
		b.StartDate == nil && b.FinishDate == nil && b.Status == nil && b.StatusReason == nil {
		return nil, errNoFields()
	}
	v := &apperr.ValidationError{}
	var in projects.Patch
	if b.Name != nil {
		n := requiredName(v, "name", *b.Name, maxNameLen)
		in.Name = &n
	}
	in.Description, in.SetDescription = optionalMarkdown(v, "description", b.Description, projMaxDescription)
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
		pic := a.IsPic != nil && *a.IsPic
		if pic && a.Role != gen.PeopleRoleMember {
			v.Add(f+".is_pic", "not_allowed", "Only a member can be a PIC.")
		}
		out = append(out, projects.Assignment{UserID: a.UserId, Role: string(a.Role), IsPIC: pic})
	}
	return out, v.OrNil()
}
