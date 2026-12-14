package org

import (
	"context"
	"errors"
	"math"
	"slices"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/palemo/palemo/v2/api/internal/audit"
	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/platform/pagination"
)

var errTeamNameTaken = apperr.New(apperr.ErrConflict, httpx.CodeConflict,
	"A team with this name already exists in the division.")

// teamRow is the common shape of the team list/get rows.
type teamRow = q.GetTeamRow

func teamFrom(r teamRow, members []Person) Team {
	return Team{
		ID: r.ID, DivisionID: r.DivisionID, Name: r.Name, MemberCount: r.MemberCount,
		Members: members, Version: r.Version, CreatedAt: UTC(r.CreatedAt), UpdatedAt: UTC(r.UpdatedAt),
	}
}

func teamMembers(ctx context.Context, qq *q.Queries, tenantID, teamID uuid.UUID) ([]Person, error) {
	rows, err := qq.ListTeamMembers(ctx, q.ListTeamMembersParams{TenantID: tenantID, TeamID: teamID})
	if err != nil {
		return nil, err
	}
	out := make([]Person, 0, len(rows))
	for _, r := range rows {
		out = append(out, Person{ID: r.ID, Name: r.DisplayName, Role: r.Role})
	}
	return out, nil
}

// ListTeams lists readable teams, optionally of one division (an
// unreadable division filter yields an empty page), filtered by f.Q and
// ordered by f.Sort.
func (s *Service) ListTeams(ctx context.Context, divisionID *uuid.UUID, lq ListQuery, f NameList) (Page[Team], error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Page[Team]{}, err
	}
	if err := authz.Require(ctx, authz.ActionTeamList, authz.Resource{}); err != nil {
		return Page[Team]{}, err
	}
	filters := pagination.Filters{"q": f.Q}
	vis := authz.ReadableDivisions(p)
	if divisionID != nil {
		filters["division_id"] = divisionID.String()
		vis, _ = vis.Intersect(*divisionID)
	}
	fh := pagination.FilterHash("teams:"+f.Sort.Tag(), filters)
	var out Page[Team]
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if !vis.All && len(vis.IDs) == 0 {
			_, err := pagination.Decode(lq.Cursor, fh)
			out = Page[Team]{Items: []Team{}}
			return err
		}
		resolve := func(id uuid.UUID) ([]string, error) {
			r, err := qq.GetTeam(ctx, q.GetTeamParams{TenantID: p.TenantID, ID: id})
			if errors.Is(err, pgx.ErrNoRows) {
				return nil, pagination.ErrInvalidCursor
			}
			if err != nil {
				return nil, err
			}
			// Same visibility as the list (unsigned cursor, see ListDivisions).
			if !vis.All && !slices.Contains(vis.IDs, r.DivisionID) {
				return nil, pagination.ErrInvalidCursor
			}
			return []string{r.Name}, nil
		}
		fetch := func(after []string, id uuid.UUID, limit int32, backward bool) ([]teamRow, error) {
			// Teams of archived divisions (000034) are hidden unless
			// ?division_id= scopes the list.
			return fetchTeams(ctx, qq, p.TenantID, vis, f, divisionID == nil, after, id, limit, backward)
		}
		page, err := pagination.Keyset(lq.Cursor, lq.Limit, fh, nameOrCreatedKey(f.Sort, func(r teamRow) (string, pgtype.Timestamptz, uuid.UUID) {
			return r.Name, r.CreatedAt, r.ID
		}), resolve, fetch)
		if err != nil {
			return err
		}
		out = fromKeyset(page, func(r teamRow) Team { return teamFrom(r, nil) })
		return nil
	})
	return out, err
}

