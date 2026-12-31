package handlers

import (
	"context"
	"uuid"

	"github.com/oapi-codegen/nullable"

	"github.com/palemo/palemo/api/internal/api/gen"
	"github.com/palemo/palemo/api/internal/authz"
	"github.com/palemo/palemo/api/internal/org"
	"github.com/palemo/palemo/api/internal/platform/apperr"
	"github.com/palemo/palemo/api/internal/platform/reqctx"
	"github.com/palemo/palemo/api/internal/platform/tz"
	"github.com/palemo/palemo/api/internal/tasknum"
)

type OrgHandlers struct {
	*Deps
}

func (h *OrgHandlers) orgSvc() *org.Service { return &org.Service{InTx: h.InTx, TodayFor: h.TodayFor} }

const (
	maxNameLen            = 200
	maxVisionLen          = 2000
	maxMissionLen         = 4000
	maxSupervisors        = 50
	maxTeamMembers        = 500
	apiBase               = "/api/v1"
	maxSummaryItems       = 50
	minAuditRetentionDays = 30
	maxAuditRetentionDays = 3650
)

func personOut(p org.Person) gen.UserSummary {
	s := gen.UserSummary{Id: p.ID, Name: p.Name}
	if p.TenantRole != "" {
		s.TenantRole = nullable.NewNullableWithValue(gen.TenantRole(p.TenantRole))
	}
	if p.DivisionIDs != nil {
		d := p.DivisionIDs
		s.DivisionIds = &d
	}
	if p.Teams != nil {
		ts := make([]gen.TeamSummary, 0, len(p.Teams))
		for _, t := range p.Teams {
			ts = append(ts, gen.TeamSummary{Id: t.ID, Name: t.Name})
		}
		s.Teams = &ts
	}
	s.OpenTaskCount = p.OpenTasks
	return s
}

func peopleOut(ps []org.Person, maxItems int) []gen.UserSummary {
	out := make([]gen.UserSummary, 0, len(ps))
	for _, p := range ps {
		if len(out) == maxItems {
			break
		}
		out = append(out, personOut(p))
	}
	return out
}

func tenantOut(t org.Tenant) gen.Tenant {
	return gen.Tenant{Id: t.ID, Name: t.Name, Timezone: t.TimeZone,
		AuditRetentionDays: t.AuditRetentionDays, Version: t.Version}
}

func divisionPermsOut(p authz.Principal, id uuid.UUID, archived bool) gen.DivisionPermissions {
	f := authz.DivisionFlags(p.WithDivisionArchived(id, archived), id)
	return gen.DivisionPermissions{CanEdit: f.CanEdit, CanCreateObjective: f.CanCreateObjective,
		CanManageMembers: f.CanManageMembers, CanManageSupervisors: f.CanManageSupervisors, CanCreateProject: f.CanCreateProject,
		CanCreateTask: f.CanCreateTask, CanCreateKnowledge: f.CanCreateKnowledge, CanViewDashboard: f.CanViewDashboard,
		CanManageTeams: f.CanManageTeams, CanArchive: f.CanArchive, CanChangeTaskPrefix: f.CanChangeTaskPrefix}
}

func divisionOut(ctx context.Context) func(org.Division) gen.Division {
	p, _ := authz.PrincipalFrom(ctx)
	return func(d org.Division) gen.Division {
		return gen.Division{
			Id: d.ID, Name: d.Name, TaskPrefix: d.TaskPrefix, Vision: nullableStr(d.Vision), Mission: legacyMissionOut(d.Missions), Missions: missionsOut(d.Missions),
			Supervisors: peopleOut(d.Supervisors, maxSupervisors), TeamCount: d.TeamCount, MemberCount: d.MemberCount, ObjectiveCount: d.ObjectiveCount, Version: d.Version,
			Permissions: divisionPermsOut(p, d.ID, d.ArchivedAt != nil),
			ArchivedAt:  nullableTimeOut(d.ArchivedAt),
			CreatedAt:   d.CreatedAt, UpdatedAt: d.UpdatedAt,
		}
	}
}

func teamOut(t org.Team) gen.Team {
	return gen.Team{Id: t.ID, DivisionId: t.DivisionID, Name: t.Name, MemberCount: t.MemberCount,
		Version: t.Version, CreatedAt: t.CreatedAt, UpdatedAt: t.UpdatedAt}
}

func teamDetailOut(t org.Team) gen.TeamDetail {
	return gen.TeamDetail{Id: t.ID, DivisionId: t.DivisionID, Name: t.Name, MemberCount: t.MemberCount,
		Members: peopleOut(t.Members, maxTeamMembers), Version: t.Version,
		CreatedAt: t.CreatedAt, UpdatedAt: t.UpdatedAt}
}

