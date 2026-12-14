package handlers

import (
	"context"
	"strings"
	"unicode/utf8"

	openapi_types "github.com/oapi-codegen/runtime/types"

	"github.com/palemo/palemo/v2/api/internal/api/gen"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/reqctx"
	"github.com/palemo/palemo/v2/api/internal/users"
)

// maxCreateAssignments is the contract maxItems of UserCreate.division_ids/team_ids.
const maxCreateAssignments = 50

func (h *OrgHandlers) usersSvc() *users.Service { return &users.Service{InTx: h.InTx} }

func userOut(u users.User) gen.User {
	return gen.User{
		Id: u.ID, Email: openapi_types.Email(u.Email), Name: u.Name, Role: gen.Role(u.Role),
		Status: gen.UserStatus(u.Status), Locale: gen.Locale(u.Locale), DivisionIds: u.DivisionIDs, EcopaLinked: u.EcopaLinked,
		IsPlatformAdmin: &u.PlatformAdmin,
		Version:         u.Version, CreatedAt: u.CreatedAt, UpdatedAt: u.UpdatedAt,
	}
}

// ListUsers lists users (admin only).
func (h *OrgHandlers) ListUsers(ctx context.Context, req gen.ListUsersRequestObject) (gen.ListUsersResponseObject, error) {
	var f users.ListFilter
	if r := req.Params.Role; r != nil {
		if !r.Valid() {
			return nil, errParam("role", "role must be one of admin, manager, supervisor, staff.")
		}
		s := string(*r)
		f.Role = &s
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

// CreateUser creates a local user (admin, idempotent).
func (h *OrgHandlers) CreateUser(ctx context.Context, req gen.CreateUserRequestObject) (gen.CreateUserResponseObject, error) {
	if req.Body == nil {
		return nil, errEmptyBody
	}
	b := req.Body
	v := &apperr.ValidationError{}
	in := users.CreateInput{
		Email: normalizeEmail(v, "email", string(b.Email)),
		Name:  requiredName(v, "name", b.Name, maxNameLen),
		Role:  string(b.Role),
		// Default locale `en` (contract Locale default).
		Locale: string(gen.En),
	}
	if !b.Role.Valid() {
		v.Add("role", "not_allowed", "Unknown role.")
	}
	if b.Locale != nil {
		if !b.Locale.Valid() {
			v.Add("locale", "not_allowed", "Unknown locale.")
		}
		in.Locale = string(*b.Locale)
	}
	if err := v.OrNil(); err != nil {
		return nil, err
	}
	// Optional create-time assignments (contract UserCreate, max 50 each).
	if b.DivisionIds != nil {
		if err := uniqueIDs("division_ids", *b.DivisionIds, maxCreateAssignments); err != nil {
			return nil, err
		}
		if len(*b.DivisionIds) > 0 && b.Role != gen.Supervisor {
			v.Add("division_ids", "not_allowed", "Only a supervisor can be assigned divisions; add other roles to a team (team_ids).")
			return nil, v
		}
		in.DivisionIDs = *b.DivisionIds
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

// GetUser returns a user (admin, or the user themself).
func (h *OrgHandlers) GetUser(ctx context.Context, req gen.GetUserRequestObject) (gen.GetUserResponseObject, error) {
	u, err := h.usersSvc().Get(ctx, req.UserId)
	if err != nil {
		return nil, err
	}
	return gen.GetUser200JSONResponse{Body: userOut(u), Headers: gen.GetUser200ResponseHeaders{
		ETag: ETag(u.Version), XRequestId: reqctx.RequestID(ctx)}}, nil
}

// UpdateUser changes name, role or status (admin, If-Match).
func (h *OrgHandlers) UpdateUser(ctx context.Context, req gen.UpdateUserRequestObject) (gen.UpdateUserResponseObject, error) {
	version, err := ParseIfMatch(req.Params.IfMatch)
	if err != nil {
		return nil, err
	}
	if req.Body == nil {
		return nil, errEmptyBody
	}
	b := req.Body
	if b.Name == nil && b.Role == nil && b.Status == nil && !b.EcopaSub.IsSpecified() {
		return nil, errNoFields()
	}
	v := &apperr.ValidationError{}
	var in users.Patch
	if b.Name != nil {
		n := requiredName(v, "name", *b.Name, maxNameLen)
		in.Name = &n
	}
	if b.Role != nil {
		if !b.Role.Valid() {
			v.Add("role", "not_allowed", "Unknown role.")
		}
		r := string(*b.Role)
		in.Role = &r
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
			// Opaque Ecopa subject: not trimmed or case-folded.
			sub := b.EcopaSub.MustGet()
			switch {
			case sub == "":
				v.Add("ecopa_sub", "required", "Must not be empty; send null to unlink.")
			case utf8.RuneCountInString(sub) > 255:
				v.Add("ecopa_sub", "too_long", "Too long.")
			case !utf8.ValidString(sub) || hasControl(sub) || strings.ContainsAny(sub, " \r\n\t"):
				v.Add("ecopa_sub", "invalid_format", "Must be a single token without spaces.")
			}
			in.EcopaSub = &sub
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

// ListPeople lists active people for pickers (any authenticated user).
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
	if r := req.Params.Role; r != nil {
		if !r.Valid() {
			return nil, errParam("role", "role must be one of admin, manager, supervisor, staff.")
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
		Items: mapItems(page.Items, personOut), NextCursor: nullableStr(page.NextCursor), PrevCursor: nullableStr(page.PrevCursor),
	}, Headers: gen.ListPeople200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}