// fetchTeams runs the list query for the sort key and shape (teams.sql).
func fetchTeams(ctx context.Context, qq *q.Queries, tenantID uuid.UUID, vis authz.DivisionFilter, f NameList, hide bool, after []string, id uuid.UUID, limit int32, backward bool) ([]teamRow, error) {
	shape := f.Sort.ShapeOf(after == nil, backward)
	if f.Sort.Key == SortCreatedAt {
		at, err := pagination.TimeBound(after, shape)
		if err != nil {
			return nil, err
		}
		switch {
		case vis.All && shape == pagination.After:
			rs, err := qq.ListTeamsByCreated(ctx, q.ListTeamsByCreatedParams{TenantID: tenantID, Q: f.Q, HideArchived: hide, AfterAt: at, AfterID: id, RowLimit: limit})
			return convRows(rs, func(r q.ListTeamsByCreatedRow) teamRow { return teamRow(r) }), err
		case vis.All:
			rs, err := qq.ListTeamsByCreatedBefore(ctx, q.ListTeamsByCreatedBeforeParams{TenantID: tenantID, Q: f.Q, HideArchived: hide, BeforeAt: at, BeforeID: id, RowLimit: limit})
			return convRows(rs, func(r q.ListTeamsByCreatedBeforeRow) teamRow { return teamRow(r) }), err
		case shape == pagination.After:
			rs, err := qq.ListVisibleTeamsByCreated(ctx, q.ListVisibleTeamsByCreatedParams{TenantID: tenantID, Q: f.Q, HideArchived: hide, DivisionIds: vis.IDs, AfterAt: at, AfterID: id, RowLimit: limit})
			return convRows(rs, func(r q.ListVisibleTeamsByCreatedRow) teamRow { return teamRow(r) }), err
		default:
			rs, err := qq.ListVisibleTeamsByCreatedBefore(ctx, q.ListVisibleTeamsByCreatedBeforeParams{TenantID: tenantID, Q: f.Q, HideArchived: hide, DivisionIds: vis.IDs, BeforeAt: at, BeforeID: id, RowLimit: limit})
			return convRows(rs, func(r q.ListVisibleTeamsByCreatedBeforeRow) teamRow { return teamRow(r) }), err
		}
	}
	name, err := pagination.NameBound(after)
	if err != nil {
		return nil, err
	}
	switch {
	case vis.All && shape == pagination.After:
		rs, err := qq.ListTeams(ctx, q.ListTeamsParams{TenantID: tenantID, Q: f.Q, HideArchived: hide, AfterName: name, AfterID: id, RowLimit: limit})
		return convRows(rs, func(r q.ListTeamsRow) teamRow { return teamRow(r) }), err
	case vis.All && shape == pagination.Before:
		rs, err := qq.ListTeamsBefore(ctx, q.ListTeamsBeforeParams{TenantID: tenantID, Q: f.Q, HideArchived: hide, BeforeName: name, BeforeID: id, RowLimit: limit})
		return convRows(rs, func(r q.ListTeamsBeforeRow) teamRow { return teamRow(r) }), err
	case vis.All:
		rs, err := qq.ListTeamsLast(ctx, q.ListTeamsLastParams{TenantID: tenantID, Q: f.Q, HideArchived: hide, RowLimit: limit})
		return convRows(rs, func(r q.ListTeamsLastRow) teamRow { return teamRow(r) }), err
	case shape == pagination.After:
		rs, err := qq.ListVisibleTeams(ctx, q.ListVisibleTeamsParams{TenantID: tenantID, Q: f.Q, HideArchived: hide, DivisionIds: vis.IDs, AfterName: name, AfterID: id, RowLimit: limit})
		return convRows(rs, func(r q.ListVisibleTeamsRow) teamRow { return teamRow(r) }), err
	case shape == pagination.Before:
		rs, err := qq.ListVisibleTeamsBefore(ctx, q.ListVisibleTeamsBeforeParams{TenantID: tenantID, Q: f.Q, HideArchived: hide, DivisionIds: vis.IDs, BeforeName: name, BeforeID: id, RowLimit: limit})
		return convRows(rs, func(r q.ListVisibleTeamsBeforeRow) teamRow { return teamRow(r) }), err
	default:
		rs, err := qq.ListVisibleTeamsLast(ctx, q.ListVisibleTeamsLastParams{TenantID: tenantID, Q: f.Q, HideArchived: hide, DivisionIds: vis.IDs, RowLimit: limit})
		return convRows(rs, func(r q.ListVisibleTeamsLastRow) teamRow { return teamRow(r) }), err
	}
}

// GetTeam returns a team with its members (team of an unreadable division → 404).
func (s *Service) GetTeam(ctx context.Context, id uuid.UUID) (Team, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Team{}, err
	}
	var t Team
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		r, err := qq.GetTeam(ctx, q.GetTeamParams{TenantID: p.TenantID, ID: id})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		if err := authz.Require(ctx, authz.ActionTeamRead, authz.Resource{DivisionID: r.DivisionID}); err != nil {
			return err
		}
		m, err := teamMembers(ctx, qq, p.TenantID, id)
		if err != nil {
			return err
		}
		t = teamFrom(r, m)
		return nil
	})
	return t, err
}

// TeamInput is a validated create body.
type TeamInput struct {
	DivisionID uuid.UUID
	Name       string
}

// CreateTeam creates a team in a division (admin; audited). A missing
// division is 422 on division_id.
func (s *Service) CreateTeam(ctx context.Context, in TeamInput) (Team, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Team{}, err
	}
	if err := authz.Require(ctx, authz.ActionTeamCreate, authz.Resource{DivisionID: in.DivisionID}); err != nil {
		if errors.Is(err, apperr.ErrNotFound) {
			// createTeam has no 404: a non-admin who cannot read the
			// division is simply not allowed (admins read every division).
			return Team{}, authz.Decision{Effect: authz.Deny}.Err()
		}
		return Team{}, err
	}
	var t Team
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if _, err := qq.GetDivision(ctx, q.GetDivisionParams{TenantID: p.TenantID, ID: in.DivisionID}); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				v := &apperr.ValidationError{}
				v.Add("division_id", "not_found", "The division does not exist.")
				return v
			}
			return err
		}
		r, err := qq.CreateTeam(ctx, q.CreateTeamParams{TenantID: p.TenantID, DivisionID: in.DivisionID, Name: in.Name})
		if IsUniqueViolation(err, "teams_division_name_uidx") {
			return errTeamNameTaken
		}
		if err != nil {
			return err
		}
		t = teamFrom(teamRow{ID: r.ID, DivisionID: r.DivisionID, Name: r.Name, CreatedAt: r.CreatedAt,
			UpdatedAt: r.UpdatedAt, Version: r.Version}, []Person{})
		return audit.Record(ctx, tx, audit.Event{
			Action: "team.create", EntityType: audit.EntityTeam, EntityID: r.ID,
			After: audit.Fields{"division_id": r.DivisionID.String(), "name": r.Name},
		})
	})
	return t, err
}