func mapItems[A, B any](in []A, f func(A) B) []B {
	out := make([]B, 0, len(in))
	for _, a := range in {
		out = append(out, f(a))
	}
	return out
}

func uniqueIDs(field string, ids []uuid.UUID, maxN int) error {
	v := &apperr.ValidationError{}
	if ids == nil {
		v.Add(field, "required", "Required (send [] for an empty set).")
		return v
	}
	if len(ids) > maxN {
		v.Add(field, "too_long", "Too many items.")
		return v
	}
	seen := make(map[uuid.UUID]struct{}, len(ids))
	for i, id := range ids {
		if _, dup := seen[id]; dup || id == uuid.Nil() {
			v.Add(apperr.Index(field, i), "not_allowed", "Duplicate or empty id.")
		}
		seen[id] = struct{}{}
	}
	return v.OrNil()
}

func (h *OrgHandlers) GetTenant(ctx context.Context, _ gen.GetTenantRequestObject) (gen.GetTenantResponseObject, error) {
	t, err := h.orgSvc().GetTenant(ctx)
	if err != nil {
		return nil, err
	}
	return gen.GetTenant200JSONResponse{Body: tenantOut(t), Headers: gen.GetTenant200ResponseHeaders{
		ETag: ETag(t.Version), XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *OrgHandlers) UpdateTenant(ctx context.Context, req gen.UpdateTenantRequestObject) (gen.UpdateTenantResponseObject, error) {
	version, err := ParseIfMatch(req.Params.IfMatch)
	if err != nil {
		return nil, err
	}
	if req.Body == nil {
		return nil, errEmptyBody
	}
	if req.Body.Name == nil && req.Body.Timezone == nil && req.Body.AuditRetentionDays == nil {
		return nil, errNoFields()
	}
	v := &apperr.ValidationError{}
	var in org.TenantPatch
	if req.Body.Name != nil {
		n := requiredName(v, "name", *req.Body.Name, maxNameLen)
		in.Name = &n
	}
	if req.Body.Timezone != nil {
		z := *req.Body.Timezone
		if !tz.Valid(z) {
			v.Add("timezone", "not_allowed", "Unknown time zone; use an IANA name such as Asia/Jakarta.")
		}
		in.TimeZone = &z
	}
	if req.Body.AuditRetentionDays != nil {
		d := *req.Body.AuditRetentionDays
		if d < minAuditRetentionDays || d > maxAuditRetentionDays {
			v.Add("audit_retention_days", "out_of_range", "Audit retention must be between 30 and 3650 days.")
		}
		in.AuditRetentionDays = &d
	}
	if err := v.OrNil(); err != nil {
		return nil, err
	}
	t, err := h.orgSvc().UpdateTenant(ctx, version, in)
	if err != nil {
		return nil, err
	}
	return gen.UpdateTenant200JSONResponse{Body: tenantOut(t), Headers: gen.UpdateTenant200ResponseHeaders{
		ETag: ETag(t.Version), XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *OrgHandlers) ListDivisions(ctx context.Context, req gen.ListDivisionsRequestObject) (gen.ListDivisionsResponseObject, error) {
	nl, err := nameList(req.Params.Q, req.Params.Sort)
	if err != nil {
		return nil, err
	}
	lq, err := listQuery(req.Params.Cursor, req.Params.Limit)
	if err != nil {
		return nil, err
	}
	page, err := h.orgSvc().ListDivisions(ctx, lq, nl, req.Params.Archived != nil && *req.Params.Archived)
	if err != nil {
		return nil, err
	}
	return gen.ListDivisions200JSONResponse{Body: gen.DivisionList{
		Items: mapItems(page.Items, divisionOut(ctx)), NextCursor: nullableStr(page.NextCursor), PrevCursor: nullableStr(page.PrevCursor),
	}, Headers: gen.ListDivisions200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *OrgHandlers) CreateDivision(ctx context.Context, req gen.CreateDivisionRequestObject) (gen.CreateDivisionResponseObject, error) {
	if req.Body == nil {
		return nil, errEmptyBody
	}
	v := &apperr.ValidationError{}
	in := org.DivisionInput{Name: requiredName(v, "name", req.Body.Name, maxNameLen)}
	in.Vision, _ = optionalText(v, "vision", req.Body.Vision, maxVisionLen)
	in.Missions, _ = missionsIn(v, req.Body.Missions, req.Body.Mission, false)
	if err := v.OrNil(); err != nil {
		return nil, err
	}
	d, err := h.orgSvc().CreateDivision(ctx, in)
	if err != nil {
		return nil, err
	}
	return gen.CreateDivision201JSONResponse{Body: divisionOut(ctx)(d), Headers: gen.CreateDivision201ResponseHeaders{
		ETag: ETag(d.Version), Location: apiBase + "/divisions/" + d.ID.String(), XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *OrgHandlers) GetDivision(ctx context.Context, req gen.GetDivisionRequestObject) (gen.GetDivisionResponseObject, error) {
	d, err := h.orgSvc().GetDivision(ctx, req.DivisionId)
	if err != nil {
		return nil, err
	}
	return gen.GetDivision200JSONResponse{Body: divisionOut(ctx)(d), Headers: gen.GetDivision200ResponseHeaders{
		ETag: ETag(d.Version), XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *OrgHandlers) UpdateDivision(ctx context.Context, req gen.UpdateDivisionRequestObject) (gen.UpdateDivisionResponseObject, error) {
	version, err := ParseIfMatch(req.Params.IfMatch)
	if err != nil {
		return nil, err
	}
	if req.Body == nil {
		return nil, errEmptyBody
	}
	b := req.Body
	if b.Name == nil && b.TaskPrefix == nil && !b.Vision.IsSpecified() && !b.Mission.IsSpecified() && b.Missions == nil {
		return nil, errNoFields()
	}
	v := &apperr.ValidationError{}
	var in org.DivisionPatch
	if b.Name != nil {
		n := requiredName(v, "name", *b.Name, maxNameLen)
		in.Name = &n
	}
	if b.TaskPrefix != nil {
		if !tasknum.ValidPrefix(*b.TaskPrefix) {
			v.Add("task_prefix", "invalid_format", "Must be 1-10 characters A-Z or 0-9.")
		}
		in.TaskPrefix = b.TaskPrefix
	}
	in.Vision, in.SetVision = optionalText(v, "vision", b.Vision, maxVisionLen)
	in.Missions, in.MatchText = missionsIn(v, b.Missions, b.Mission, true)
	if err := v.OrNil(); err != nil {
		return nil, err
	}
	d, err := h.orgSvc().UpdateDivision(ctx, req.DivisionId, version, in)
	if err != nil {
		return nil, err
	}
	return gen.UpdateDivision200JSONResponse{Body: divisionOut(ctx)(d), Headers: gen.UpdateDivision200ResponseHeaders{
		ETag: ETag(d.Version), XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *OrgHandlers) ArchiveDivision(ctx context.Context, req gen.ArchiveDivisionRequestObject) (gen.ArchiveDivisionResponseObject, error) {
	version, err := ParseIfMatch(req.Params.IfMatch)
	if err != nil {
		return nil, err
	}
	d, err := h.orgSvc().ArchiveDivision(ctx, req.DivisionId, version, true)
	if err != nil {
		return nil, err
	}
	return gen.ArchiveDivision200JSONResponse{Body: divisionOut(ctx)(d), Headers: gen.ArchiveDivision200ResponseHeaders{
		ETag: ETag(d.Version), XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *OrgHandlers) UnarchiveDivision(ctx context.Context, req gen.UnarchiveDivisionRequestObject) (gen.UnarchiveDivisionResponseObject, error) {
	version, err := ParseIfMatch(req.Params.IfMatch)
	if err != nil {
		return nil, err
	}
	d, err := h.orgSvc().ArchiveDivision(ctx, req.DivisionId, version, false)
	if err != nil {
		return nil, err
	}
	return gen.UnarchiveDivision200JSONResponse{Body: divisionOut(ctx)(d), Headers: gen.UnarchiveDivision200ResponseHeaders{
		ETag: ETag(d.Version), XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *OrgHandlers) ListTeams(ctx context.Context, req gen.ListTeamsRequestObject) (gen.ListTeamsResponseObject, error) {
	nl, err := nameList(req.Params.Q, req.Params.Sort)
	if err != nil {
		return nil, err
	}
	lq, err := listQuery(req.Params.Cursor, req.Params.Limit)
	if err != nil {
		return nil, err
	}
	page, err := h.orgSvc().ListTeams(ctx, req.Params.DivisionId, lq, nl)
	if err != nil {
		return nil, err
	}
	return gen.ListTeams200JSONResponse{Body: gen.TeamList{
		Items: mapItems(page.Items, teamOut), NextCursor: nullableStr(page.NextCursor), PrevCursor: nullableStr(page.PrevCursor),
	}, Headers: gen.ListTeams200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *OrgHandlers) CreateTeam(ctx context.Context, req gen.CreateTeamRequestObject) (gen.CreateTeamResponseObject, error) {
	if req.Body == nil {
		return nil, errEmptyBody
	}
	v := &apperr.ValidationError{}
	in := org.TeamInput{DivisionID: req.Body.DivisionId, Name: requiredName(v, "name", req.Body.Name, maxNameLen)}
	if in.DivisionID == uuid.Nil() {
		v.Add("division_id", "required", "Required.")
	}
	if err := v.OrNil(); err != nil {
		return nil, err
	}
	t, err := h.orgSvc().CreateTeam(ctx, in)
	if err != nil {
		return nil, err
	}
	return gen.CreateTeam201JSONResponse{Body: teamDetailOut(t), Headers: gen.CreateTeam201ResponseHeaders{
		ETag: ETag(t.Version), Location: apiBase + "/teams/" + t.ID.String(), XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *OrgHandlers) GetTeam(ctx context.Context, req gen.GetTeamRequestObject) (gen.GetTeamResponseObject, error) {
	t, err := h.orgSvc().GetTeam(ctx, req.TeamId)
	if err != nil {
		return nil, err
	}
	return gen.GetTeam200JSONResponse{Body: teamDetailOut(t), Headers: gen.GetTeam200ResponseHeaders{
		ETag: ETag(t.Version), XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *OrgHandlers) UpdateTeam(ctx context.Context, req gen.UpdateTeamRequestObject) (gen.UpdateTeamResponseObject, error) {
	version, err := ParseIfMatch(req.Params.IfMatch)
	if err != nil {
		return nil, err
	}
	if req.Body == nil {
		return nil, errEmptyBody
	}
	if req.Body.Name == nil {
		return nil, errNoFields()
	}
	v := &apperr.ValidationError{}
	name := requiredName(v, "name", *req.Body.Name, maxNameLen)
	if err := v.OrNil(); err != nil {
		return nil, err
	}
	t, err := h.orgSvc().UpdateTeam(ctx, req.TeamId, version, name)
	if err != nil {
		return nil, err
	}
	return gen.UpdateTeam200JSONResponse{Body: teamDetailOut(t), Headers: gen.UpdateTeam200ResponseHeaders{
		ETag: ETag(t.Version), XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *OrgHandlers) SetTeamMembers(ctx context.Context, req gen.SetTeamMembersRequestObject) (gen.SetTeamMembersResponseObject, error) {
	version, err := ParseIfMatch(req.Params.IfMatch)
	if err != nil {
		return nil, err
	}
	if req.Body == nil {
		return nil, errEmptyBody
	}
	if err := uniqueIDs("user_ids", req.Body.UserIds, maxTeamMembers); err != nil {
		return nil, err
	}
	t, err := h.orgSvc().SetTeamMembers(ctx, req.TeamId, version, req.Body.UserIds)
	if err != nil {
		return nil, err
	}
	return gen.SetTeamMembers200JSONResponse{Body: teamDetailOut(t), Headers: gen.SetTeamMembers200ResponseHeaders{
		ETag: ETag(t.Version), XRequestId: reqctx.RequestID(ctx)}}, nil
}

func memberOut(m org.DivisionMember) gen.DivisionMember {
	ts := make([]gen.TeamSummary, 0, len(m.Teams))
	for _, t := range m.Teams {
		ts = append(ts, gen.TeamSummary{Id: t.ID, Name: t.Name})
	}
	return gen.DivisionMember{User: gen.UserSummary{Id: m.UserID, Name: m.Name}, Role: gen.DivisionRole(m.Role), CreatedAt: m.CreatedAt, Teams: ts}
}

func (h *OrgHandlers) ListDivisionMembers(ctx context.Context, req gen.ListDivisionMembersRequestObject) (gen.ListDivisionMembersResponseObject, error) {
	lq, err := listQuery(req.Params.Cursor, req.Params.Limit)
	if err != nil {
		return nil, err
	}
	page, err := h.orgSvc().ListDivisionMembers(ctx, req.DivisionId, lq.Cursor, lq.Limit)
	if err != nil {
		return nil, err
	}
	return gen.ListDivisionMembers200JSONResponse{Body: gen.DivisionMemberList{
		Items: mapItems(page.Items, memberOut), NextCursor: nullableStr(page.NextCursor),
	}, Headers: gen.ListDivisionMembers200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *OrgHandlers) PutDivisionMember(ctx context.Context, req gen.PutDivisionMemberRequestObject) (gen.PutDivisionMemberResponseObject, error) {
	if req.Body == nil {
		return nil, errEmptyBody
	}
	if !req.Body.Role.Valid() {
		v := &apperr.ValidationError{}
		v.Add("role", "not_allowed", "Unknown division role.")
		return nil, v
	}
	m, err := h.orgSvc().PutDivisionMember(ctx, req.DivisionId, req.UserId, authz.DivisionRole(req.Body.Role))
	if err != nil {
		return nil, err
	}
	return gen.PutDivisionMember200JSONResponse{Body: memberOut(m),
		Headers: gen.PutDivisionMember200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *OrgHandlers) DeleteDivisionMember(ctx context.Context, req gen.DeleteDivisionMemberRequestObject) (gen.DeleteDivisionMemberResponseObject, error) {
	if err := h.orgSvc().DeleteDivisionMember(ctx, req.DivisionId, req.UserId); err != nil {
		return nil, err
	}
	return gen.DeleteDivisionMember204Response{Headers: gen.NoContentResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}
