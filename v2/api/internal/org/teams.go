package org

import (
	"context"
	"errors"
	"math"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/palemo/palemo/v2/api/internal/audit"
	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/platform/intconv"
	"github.com/palemo/palemo/v2/api/internal/platform/pagination"
)

var errTeamNameTaken = apperr.New(apperr.ErrConflict, httpx.CodeConflict,
	"A team with this name already exists in the division.")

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
		out = append(out, Person{ID: r.ID, Name: r.DisplayName, TenantRole: r.TenantRole.String})
	}
	return out, nil
}

func (s *Service) ListTeams(ctx context.Context, divisionID *uuid.UUID, lq ListQuery, f NameList) (Page[Team], error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Page[Team]{}, err
	}
	if err := authz.Require(ctx, authz.ActionTeamList, authz.Resource{}); err != nil {
		return Page[Team]{}, err
	}
	filters := pagination.Filters{"q": f.Q}
	vis := teamVisibility{all: p.SeesAllDivisions(), viewerID: p.UserID}
	if divisionID != nil {
		filters["division_id"] = divisionID.String()
		vis.divisionID = divisionID
		vis.all = true
	}
	fh := pagination.FilterHash("teams:"+f.Sort.Tag(), filters)
	var out Page[Team]
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if divisionID != nil && !p.CanReadDivision(*divisionID) {
			_, err := pagination.Decode(lq.Cursor, fh)
			out = Page[Team]{Items: []Team{}}
			return err
		}
		resolveBoundaryWithListVisibility := func(id uuid.UUID) ([]string, error) {
			r, err := qq.GetTeam(ctx, q.GetTeamParams{TenantID: p.TenantID, ID: id})
			if errors.Is(err, pgx.ErrNoRows) {
				return nil, pagination.ErrInvalidCursor
			}
			if err != nil {
				return nil, err
			}
			if !p.CanReadDivision(r.DivisionID) || (vis.divisionID != nil && *vis.divisionID != r.DivisionID) {
				return nil, pagination.ErrInvalidCursor
			}
			return []string{r.Name}, nil
		}
		fetch := func(after []string, id uuid.UUID, limit int32, backward bool) ([]teamRow, error) {
			return fetchTeams(ctx, qq, p.TenantID, vis, f, divisionID == nil, after, id, limit, backward)
		}
		page, err := pagination.Keyset(lq.Cursor, lq.Limit, fh, nameOrCreatedKey(f.Sort, func(r teamRow) (string, pgtype.Timestamptz, uuid.UUID) {
			return r.Name, r.CreatedAt, r.ID
		}), resolveBoundaryWithListVisibility, fetch)
		if err != nil {
			return err
		}
		out = fromKeyset(page, func(r teamRow) Team { return teamFrom(r, nil) })
		return nil
	})
	return out, err
}

type teamVisibility struct {
	all        bool
	viewerID   uuid.UUID
	divisionID *uuid.UUID
}