// lockTeamFor loads and locks a team, then authorizes action on its division.
func lockTeamFor(ctx context.Context, qq *q.Queries, tenantID, id uuid.UUID, a authz.Action) (q.LockTeamRow, error) {
	lock, err := qq.LockTeam(ctx, q.LockTeamParams{TenantID: tenantID, ID: id})
	if err != nil {
		return lock, notFoundIfNoRows(err)
	}
	return lock, authz.Require(ctx, a, authz.Resource{DivisionID: lock.DivisionID})
}

// UpdateTeam renames a team (admin; If-Match; audited).
func (s *Service) UpdateTeam(ctx context.Context, id uuid.UUID, version int32, name string) (Team, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Team{}, err
	}
	var t Team
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		cur, err := qq.GetTeam(ctx, q.GetTeamParams{TenantID: p.TenantID, ID: id})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		if err := authz.Require(ctx, authz.ActionTeamUpdate, authz.Resource{DivisionID: cur.DivisionID}); err != nil {
			return err
		}
		if err := CheckVersion(version, cur.Version); err != nil {
			return err
		}
		r, err := qq.UpdateTeam(ctx, q.UpdateTeamParams{Name: name, TenantID: p.TenantID, ID: id, Version: version})
		if IsUniqueViolation(err, "teams_division_name_uidx") {
			return errTeamNameTaken
		}
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrVersionMismatch
		}
		if err != nil {
			return err
		}
		m, err := teamMembers(ctx, qq, p.TenantID, id)
		if err != nil {
			return err
		}
		t = teamFrom(teamRow{ID: r.ID, DivisionID: r.DivisionID, Name: r.Name, CreatedAt: r.CreatedAt,
			UpdatedAt: r.UpdatedAt, Version: r.Version, MemberCount: count32(len(m))}, m)
		return audit.Record(ctx, tx, audit.Event{
			Action: "team.update", EntityType: audit.EntityTeam, EntityID: id,
			Before: audit.Fields{"name": cur.Name, "version": cur.Version},
			After:  audit.Fields{"name": r.Name, "version": r.Version},
		})
	})
	return t, err
}

// SetTeamMembers replaces the member set (admin; If-Match on the team;
// bumps the team version; audited). Unknown or deactivated users → 422.
func (s *Service) SetTeamMembers(ctx context.Context, id uuid.UUID, version int32, userIDs []uuid.UUID) (Team, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Team{}, err
	}
	var t Team
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		lock, err := lockTeamFor(ctx, qq, p.TenantID, id, authz.ActionTeamSetMembers)
		if err != nil {
			return err
		}
		if err := CheckVersion(version, lock.Version); err != nil {
			return err
		}
		before, err := qq.DeleteTeamMembers(ctx, q.DeleteTeamMembersParams{TenantID: p.TenantID, TeamID: id})
		if err != nil {
			return err
		}
		after := []uuid.UUID{}
		if len(userIDs) > 0 {
			if after, err = qq.InsertTeamMembers(ctx, q.InsertTeamMembersParams{TeamID: id, TenantID: p.TenantID, UserIds: userIDs}); err != nil {
				return err
			}
		}
		if len(after) != len(userIDs) {
			v := &apperr.ValidationError{}
			for i, u := range userIDs {
				if !containsID(after, u) {
					v.Add(apperr.Index("user_ids", i), "not_found", "No active user with this id.")
				}
			}
			return v
		}
		r, err := qq.BumpTeamVersion(ctx, q.BumpTeamVersionParams{TenantID: p.TenantID, ID: id})
		if err != nil {
			return err
		}
		m, err := teamMembers(ctx, qq, p.TenantID, id)
		if err != nil {
			return err
		}
		t = teamFrom(teamRow{ID: r.ID, DivisionID: r.DivisionID, Name: r.Name, CreatedAt: r.CreatedAt,
			UpdatedAt: r.UpdatedAt, Version: r.Version, MemberCount: count32(len(m))}, m)
		return audit.Record(ctx, tx, audit.Event{
			Action: "team.set_members", EntityType: audit.EntityTeam, EntityID: id,
			Before: audit.Fields{"member_ids": sortedIDs(before), "version": lock.Version},
			After:  audit.Fields{"member_ids": sortedIDs(after), "version": r.Version},
		})
	})
	return t, err
}

func containsID(ids []uuid.UUID, id uuid.UUID) bool {
	for _, x := range ids {
		if x == id {
			return true
		}
	}
	return false
}

// count32 converts a bounded count (members are capped at 1000 by the query).
func count32(n int) int32 {
	if n > math.MaxInt32 {
		return math.MaxInt32
	}
	return int32(n) //nolint:gosec // bounded above
}
