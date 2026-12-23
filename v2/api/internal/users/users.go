package users

import (
	"context"
	"errors"
	"slices"
	"strconv"
	"strings"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/palemo/palemo/v2/api/internal/audit"
	"github.com/palemo/palemo/v2/api/internal/auth"
	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/org"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/platform/pagination"
	"github.com/palemo/palemo/v2/api/internal/timetracking"
)

const (
	CodeEmailTaken       = "email_taken"
	CodeCannotModifySelf = "cannot_modify_self"
	CodeEcopaSubTaken    = "ecopa_sub_taken"
	CodeLastAdmin        = "last_admin"
)

const (
	StatusActive   = "active"
	StatusDisabled = "disabled"
)

type Service struct {
	InTx org.TxRunner
}

type User struct {
	ID            uuid.UUID
	Email         string
	Name          string
	TenantRole    *string
	Status        string
	Locale        string
	Memberships   []authz.Membership
	DivisionIDs   []uuid.UUID
	EcopaLinked   bool
	PlatformAdmin bool
	Version       int32
	CreatedAt     time.Time
	UpdatedAt     time.Time
}

type userRow = q.ListUsersRow

func fromGet(r q.GetUserRow) userRow {
	return userRow{ID: r.ID, Email: r.Email, DisplayName: r.DisplayName, TenantRole: r.TenantRole, Locale: r.Locale,
		Theme: r.Theme, DeactivatedAt: r.DeactivatedAt, CreatedAt: r.CreatedAt, UpdatedAt: r.UpdatedAt, Version: r.Version,
		EcopaSub: r.EcopaSub, PlatformAdmin: r.PlatformAdmin}
}

func textPtr(t pgtype.Text) *string {
	if !t.Valid {
		return nil
	}
	v := t.String
	return &v
}

func userFrom(r userRow) User {
	st := StatusActive
	if r.DeactivatedAt.Valid {
		st = StatusDisabled
	}
	return User{
		ID: r.ID, Email: r.Email, Name: r.DisplayName, TenantRole: textPtr(r.TenantRole), Status: st, Locale: r.Locale,
		Memberships: []authz.Membership{}, DivisionIDs: []uuid.UUID{},
		EcopaLinked: r.EcopaSub.Valid, PlatformAdmin: r.PlatformAdmin,
		Version: r.Version, CreatedAt: org.UTC(r.CreatedAt), UpdatedAt: org.UTC(r.UpdatedAt),
	}
}

func withDivisions(ctx context.Context, qq *q.Queries, tenantID uuid.UUID, us []User, keep uuid.UUID) error {
	if len(us) == 0 {
		return nil
	}
	ids := make([]uuid.UUID, 0, len(us))
	for _, u := range us {
		ids = append(ids, u.ID)
	}
	ms, err := qq.ListMembershipsForUsers(ctx, q.ListMembershipsForUsersParams{TenantID: tenantID, UserIds: ids})
	if err != nil {
		return err
	}
	memberships := make(map[uuid.UUID][]authz.Membership, len(us))
	for _, m := range ms {
		if len(memberships[m.UserID]) < maxMemberships {
			memberships[m.UserID] = append(memberships[m.UserID], authz.Membership{DivisionID: m.DivisionID, Role: authz.DivisionRole(m.Role)})
		}
	}
	for i := range us {
		if m := memberships[us[i].ID]; m != nil {
			us[i].Memberships = m
		}
	}
	rows, err := qq.ListPeopleDivisionIDs(ctx, q.ListPeopleDivisionIDsParams{TenantID: tenantID, UserIds: ids, KeepDivisionID: keep})
	if err != nil {
		return err
	}
	byUser := make(map[uuid.UUID][]uuid.UUID, len(us))
	for _, r := range rows {
		if len(byUser[r.UserID]) < maxDivisionIDs {
			byUser[r.UserID] = append(byUser[r.UserID], r.DivisionID)
		}
	}
	for i := range us {
		if d := byUser[us[i].ID]; d != nil {
			us[i].DivisionIDs = d
		}
	}
	return nil
}

type ListFilter struct {
	TenantRole  *string
	Status      *string
	Q           *string
	DivisionID  *uuid.UUID
	EcopaLinked *bool
}

func strVal(s *string) string {
	if s == nil {
		return ""
	}
	return *s
}

func text(s *string) pgtype.Text {
	if s == nil {
		return pgtype.Text{}
	}
	return pgtype.Text{String: *s, Valid: true}
}

