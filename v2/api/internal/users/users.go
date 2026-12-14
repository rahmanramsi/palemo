// Package users is the service layer for user administration (J-A2) and
// the people picker. Same layering as internal/org: handlers validate,
// the service authorizes, runs in the tenant transaction, applies rules and
// audits in the same transaction.
package users

import (
	"context"
	"errors"
	"slices"
	"strconv"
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

// Problem codes documented in openapi.yaml (Conflict, UserUpdate).
const (
	CodeEmailTaken       = "email_taken"
	CodeCannotModifySelf = "cannot_modify_self"
	CodeEcopaSubTaken    = "ecopa_sub_taken"
	CodeLastAdmin        = "last_admin"
)

// Status values (contract UserStatus).
const (
	StatusActive   = "active"
	StatusDisabled = "disabled"
)

// Service implements user administration and people.
type Service struct {
	InTx org.TxRunner
}

// User is the full admin view of a user.
type User struct {
	ID     uuid.UUID
	Email  string
	Name   string
	Role   string
	Status string
	Locale string
	// DivisionIDs: team-member or supervised divisions (never nil).
	DivisionIDs []uuid.UUID
	// EcopaLinked: users.ecopa_sub IS NOT NULL. The subject itself is
	// never returned to clients (coordinator decision, wave 5).
	EcopaLinked bool
	// PlatformAdmin: users.platform_admin (granted by Ecopa; read-only here).
	PlatformAdmin bool
	Version       int32
	CreatedAt     time.Time
	UpdatedAt     time.Time
}

// userRow is the common shape of every users query row.
type userRow = q.GetUserRow

func userFrom(r userRow) User {
	st := StatusActive
	if r.DeactivatedAt.Valid {
		st = StatusDisabled
	}
	return User{
		ID: r.ID, Email: r.Email, Name: r.DisplayName, Role: r.Role, Status: st, Locale: r.Locale,
		DivisionIDs: []uuid.UUID{},
		EcopaLinked: r.EcopaSub.Valid, PlatformAdmin: r.PlatformAdmin,
		Version: r.Version, CreatedAt: org.UTC(r.CreatedAt), UpdatedAt: org.UTC(r.UpdatedAt),
	}
}

// withDivisions fills User.DivisionIDs for a page of users in one query
// (admin view: every division, no visibility filter). Archived divisions
// (000034) are left out except keep (the explicit ?division_id=; nil uuid =
// none).
func withDivisions(ctx context.Context, qq *q.Queries, tenantID uuid.UUID, us []User, keep uuid.UUID) error {
	if len(us) == 0 {
		return nil
	}
	ids := make([]uuid.UUID, 0, len(us))
	for _, u := range us {
		ids = append(ids, u.ID)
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

// ListFilter is a validated listUsers filter (nil = no filter; Q lower-cased).
type ListFilter struct {
	Role       *string
	Status     *string
	Q          *string
	DivisionID *uuid.UUID
	// EcopaLinked filters on ecopa_sub IS [NOT] NULL (nil = no filter).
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

// List lists users of the tenant (admin only), ordered by name, then id.
func (s *Service) List(ctx context.Context, f ListFilter, lq org.ListQuery) (org.Page[User], error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return org.Page[User]{}, err
	}
	if err := authz.Require(ctx, authz.ActionUserList, authz.Resource{}); err != nil {
		return org.Page[User]{}, err
	}
	filters := pagination.Filters{
		"role": strVal(f.Role), "status": strVal(f.Status), "q": strVal(f.Q), "division_id": uuidStr(f.DivisionID),
	}
	var linked pgtype.Bool
	if f.EcopaLinked != nil {
		// Only present when set, so cursors issued before this filter
		// existed keep their hash.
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
				rs, err := qq.ListUsersBefore(ctx, q.ListUsersBeforeParams{TenantID: p.TenantID, Role: text(f.Role),
					Active: active, EcopaLinked: linked, Q: text(f.Q), DivisionID: div, BeforeName: name, BeforeID: id, RowLimit: limit})
				return conv(rs, func(r q.ListUsersBeforeRow) userRow { return userRow(r) }), err
			}
			rs, err := qq.ListUsers(ctx, q.ListUsersParams{TenantID: p.TenantID, Role: text(f.Role),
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

// Get returns a user (admin, or the user themself; other tenant → 404).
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
		us := []User{userFrom(r)}
		if err := withDivisions(ctx, q.New(tx), p.TenantID, us, uuid.Nil()); err != nil {
			return err
		}
		u = us[0]
		return nil
	})
	return u, err
}

// CreateInput is a validated createUser body (email normalized).
type CreateInput struct {
	Email  string
	Name   string
	Role   string
	Locale string
	// DivisionIDs: supervised divisions (role supervisor only; validated by
	// the handler). TeamIDs: team memberships. Both deduplicated, may be nil.
	DivisionIDs []uuid.UUID
	TeamIDs     []uuid.UUID
}

var errEmailTaken = apperr.New(apperr.ErrConflict, CodeEmailTaken, "A user with this email already exists.")

var errEcopaSubTaken = apperr.New(apperr.ErrConflict, CodeEcopaSubTaken,
	"This Ecopa account is already linked to another user of the organization.")

func samePtr(a, b pgtype.Text) bool { return a.Valid == b.Valid && a.String == b.String }

// Create adds a local user (admin; audited without email/name).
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
		// Archive guard: no new supervisor or team member in an archived
		// division (409 division_archived; locks the divisions FOR KEY SHARE).
		if err := org.RequireActiveDivisions(ctx, tx, p.TenantID, in.DivisionIDs, in.TeamIDs); err != nil {
			return err
		}
		r, err := q.New(tx).CreateUser(ctx, q.CreateUserParams{
			TenantID: p.TenantID, Email: in.Email, DisplayName: in.Name, Role: in.Role, Locale: in.Locale,
		})
		if org.IsUniqueViolation(err, "users_local_email_uq") {
			return errEmailTaken
		}
		if err != nil {
			return err
		}
		u = userFrom(userRow(r))
		after := audit.Fields{"role": r.Role, "status": u.Status, "locale": r.Locale}
		qq := q.New(tx)
		if len(in.DivisionIDs) > 0 {
			if in.Role != string(authz.RoleSupervisor) {
				return fieldErr("division_ids", "not_allowed", "Only a supervisor can be assigned divisions; add other roles to a team (team_ids).")
			}
			got, err := qq.InsertUserSupervisedDivisions(ctx, q.InsertUserSupervisedDivisionsParams{
				UserID: r.ID, CreatedBy: p.UserID, TenantID: p.TenantID, DivisionIds: in.DivisionIDs})
			if err != nil {
				return err
			}
			if len(got) != len(in.DivisionIDs) {
				return fieldErr("division_ids", "not_found", "A division does not exist.")
			}
			if err := qq.BumpDivisionVersions(ctx, q.BumpDivisionVersionsParams{TenantID: p.TenantID, Ids: got}); err != nil {
				return err
			}
			after["supervised_division_ids"] = sortedIDs(got)
		}
		if len(in.TeamIDs) > 0 {
			got, err := qq.InsertUserTeamMemberships(ctx, q.InsertUserTeamMembershipsParams{
				UserID: r.ID, TenantID: p.TenantID, TeamIds: in.TeamIDs})
			if err != nil {
				return err
			}
			if len(got) != len(in.TeamIDs) {
				return fieldErr("team_ids", "not_found", "A team does not exist.")
			}
			if err := qq.BumpTeamVersions(ctx, q.BumpTeamVersionsParams{TenantID: p.TenantID, Ids: got}); err != nil {
				return err
			}
			after["team_ids"] = sortedIDs(got)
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

// Patch is a validated updateUser body (nil = unchanged).
type Patch struct {
	Name   *string
	Role   *string
	Status *string
	// EcopaSubSet: ecopa_sub was sent; EcopaSub nil = unlink (ECOPA.md §5
	// case 1: explicit admin link, never matched by email).
	EcopaSubSet bool
	EcopaSub    *string
}

// Update changes name/role/status with If-Match (admin; audited). A role
// change or deactivation revokes every session of the user in the same
// transaction (PLAN §2c); leaving the supervisor role or deactivation removes
// the user's division supervisor assignments, and deactivation removes the
// user's team memberships (affected division/team versions are bumped). Admins cannot demote or disable
// themselves (422 cannot_modify_self). Any demotion or deactivation of an
// active admin is refused when no other active admin would remain (422
// last_admin), checked under a lock on the tenant's active admin rows so two
// admins demoting each other concurrently cannot both succeed. Deactivation
// also stops the user's running timer (time_entry.system_stop).
func (s *Service) Update(ctx context.Context, id uuid.UUID, version int32, in Patch) (User, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return User{}, err
	}
	if err := authz.Require(ctx, authz.ActionUserUpdate, authz.Resource{UserID: id}); err != nil {
		return User{}, err
	}
	if id == p.UserID && ((in.Role != nil && *in.Role != string(p.Role)) || (in.Status != nil && *in.Status != StatusActive)) {
		return User{}, apperr.New(apperr.ErrValidation, CodeCannotModifySelf,
			"You cannot change your own role or deactivate yourself.")
	}
	var u User
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		// Lock before reading the target so the admin check below sees the
		// state committed by any concurrent demotion.
		var admins []uuid.UUID
		if mayDemote(in) {
			if admins, err = qq.LockActiveAdmins(ctx, p.TenantID); err != nil {
				return err
			}
			// The principal was read before this lock: an admin demoted or
			// deactivated a moment ago must not still demote others.
			if len(admins) < maxLockedAdmins && !slices.Contains(admins, p.UserID) {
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
		if err := org.CheckVersion(version, cur.Version); err != nil {
			return err
		}
		if mayDemote(in) && !keepsAdmin(admins, cur, id) {
			return errLastAdmin
		}
		var active pgtype.Bool
		if in.Status != nil {
			active = pgtype.Bool{Bool: *in.Status == StatusActive, Valid: true}
		}
		r, err := qq.UpdateUser(ctx, q.UpdateUserParams{
			DisplayName: text(in.Name), Role: text(in.Role), Active: active,
			TenantID: p.TenantID, ID: id, Version: version,
		})
		if errors.Is(err, pgx.ErrNoRows) {
			return org.ErrVersionMismatch
		}
		if err != nil {
			return err
		}
		if in.EcopaSubSet {
			// Separate statement: only an explicit (un)link touches the
			// unique key column and takes the key-strength row lock.
			lr, err := qq.UpdateUserEcopaLink(ctx, q.UpdateUserEcopaLinkParams{
				EcopaSub: text(in.EcopaSub), TenantID: p.TenantID, ID: id})
			if org.IsUniqueViolation(err, "users_tenant_id_ecopa_sub_key") {
				return errEcopaSubTaken
			}
			if org.IsUniqueViolation(err, "users_local_email_uq") {
				// Unlinking makes the account local again: its email must be
				// unique among local accounts.
				return errEmailTaken
			}
			if err != nil {
				return err
			}
			r = q.UpdateUserRow(lr)
		}
		before, after := userFrom(cur), userFrom(userRow(r))
		bf := audit.Fields{"role": before.Role, "status": before.Status, "version": before.Version}
		af := audit.Fields{"role": after.Role, "status": after.Status, "version": after.Version}
		roleChanged := before.Role != after.Role
		ecopaChanged := !samePtr(cur.EcopaSub, r.EcopaSub)
		if ecopaChanged {
			// ecopa_sub itself is personal data (dropped by audit.Diff):
			// record only whether the account is linked.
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
		if (roleChanged || deactivated) && before.Role == string(authz.RoleSupervisor) {
			divs, err := qq.DeleteUserSupervisorAssignments(ctx, q.DeleteUserSupervisorAssignmentsParams{TenantID: p.TenantID, UserID: id})
			if err != nil {
				return err
			}
			if len(divs) > 0 {
				// Division.supervisors changed: bump the divisions' strong ETag.
				if err := qq.BumpDivisionVersions(ctx, q.BumpDivisionVersionsParams{TenantID: p.TenantID, Ids: divs}); err != nil {
					return err
				}
				bf["supervised_division_ids"] = sortedIDs(divs)
				af["supervised_division_ids"] = []string{}
			}
		}
		if deactivated {
			// A disabled user can no longer stop their timer and the lazy
			// auto-close only runs for its owner: stop it now.
			n, err := timetracking.StopUserTimer(ctx, tx, p.TenantID, id, timetracking.ReasonUserDeactivated)
			if err != nil {
				return err
			}
			if n > 0 {
				af["time_entries_stopped"] = n
			}
			// A disabled user leaves every team, so member lists never show
			// them and re-sending a listed member set stays valid.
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

// mayDemote: the patch could remove a user's admin role or deactivate them.
func mayDemote(in Patch) bool {
	return (in.Role != nil && *in.Role != string(authz.RoleAdmin)) || (in.Status != nil && *in.Status != StatusActive)
}

// maxLockedAdmins is the LIMIT of LockActiveAdmins.
const maxLockedAdmins = 1000

// keepsAdmin reports whether demoting/deactivating user id (current row cur)
// leaves the tenant an active admin. admins are the tenant's active admin
// ids, locked FOR NO KEY UPDATE by the caller (LockActiveAdmins) before cur
// was read.
func keepsAdmin(admins []uuid.UUID, cur userRow, id uuid.UUID) bool {
	if cur.Role != string(authz.RoleAdmin) || cur.DeactivatedAt.Valid {
		return true // target is not an active admin: nothing to keep
	}
	return slices.ContainsFunc(admins, func(a uuid.UUID) bool { return a != id })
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

// fieldErr is a single-field 422 validation error.
func fieldErr(field, code, msg string) error {
	v := &apperr.ValidationError{}
	v.Add(field, code, msg)
	return v
}
