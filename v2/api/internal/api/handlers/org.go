package handlers

import (
	"context"
	"uuid"

	"github.com/palemo/palemo/v2/api/internal/api/gen"
	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/org"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/reqctx"
	"github.com/palemo/palemo/v2/api/internal/platform/tz"
)

// OrgHandlers implements tenant, divisions, supervisors, teams, users and
// people (PLAN phase 1, J-A1/J-A2). Handlers decode/validate and map;
// internal/org and internal/users hold authorization, transactions, rules
// and audit. Users and people are in org_users.go.
type OrgHandlers struct {
	*Deps
}

func (h *OrgHandlers) orgSvc() *org.Service { return &org.Service{InTx: h.InTx, TodayFor: h.TodayFor} }

// Contract limits (openapi.yaml).
const (
	maxNameLen      = 200
	maxVisionLen    = 2000
	maxMissionLen   = 4000
	maxSupervisors  = 50
	maxTeamMembers  = 500
	apiBase         = "/api/v1"
	maxSummaryItems = 50
	// Audit retention (Ecopa standard; tenants.audit_retention_days CHECK).
	minAuditRetentionDays = 30
	maxAuditRetentionDays = 3650
)

// ---- mapping ----------------------------------------------------------

func personOut(p org.Person) gen.UserSummary {
	s := gen.UserSummary{Id: p.ID, Name: p.Name}
	if p.Role != "" {
		r := gen.Role(p.Role)
		s.Role = &r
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
	return gen.Tenant{Id: t.ID, Name: t.Name, Tone: gen.Tone(t.Tone), Timezone: t.TimeZone,
		AuditRetentionDays: t.AuditRetentionDays, Version: t.Version}
}

// divisionOut maps a division; permissions are display hints computed with
// authz.Decide from the caller's principal (already loaded: supervision and
// membership sets), so a page needs no extra query.
func divisionOut(ctx context.Context) func(org.Division) gen.Division {
	p, _ := authz.PrincipalFrom(ctx)
	return func(d org.Division) gen.Division {
		// The flags follow the division's own archive state (the principal
		// set is loaded before an archive/unarchive in this request).
		f := authz.DivisionFlags(p.WithDivisionArchived(d.ID, d.ArchivedAt != nil), d.ID)
		return gen.Division{
			Id: d.ID, Name: d.Name, Vision: nullableStr(d.Vision), Mission: legacyMissionOut(d.Missions), Missions: missionsOut(d.Missions),
			Supervisors: peopleOut(d.Supervisors, maxSupervisors), TeamCount: d.TeamCount, MemberCount: d.MemberCount, ObjectiveCount: d.ObjectiveCount, Version: d.Version,
			Permissions: gen.DivisionPermissions{CanEdit: f.CanEdit, CanCreateObjective: f.CanCreateObjective,
				CanManageSupervisors: f.CanManageSupervisors, CanCreateProject: f.CanCreateProject,
				CanCreateTask: f.CanCreateTask, CanCreateKnowledge: f.CanCreateKnowledge, CanViewDashboard: f.CanViewDashboard,
				CanManageTeams: f.CanManageTeams, CanArchive: f.CanArchive},
			ArchivedAt: nullableTimeOut(d.ArchivedAt),
			CreatedAt:  d.CreatedAt, UpdatedAt: d.UpdatedAt,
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

// uniqueIDs validates a whole-set id list: at most maxN, no duplicates.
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

// ---- tenant -----------------------------------------------------------

// GetTenant returns the caller's tenant with its ETag.
func (h *OrgHandlers) GetTenant(ctx context.Context, _ gen.GetTenantRequestObject) (gen.GetTenantResponseObject, error) {
	t, err := h.orgSvc().GetTenant(ctx)
	if err != nil {
		return nil, err
	}
	return gen.GetTenant200JSONResponse{Body: tenantOut(t), Headers: gen.GetTenant200ResponseHeaders{
		ETag: ETag(t.Version), XRequestId: reqctx.RequestID(ctx)}}, nil
}

// UpdateTenant changes the organization name/tone/time zone (admin, If-Match).
func (h *OrgHandlers) UpdateTenant(ctx context.Context, req gen.UpdateTenantRequestObject) (gen.UpdateTenantResponseObject, error) {
	version, err := ParseIfMatch(req.Params.IfMatch)
	if err != nil {
		return nil, err
	}
	if req.Body == nil {
		return nil, errEmptyBody
	}
	if req.Body.Name == nil && req.Body.Tone == nil && req.Body.Timezone == nil && req.Body.AuditRetentionDays == nil {
		return nil, errNoFields()
	}
	v := &apperr.ValidationError{}
	var in org.TenantPatch
	if req.Body.Name != nil {
		n := requiredName(v, "name", *req.Body.Name, maxNameLen)
		in.Name = &n
	}
	if req.Body.Tone != nil {
		if !req.Body.Tone.Valid() {
			v.Add("tone", "not_allowed", "Unknown tone.")
		}
		t := string(*req.Body.Tone)
		in.Tone = &t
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

// ---- divisions --------------------------------------------------------

// ListDivisions lists readable divisions.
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

// CreateDivision creates a division (admin, idempotent).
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

// GetDivision returns a readable division.
func (h *OrgHandlers) GetDivision(ctx context.Context, req gen.GetDivisionRequestObject) (gen.GetDivisionResponseObject, error) {
	d, err := h.orgSvc().GetDivision(ctx, req.DivisionId)
	if err != nil {
		return nil, err
	}
	return gen.GetDivision200JSONResponse{Body: divisionOut(ctx)(d), Headers: gen.GetDivision200ResponseHeaders{
		ETag: ETag(d.Version), XRequestId: reqctx.RequestID(ctx)}}, nil
}

// UpdateDivision changes name (admin) and/or vision and the mission list.
func (h *OrgHandlers) UpdateDivision(ctx context.Context, req gen.UpdateDivisionRequestObject) (gen.UpdateDivisionResponseObject, error) {
	version, err := ParseIfMatch(req.Params.IfMatch)
	if err != nil {
		return nil, err
	}
	if req.Body == nil {
		return nil, errEmptyBody
	}
	b := req.Body
	if b.Name == nil && !b.Vision.IsSpecified() && !b.Mission.IsSpecified() && b.Missions == nil {
		return nil, errNoFields()
	}
	v := &apperr.ValidationError{}
	var in org.DivisionPatch
	if b.Name != nil {
		n := requiredName(v, "name", *b.Name, maxNameLen)
		in.Name = &n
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

// SetDivisionSupervisors replaces the division's supervisors (admin).
func (h *OrgHandlers) SetDivisionSupervisors(ctx context.Context, req gen.SetDivisionSupervisorsRequestObject) (gen.SetDivisionSupervisorsResponseObject, error) {
	version, err := ParseIfMatch(req.Params.IfMatch)
	if err != nil {
		return nil, err
	}
	if req.Body == nil {
		return nil, errEmptyBody
	}
	if err := uniqueIDs("user_ids", req.Body.UserIds, maxSupervisors); err != nil {
		return nil, err
	}
	d, err := h.orgSvc().SetDivisionSupervisors(ctx, req.DivisionId, version, req.Body.UserIds)
	if err != nil {
		return nil, err
	}
	return gen.SetDivisionSupervisors200JSONResponse{Body: divisionOut(ctx)(d), Headers: gen.SetDivisionSupervisors200ResponseHeaders{
		ETag: ETag(d.Version), XRequestId: reqctx.RequestID(ctx)}}, nil
}

// ArchiveDivision archives a division (admin, idempotent, If-Match).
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

// UnarchiveDivision restores an archived division (admin, idempotent, If-Match).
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

// ---- teams ------------------------------------------------------------

// ListTeams lists readable teams, optionally filtered by division.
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

// CreateTeam creates a team (admin, idempotent).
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

// GetTeam returns a team with members.
func (h *OrgHandlers) GetTeam(ctx context.Context, req gen.GetTeamRequestObject) (gen.GetTeamResponseObject, error) {
	t, err := h.orgSvc().GetTeam(ctx, req.TeamId)
	if err != nil {
		return nil, err
	}
	return gen.GetTeam200JSONResponse{Body: teamDetailOut(t), Headers: gen.GetTeam200ResponseHeaders{
		ETag: ETag(t.Version), XRequestId: reqctx.RequestID(ctx)}}, nil
}

// UpdateTeam renames a team (admin).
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

// SetTeamMembers replaces the team's members (admin).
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