func (s *Service) List(ctx context.Context, f ListFilter, lq org.ListQuery) (org.Page[User], error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return org.Page[User]{}, err
	}
	if err := authz.Require(ctx, authz.ActionUserList, authz.Resource{}); err != nil {
		return org.Page[User]{}, err
	}
	filters := pagination.Filters{
		"tenant_role": strVal(f.TenantRole), "status": strVal(f.Status), "q": strVal(f.Q), "division_id": uuidStr(f.DivisionID),
	}
	var linked pgtype.Bool
	if f.EcopaLinked != nil {
		filters["ecopa_linked"] = strconv.FormatBool(*f.EcopaLinked)
		linked = pgtype.Bool{Bool: *f.EcopaLinked, Valid: true}
	}
	fh := pagination.FilterHash("users:name_asc", filters)
	div := f.DivisionID
	var active pgtype.Bool
	if f.Status != nil {
		active = pgtype.Bool{Bool: *f.Status == StatusActive, Valid: true}
	}
	var out org.Page[User]
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		resolve := func(id uuid.UUID) (string, error) {
			r, err := qq.GetUser(ctx, q.GetUserParams{TenantID: p.TenantID, ID: id})
			if errors.Is(err, pgx.ErrNoRows) {
				return "", pagination.ErrInvalidCursor
			}
			return r.DisplayName, err
		}
		fetch := func(name string, id uuid.UUID, limit int32, backward bool) ([]userRow, error) {
			if backward {
				rs, err := qq.ListUsersBefore(ctx, q.ListUsersBeforeParams{TenantID: p.TenantID, TenantRole: text(f.TenantRole),
					Active: active, EcopaLinked: linked, Q: text(f.Q), DivisionID: div, BeforeName: name, BeforeID: id, RowLimit: limit})
				return conv(rs, func(r q.ListUsersBeforeRow) userRow { return userRow(r) }), err
			}
			rs, err := qq.ListUsers(ctx, q.ListUsersParams{TenantID: p.TenantID, TenantRole: text(f.TenantRole),
				Active: active, EcopaLinked: linked, Q: text(f.Q), DivisionID: div, AfterName: name, AfterID: id, RowLimit: limit})
			return conv(rs, func(r q.ListUsersRow) userRow { return userRow(r) }), err
		}
		page, err := org.PageByName(lq, fh, func(r userRow) (string, uuid.UUID) { return r.DisplayName, r.ID }, resolve, fetch)
		if err != nil {
			return err
		}
		out = org.MapPage(page, userFrom)
		return withDivisions(ctx, qq, p.TenantID, out.Items, idOrNil(f.DivisionID))
	})
	return out, err
}

func (s *Service) Get(ctx context.Context, id uuid.UUID) (User, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return User{}, err
	}
	if err := authz.Require(ctx, authz.ActionUserRead, authz.Resource{UserID: id}); err != nil {
		return User{}, err
	}
	var u User
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		r, err := q.New(tx).GetUser(ctx, q.GetUserParams{TenantID: p.TenantID, ID: id})
		if errors.Is(err, pgx.ErrNoRows) {
			return apperr.ErrNotFound
		}
		if err != nil {
			return err
		}
		us := []User{userFrom(fromGet(r))}
		if err := withDivisions(ctx, q.New(tx), p.TenantID, us, uuid.Nil()); err != nil {
			return err
		}
		u = us[0]
		return nil
	})
	return u, err
}

type CreateInput struct {
	Email       string
	Name        string
	TenantRole  *string
	Locale      string
	Memberships []authz.Membership
	TeamIDs     []uuid.UUID
}

var errEmailTaken = apperr.New(apperr.ErrConflict, CodeEmailTaken, "A user with this email already exists.")

var errEcopaSubTaken = apperr.New(apperr.ErrConflict, CodeEcopaSubTaken,
	"This Ecopa account is already linked to another user of the organization.")

func samePtr(a, b pgtype.Text) bool { return a.Valid == b.Valid && a.String == b.String }

