package handlers

import (
	"context"
	"strings"
	"unicode/utf8"
	"uuid"

	"github.com/oapi-codegen/nullable"

	openapi_types "github.com/oapi-codegen/runtime/types"

	"github.com/palemo/palemo/v2/api/internal/api/gen"
	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/org"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/reqctx"
	"github.com/palemo/palemo/v2/api/internal/users"
)

const maxCreateAssignments = 50

func (h *OrgHandlers) usersSvc() *users.Service { return &users.Service{InTx: h.InTx} }

func userOut(u users.User) gen.User {
	return gen.User{
		Id: u.ID, Email: openapi_types.Email(u.Email), Name: u.Name, TenantRole: tenantRoleOut(u.TenantRole),
		Memberships: membershipsOut(u.Memberships),
		Status:      gen.UserStatus(u.Status), Locale: gen.Locale(u.Locale), DivisionIds: u.DivisionIDs, EcopaLinked: u.EcopaLinked,
		IsPlatformAdmin: &u.PlatformAdmin,
		Version:         u.Version, CreatedAt: u.CreatedAt, UpdatedAt: u.UpdatedAt,
	}
}

func (h *OrgHandlers) ListUsers(ctx context.Context, req gen.ListUsersRequestObject) (gen.ListUsersResponseObject, error) {
	var f users.ListFilter
	if r := req.Params.TenantRole; r != nil {
		if !r.Valid() {
			return nil, errParam("tenant_role", "tenant_role must be admin or manager.")
		}
		s := string(*r)
		f.TenantRole = &s
	}
	if st := req.Params.Status; st != nil {
		if !st.Valid() {
			return nil, errParam("status", "status must be active or disabled.")
		}
		s := string(*st)
		f.Status = &s
	}
	f.DivisionID = req.Params.DivisionId
	if b := req.Params.EcopaLinked; b != nil {
		v := *b
		f.EcopaLinked = &v
	}
	var err error
	if f.Q, err = searchPrefix(req.Params.Q); err != nil {
		return nil, err
	}
	lq, err := listQuery(req.Params.Cursor, req.Params.Limit)
	if err != nil {
		return nil, err
	}
	page, err := h.usersSvc().List(ctx, f, lq)
	if err != nil {
		return nil, err
	}
	return gen.ListUsers200JSONResponse{Body: gen.UserList{
		Items: mapItems(page.Items, userOut), NextCursor: nullableStr(page.NextCursor), PrevCursor: nullableStr(page.PrevCursor),
	}, Headers: gen.ListUsers200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *OrgHandlers) CreateUser(ctx context.Context, req gen.CreateUserRequestObject) (gen.CreateUserResponseObject, error) {
	if req.Body == nil {
		return nil, errEmptyBody
	}
	b := req.Body
	v := &apperr.ValidationError{}
	in := users.CreateInput{
		Email:  normalizeEmail(v, "email", string(b.Email)),
		Name:   requiredName(v, "name", b.Name, maxNameLen),
		Locale: string(gen.En),
	}
	in.TenantRole = tenantRoleIn(v, b.TenantRole)
	if b.Locale != nil {
		if !b.Locale.Valid() {
			v.Add("locale", "not_allowed", "Unknown locale.")
		}
		in.Locale = string(*b.Locale)
	}
	if err := v.OrNil(); err != nil {
		return nil, err
	}
	if b.Memberships != nil {
		ms, err := membershipsIn(*b.Memberships)
		if err != nil {
			return nil, err
		}
		in.Memberships = ms
	}
	if b.TeamIds != nil {
		if err := uniqueIDs("team_ids", *b.TeamIds, maxCreateAssignments); err != nil {
			return nil, err
		}
		in.TeamIDs = *b.TeamIds
	}
	u, err := h.usersSvc().Create(ctx, in)
	if err != nil {
		return nil, err
	}
	return gen.CreateUser201JSONResponse{Body: userOut(u), Headers: gen.CreateUser201ResponseHeaders{
		ETag: ETag(u.Version), Location: apiBase + "/users/" + u.ID.String(), XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *OrgHandlers) GetUser(ctx context.Context, req gen.GetUserRequestObject) (gen.GetUserResponseObject, error) {
	u, err := h.usersSvc().Get(ctx, req.UserId)
	if err != nil {
		return nil, err
	}
	return gen.GetUser200JSONResponse{Body: userOut(u), Headers: gen.GetUser200ResponseHeaders{
		ETag: ETag(u.Version), XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *OrgHandlers) UpdateUser(ctx context.Context, req gen.UpdateUserRequestObject) (gen.UpdateUserResponseObject, error) {
	version, err := ParseIfMatch(req.Params.IfMatch)
	if err != nil {
		return nil, err
	}
	if req.Body == nil {
		return nil, errEmptyBody
	}
	b := req.Body
	if b.Name == nil && !b.TenantRole.IsSpecified() && b.Status == nil && !b.EcopaSub.IsSpecified() {
		return nil, errNoFields()
	}
	v := &apperr.ValidationError{}
	var in users.Patch
	if b.Name != nil {
		n := requiredName(v, "name", *b.Name, maxNameLen)
		in.Name = &n
	}
	if b.TenantRole.IsSpecified() {
		in.SetRole = true
		in.TenantRole = tenantRoleIn(v, b.TenantRole)
	}
	if b.Status != nil {
		if !b.Status.Valid() {
			v.Add("status", "not_allowed", "Unknown status.")
		}
		s := string(*b.Status)
		in.Status = &s
	}
	if b.EcopaSub.IsSpecified() {
		in.EcopaSubSet = true
		if !b.EcopaSub.IsNull() {
			opaqueSub := b.EcopaSub.MustGet()
			switch {
			case opaqueSub == "":
				v.Add("ecopa_sub", "required", "Must not be empty; send null to unlink.")
			case utf8.RuneCountInString(opaqueSub) > 255:
				v.Add("ecopa_sub", "too_long", "Too long.")
			case !utf8.ValidString(opaqueSub) || hasControl(opaqueSub) || strings.ContainsAny(opaqueSub, " \r\n\t"):
				v.Add("ecopa_sub", "invalid_format", "Must be a single token without spaces.")
			}
			in.EcopaSub = &opaqueSub
		}
	}
	if err := v.OrNil(); err != nil {
		return nil, err
	}
	u, err := h.usersSvc().Update(ctx, req.UserId, version, in)
	if err != nil {
		return nil, err
	}
	return gen.UpdateUser200JSONResponse{Body: userOut(u), Headers: gen.UpdateUser200ResponseHeaders{
		ETag: ETag(u.Version), XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *OrgHandlers) ListPeople(ctx context.Context, req gen.ListPeopleRequestObject) (gen.ListPeopleResponseObject, error) {
	qp, err := searchPrefix(req.Params.Q)
	if err != nil {
		return nil, err
	}
	lq, err := listQuery(req.Params.Cursor, req.Params.Limit)
	if err != nil {
		return nil, err
	}
	var role *string
	if r := req.Params.TenantRole; r != nil {
		if !r.Valid() {
			return nil, errParam("tenant_role", "tenant_role must be admin or manager.")
		}
		s := string(*r)
		role = &s
	}
	reviewer := false
	if pp := req.Params.Purpose; pp != nil {
		if !pp.Valid() {
			return nil, errParam("purpose", "purpose must be reviewer.")
		}
		if req.Params.DivisionId == nil {
			return nil, errParam("division_id", "division_id is required when purpose is reviewer.")
		}
		reviewer = true
	}
	page, err := h.usersSvc().People(ctx, req.Params.DivisionId, role, qp, reviewer, lq)
	if err != nil {
		return nil, err
	}
	return gen.ListPeople200JSONResponse{Body: gen.PeopleList{
		Items: mapItems(page.Items, personListOut), NextCursor: nullableStr(page.NextCursor), PrevCursor: nullableStr(page.PrevCursor),
	}, Headers: gen.ListPeople200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func tenantRoleIn(v *apperr.ValidationError, r nullable.Nullable[gen.TenantRole]) *string {
	if !r.IsSpecified() || r.IsNull() {
		return nil
	}
	tr := r.MustGet()
	if !tr.Valid() {
		v.Add("tenant_role", "not_allowed", "Unknown tenant role.")
	}
	s := string(tr)
	return &s
}

func tenantRoleOut(r *string) nullable.Nullable[gen.TenantRole] {
	if r == nil || *r == "" {
		return nullable.NewNullNullable[gen.TenantRole]()
	}
	return nullable.NewNullableWithValue(gen.TenantRole(*r))
}

func membershipsOut(ms []authz.Membership) []gen.DivisionMembership {
	out := make([]gen.DivisionMembership, 0, len(ms))
	for _, m := range ms {
		out = append(out, gen.DivisionMembership{DivisionId: m.DivisionID, Role: gen.DivisionRole(m.Role)})
	}
	return out
}

func membershipsIn(in []gen.DivisionMembership) ([]authz.Membership, error) {
	v := &apperr.ValidationError{}
	if len(in) > maxCreateAssignments {
		v.Add("memberships", "too_long", "Too many items.")
		return nil, v
	}
	seen := make(map[uuid.UUID]struct{}, len(in))
	out := make([]authz.Membership, 0, len(in))
	for i, m := range in {
		if _, dup := seen[m.DivisionId]; dup || m.DivisionId == uuid.Nil() {
			v.Add(apperr.Index("memberships", i)+".division_id", "not_allowed", "Duplicate or empty id.")
		}
		seen[m.DivisionId] = struct{}{}
		if !m.Role.Valid() {
			v.Add(apperr.Index("memberships", i)+".role", "not_allowed", "Unknown division role.")
		}
		out = append(out, authz.Membership{DivisionID: m.DivisionId, Role: authz.DivisionRole(m.Role)})
	}
	return out, v.OrNil()
}

func personListOut(p org.Person) gen.UserSummary {
	s := personOut(p)
	if p.TenantRole == "" {
		s.TenantRole = nullable.NewNullNullable[gen.TenantRole]()
	}
	return s
}