func fetchTeams(ctx context.Context, qq *q.Queries, tenantID uuid.UUID, vis teamVisibility, f NameList, hide bool, after []string, id uuid.UUID, limit int32, backward bool) ([]teamRow, error) {
	shape := f.Sort.ShapeOf(after == nil, backward)
	d := vis.divisionID
	if f.Sort.Key == SortCreatedAt {
		at, err := pagination.TimeBound(after, shape)
		if err != nil {
			return nil, err
		}
		switch {
		case vis.all && shape == pagination.After:
			rs, err := qq.ListTeamsByCreated(ctx, q.ListTeamsByCreatedParams{TenantID: tenantID, Q: f.Q, HideArchived: hide, DivisionID: d, AfterAt: at, AfterID: id, RowLimit: limit})
			return convRows(rs, func(r q.ListTeamsByCreatedRow) teamRow { return teamRow(r) }), err
		case vis.all:
			rs, err := qq.ListTeamsByCreatedBefore(ctx, q.ListTeamsByCreatedBeforeParams{TenantID: tenantID, Q: f.Q, HideArchived: hide, DivisionID: d, BeforeAt: at, BeforeID: id, RowLimit: limit})
			return convRows(rs, func(r q.ListTeamsByCreatedBeforeRow) teamRow { return teamRow(r) }), err
		case shape == pagination.After:
			rs, err := qq.ListVisibleTeamsByCreated(ctx, q.ListVisibleTeamsByCreatedParams{TenantID: tenantID, Q: f.Q, HideArchived: hide, ViewerID: vis.viewerID, AfterAt: at, AfterID: id, RowLimit: limit})
			return convRows(rs, func(r q.ListVisibleTeamsByCreatedRow) teamRow { return teamRow(r) }), err
		default:
			rs, err := qq.ListVisibleTeamsByCreatedBefore(ctx, q.ListVisibleTeamsByCreatedBeforeParams{TenantID: tenantID, Q: f.Q, HideArchived: hide, ViewerID: vis.viewerID, BeforeAt: at, BeforeID: id, RowLimit: limit})
			return convRows(rs, func(r q.ListVisibleTeamsByCreatedBeforeRow) teamRow { return teamRow(r) }), err
		}
	}
	name, err := pagination.NameBound(after)
	if err != nil {
		return nil, err
	}
	switch {
	case vis.all && shape == pagination.After:
		rs, err := qq.ListTeams(ctx, q.ListTeamsParams{TenantID: tenantID, Q: f.Q, HideArchived: hide, DivisionID: d, AfterName: name, AfterID: id, RowLimit: limit})
		return convRows(rs, func(r q.ListTeamsRow) teamRow { return teamRow(r) }), err
	case vis.all && shape == pagination.Before:
		rs, err := qq.ListTeamsBefore(ctx, q.ListTeamsBeforeParams{TenantID: tenantID, Q: f.Q, HideArchived: hide, DivisionID: d, BeforeName: name, BeforeID: id, RowLimit: limit})
		return convRows(rs, func(r q.ListTeamsBeforeRow) teamRow { return teamRow(r) }), err
	case vis.all:
		rs, err := qq.ListTeamsLast(ctx, q.ListTeamsLastParams{TenantID: tenantID, Q: f.Q, HideArchived: hide, DivisionID: d, RowLimit: limit})
		return convRows(rs, func(r q.ListTeamsLastRow) teamRow { return teamRow(r) }), err
	case shape == pagination.After:
		rs, err := qq.ListVisibleTeams(ctx, q.ListVisibleTeamsParams{TenantID: tenantID, Q: f.Q, HideArchived: hide, ViewerID: vis.viewerID, AfterName: name, AfterID: id, RowLimit: limit})
		return convRows(rs, func(r q.ListVisibleTeamsRow) teamRow { return teamRow(r) }), err
	case shape == pagination.Before:
		rs, err := qq.ListVisibleTeamsBefore(ctx, q.ListVisibleTeamsBeforeParams{TenantID: tenantID, Q: f.Q, HideArchived: hide, ViewerID: vis.viewerID, BeforeName: name, BeforeID: id, RowLimit: limit})
		return convRows(rs, func(r q.ListVisibleTeamsBeforeRow) teamRow { return teamRow(r) }), err
	default:
		rs, err := qq.ListVisibleTeamsLast(ctx, q.ListVisibleTeamsLastParams{TenantID: tenantID, Q: f.Q, HideArchived: hide, ViewerID: vis.viewerID, RowLimit: limit})
		return convRows(rs, func(r q.ListVisibleTeamsLastRow) teamRow { return teamRow(r) }), err
	}
}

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

type TeamInput struct {
	DivisionID uuid.UUID
	Name       string
}

func (s *Service) CreateTeam(ctx context.Context, in TeamInput) (Team, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Team{}, err
	}
	if err := authz.Require(ctx, authz.ActionTeamCreate, authz.Resource{DivisionID: in.DivisionID}); err != nil {
		if errors.Is(err, apperr.ErrNotFound) {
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

func lockTeamFor(ctx context.Context, qq *q.Queries, tenantID, id uuid.UUID, a authz.Action) (q.LockTeamRow, error) {
	lock, err := qq.LockTeam(ctx, q.LockTeamParams{TenantID: tenantID, ID: id})
	if err != nil {
		return lock, notFoundIfNoRows(err)
	}
	return lock, authz.Require(ctx, a, authz.Resource{DivisionID: lock.DivisionID})
}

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
					v.Add(apperr.Index("user_ids", i), "not_allowed", "Not an active member of the team's division.")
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

func count32(n int) int32 {
	if n > math.MaxInt32 {
		return math.MaxInt32
	}
	return intconv.SaturateInt32(n)
}