func (s *Service) Create(ctx context.Context, in CreateInput) (User, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return User{}, err
	}
	if err := authz.Require(ctx, authz.ActionUserCreate, authz.Resource{}); err != nil {
		return User{}, err
	}
	var u User
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		divisionIDs := make([]uuid.UUID, 0, len(in.Memberships))
		roles := make([]string, 0, len(in.Memberships))
		for _, m := range in.Memberships {
			divisionIDs = append(divisionIDs, m.DivisionID)
			roles = append(roles, string(m.Role))
		}
		if err := org.RequireActiveDivisions(ctx, tx, p.TenantID, divisionIDs, in.TeamIDs); err != nil {
			return err
		}
		qq := q.New(tx)
		r, err := qq.CreateUser(ctx, q.CreateUserParams{
			TenantID: p.TenantID, Email: in.Email, DisplayName: in.Name, TenantRole: text(in.TenantRole), Locale: in.Locale,
		})
		if org.IsUniqueViolation(err, "users_local_email_uq") {
			return errEmailTaken
		}
		if err != nil {
			return err
		}
		u = userFrom(fromGet(q.GetUserRow(r)))
		after := audit.Fields{"tenant_role": r.TenantRole.String, "status": u.Status, "locale": r.Locale}
		if !r.TenantRole.Valid {
			after["tenant_role"] = nil
		}
		var events []audit.Event
		if len(in.Memberships) > 0 {
			got, err := qq.InsertUserMemberships(ctx, q.InsertUserMembershipsParams{
				UserID: r.ID, CreatedBy: p.UserID, DivisionIds: divisionIDs, Roles: roles, TenantID: p.TenantID})
			if err != nil {
				return err
			}
			if len(got) != len(in.Memberships) {
				return fieldErr("memberships", "not_found", "A division does not exist.")
			}
			for _, m := range got {
				events = append(events, audit.Event{Action: "division.member_add", EntityType: audit.EntityDivision, EntityID: m.DivisionID,
					After: audit.Fields{"user_id": r.ID.String(), "role": m.Role}})
			}
			after["memberships"] = membershipsAudit(got)
		}
		if len(in.TeamIDs) > 0 {
			got, err := qq.InsertUserTeamMemberships(ctx, q.InsertUserTeamMembershipsParams{
				UserID: r.ID, TenantID: p.TenantID, TeamIds: in.TeamIDs})
			if err != nil {
				return err
			}
			if len(got) != len(in.TeamIDs) {
				return fieldErr("team_ids", "not_allowed", "Every team must exist and belong to a division in memberships.")
			}
			if err := qq.BumpTeamVersions(ctx, q.BumpTeamVersionsParams{TenantID: p.TenantID, Ids: got}); err != nil {
				return err
			}
			after["team_ids"] = sortedIDs(got)
		}
		if err := audit.RecordMany(ctx, tx, events); err != nil {
			return err
		}
		us := []User{u}
		if err := withDivisions(ctx, qq, p.TenantID, us, uuid.Nil()); err != nil {
			return err
		}
		u = us[0]
		return audit.Record(ctx, tx, audit.Event{
			Action: "user.create", EntityType: audit.EntityUser, EntityID: r.ID, After: after,
		})
	})
	return u, err
}

type Patch struct {
	Name        *string
	SetRole     bool
	TenantRole  *string
	Status      *string
	EcopaSubSet bool
	EcopaSub    *string
}

func (s *Service) Update(ctx context.Context, id uuid.UUID, version int32, in Patch) (User, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return User{}, err
	}
	if err := authz.Require(ctx, authz.ActionUserUpdate, authz.Resource{UserID: id}); err != nil {
		return User{}, err
	}
	if id == p.UserID && ((in.SetRole && strVal(in.TenantRole) != string(p.TenantRole)) || (in.Status != nil && *in.Status != StatusActive)) {
		return User{}, apperr.New(apperr.ErrValidation, CodeCannotModifySelf,
			"You cannot change your own role or deactivate yourself.")
	}
	var u User
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		var adminsLockedBeforeTargetRead []uuid.UUID
		if mayDemote(in) {
			if adminsLockedBeforeTargetRead, err = qq.LockActiveAdmins(ctx, p.TenantID); err != nil {
				return err
			}
			if actorLostAdminBeforeLock(adminsLockedBeforeTargetRead, p.UserID) {
				return apperr.ErrForbidden
			}
		}
		cur, err := qq.GetUser(ctx, q.GetUserParams{TenantID: p.TenantID, ID: id})
		if errors.Is(err, pgx.ErrNoRows) {
			return apperr.ErrNotFound
		}
		if err != nil {
			return err
		}
		curRow := fromGet(cur)
		if err := org.CheckVersion(version, cur.Version); err != nil {
			return err
		}
		if mayDemote(in) && !keepsAdmin(adminsLockedBeforeTargetRead, curRow, id) {
			return errLastAdmin
		}
		var active pgtype.Bool
		if in.Status != nil {
			active = pgtype.Bool{Bool: *in.Status == StatusActive, Valid: true}
		}
		r, err := qq.UpdateUser(ctx, q.UpdateUserParams{
			DisplayName: text(in.Name), SetTenantRole: in.SetRole, TenantRole: text(in.TenantRole), Active: active,
			TenantID: p.TenantID, ID: id, Version: version,
		})
		if errors.Is(err, pgx.ErrNoRows) {
			return org.ErrVersionMismatch
		}
		if err != nil {
			return err
		}
		if in.EcopaSubSet {
			lr, err := qq.UpdateUserEcopaLink(ctx, q.UpdateUserEcopaLinkParams{
				EcopaSub: text(in.EcopaSub), TenantID: p.TenantID, ID: id})
			if org.IsUniqueViolation(err, "users_tenant_id_ecopa_sub_key") {
				return errEcopaSubTaken
			}
			if org.IsUniqueViolation(err, "users_local_email_uq") {
				return errEmailTaken
			}
			if err != nil {
				return err
			}
			r = q.UpdateUserRow(lr)
		}
		before, after := userFrom(curRow), userFrom(fromGet(q.GetUserRow(r)))
		bf := audit.Fields{"tenant_role": before.TenantRole, "status": before.Status, "version": before.Version}
		af := audit.Fields{"tenant_role": after.TenantRole, "status": after.Status, "version": after.Version}
		roleChanged := strVal(before.TenantRole) != strVal(after.TenantRole)
		ecopaChanged := !samePtr(cur.EcopaSub, r.EcopaSub)
		if ecopaChanged {
			bf["ecopa_linked"] = cur.EcopaSub.Valid
			af["ecopa_linked"] = r.EcopaSub.Valid
			af["ecopa_sub_changed"] = true
		}
		if roleChanged || ecopaChanged || after.Status == StatusDisabled && before.Status != StatusDisabled {
			n, err := auth.RevokeUserSessions(ctx, tx, p.TenantID, id)
			if err != nil {
				return err
			}
			af["sessions_revoked"] = n
		}
		deactivated := after.Status == StatusDisabled && before.Status != StatusDisabled
		if deactivated {
			n, err := timetracking.StopUserTimer(ctx, tx, p.TenantID, id, timetracking.ReasonUserDeactivated)
			if err != nil {
				return err
			}
			if n > 0 {
				af["time_entries_stopped"] = n
			}
			teams, err := qq.DeleteUserTeamMemberships(ctx, q.DeleteUserTeamMembershipsParams{TenantID: p.TenantID, UserID: id})
			if err != nil {
				return err
			}
			if len(teams) > 0 {
				if err := qq.BumpTeamVersions(ctx, q.BumpTeamVersionsParams{TenantID: p.TenantID, Ids: teams}); err != nil {
					return err
				}
				bf["team_ids"] = sortedIDs(teams)
				af["team_ids"] = []string{}
			}
		}
		us := []User{after}
		if err := withDivisions(ctx, qq, p.TenantID, us, uuid.Nil()); err != nil {
			return err
		}
		u = us[0]
		return audit.Record(ctx, tx, audit.Event{
			Action: "user.update", EntityType: audit.EntityUser, EntityID: id, Before: bf, After: af,
		})
	})
	return u, err
}

var errLastAdmin = apperr.New(apperr.ErrValidation, CodeLastAdmin,
	"The organization must keep at least one active admin.")

func mayDemote(in Patch) bool {
	return (in.SetRole && strVal(in.TenantRole) != string(authz.TenantRoleAdmin)) || (in.Status != nil && *in.Status != StatusActive)
}

const maxLockedAdmins = 1000

func actorLostAdminBeforeLock(lockedActiveAdmins []uuid.UUID, actorID uuid.UUID) bool {
	return len(lockedActiveAdmins) < maxLockedAdmins && !slices.Contains(lockedActiveAdmins, actorID)
}

func keepsAdmin(admins []uuid.UUID, cur userRow, id uuid.UUID) bool {
	if cur.TenantRole.String != string(authz.TenantRoleAdmin) || cur.DeactivatedAt.Valid {
		return true
	}
	return slices.ContainsFunc(admins, func(a uuid.UUID) bool { return a != id })
}

func membershipsAudit(ms []q.InsertUserMembershipsRow) []map[string]string {
	out := make([]map[string]string, 0, len(ms))
	for _, m := range ms {
		out = append(out, map[string]string{"division_id": m.DivisionID.String(), "role": m.Role})
	}
	slices.SortFunc(out, func(a, b map[string]string) int { return strings.Compare(a["division_id"], b["division_id"]) })
	return out
}

func sortedIDs(ids []uuid.UUID) []string {
	out := make([]string, 0, len(ids))
	for _, id := range ids {
		out = append(out, id.String())
	}
	slices.Sort(out)
	return out
}

func conv[A, B any](in []A, f func(A) B) []B {
	out := make([]B, 0, len(in))
	for _, a := range in {
		out = append(out, f(a))
	}
	return out
}

func uuidStr(id *uuid.UUID) string {
	if id == nil {
		return ""
	}
	return id.String()
}

func fieldErr(field, code, msg string) error {
	v := &apperr.ValidationError{}
	v.Add(field, code, msg)
	return v
}
