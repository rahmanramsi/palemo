package users

import (
	"context"
	"errors"
	"slices"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/org"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/platform/pagination"
)

// maxDivisionIDs is the contract cap of UserSummary.division_ids.
const maxDivisionIDs = 200

// personRow is the common shape of the people query rows.
type personRow = q.ListPeopleRow

// People lists active users for pickers (any authenticated user), limited
// to the divisions the caller may read (manager/admin: everyone). Only
// compact fields; division_ids are restricted to readable divisions.
// qPrefix (lower-cased) matches word prefixes of the name and email (see
// people.sql). reviewer selects ?purpose=reviewer (see ReviewerCandidates).
func (s *Service) People(ctx context.Context, divisionID *uuid.UUID, role, qPrefix *string, reviewer bool, lq org.ListQuery) (org.Page[org.Person], error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return org.Page[org.Person]{}, err
	}
	if err := authz.Require(ctx, authz.ActionPeopleList, authz.Resource{}); err != nil {
		return org.Page[org.Person]{}, err
	}
	if reviewer {
		if divisionID == nil {
			return org.Page[org.Person]{}, errors.New("users: reviewer scope needs a division")
		}
		return s.reviewerCandidates(ctx, p, *divisionID, role, qPrefix, lq)
	}
	filters := pagination.Filters{"q": strVal(qPrefix), "role": strVal(role)}
	vis := authz.ReadableDivisions(p)
	if divisionID != nil {
		filters["division_id"] = divisionID.String()
		vis, _ = vis.Intersect(*divisionID)
	}
	fh := pagination.FilterHash("people:name_asc", filters)
	var out org.Page[org.Person]
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if !vis.All && len(vis.IDs) == 0 {
			_, err := pagination.Decode(lq.Cursor, fh)
			out = org.Page[org.Person]{Items: []org.Person{}}
			return err
		}
		resolve := func(id uuid.UUID) (string, error) {
			r, err := qq.GetUser(ctx, q.GetUserParams{TenantID: p.TenantID, ID: id})
			if errors.Is(err, pgx.ErrNoRows) || err == nil && r.DeactivatedAt.Valid {
				return "", pagination.ErrInvalidCursor
			}
			if err != nil {
				return "", err
			}
			// Unsigned cursor: the boundary person must be visible to the
			// caller exactly as in the list (active, in a readable division).
			if !vis.All {
				rows, err := qq.ListPeopleDivisionIDs(ctx, q.ListPeopleDivisionIDsParams{TenantID: p.TenantID, UserIds: []uuid.UUID{id}, IncludeArchived: true})
				if err != nil {
					return "", err
				}
				if !slices.ContainsFunc(rows, func(d q.ListPeopleDivisionIDsRow) bool { return slices.Contains(vis.IDs, d.DivisionID) }) {
					return "", pagination.ErrInvalidCursor
				}
			}
			return r.DisplayName, nil
		}
		qt, rt := strVal(qPrefix), text(role)
		fetch := func(name string, id uuid.UUID, limit int32, backward bool) ([]personRow, error) {
			switch {
			case vis.All && !backward:
				return qq.ListPeople(ctx, q.ListPeopleParams{TenantID: p.TenantID, Q: qt, Role: rt, AfterName: name, AfterID: id, RowLimit: limit})
			case vis.All:
				rs, err := qq.ListPeopleBefore(ctx, q.ListPeopleBeforeParams{TenantID: p.TenantID, Q: qt, Role: rt, BeforeName: name, BeforeID: id, RowLimit: limit})
				return conv(rs, func(r q.ListPeopleBeforeRow) personRow { return personRow(r) }), err
			case !backward:
				rs, err := qq.ListPeopleInDivisions(ctx, q.ListPeopleInDivisionsParams{TenantID: p.TenantID, Q: qt, Role: rt, DivisionIds: vis.IDs, AfterName: name, AfterID: id, RowLimit: limit})
				return conv(rs, func(r q.ListPeopleInDivisionsRow) personRow { return personRow(r) }), err
			default:
				rs, err := qq.ListPeopleInDivisionsBefore(ctx, q.ListPeopleInDivisionsBeforeParams{TenantID: p.TenantID, Q: qt, Role: rt, DivisionIds: vis.IDs, BeforeName: name, BeforeID: id, RowLimit: limit})
				return conv(rs, func(r q.ListPeopleInDivisionsBeforeRow) personRow { return personRow(r) }), err
			}
		}
		page, err := org.PageByName(lq, fh, func(r personRow) (string, uuid.UUID) { return r.DisplayName, r.ID }, resolve, fetch)
		if err != nil {
			return err
		}
		ids := make([]uuid.UUID, 0, len(page.Items))
		for _, r := range page.Items {
			ids = append(ids, r.ID)
		}
		divs := map[uuid.UUID][]uuid.UUID{}
		if len(ids) > 0 {
			rows, err := qq.ListPeopleDivisionIDs(ctx, q.ListPeopleDivisionIDsParams{TenantID: p.TenantID, UserIds: ids, KeepDivisionID: idOrNil(divisionID)})
			if err != nil {
				return err
			}
			for _, r := range rows {
				if p.CanReadDivision(r.DivisionID) && len(divs[r.UserID]) < maxDivisionIDs {
					divs[r.UserID] = append(divs[r.UserID], r.DivisionID)
				}
			}
		}
		// UserSummary.teams: only for a requested (and readable) division.
		var teams map[uuid.UUID][]org.TeamRef
		if divisionID != nil {
			teams = map[uuid.UUID][]org.TeamRef{}
			if len(ids) > 0 {
				rows, err := qq.ListPeopleTeamsInDivision(ctx, q.ListPeopleTeamsInDivisionParams{
					TenantID: p.TenantID, UserIds: ids, DivisionID: *divisionID})
				if err != nil {
					return err
				}
				for _, r := range rows {
					teams[r.UserID] = append(teams[r.UserID], org.TeamRef{ID: r.TeamID, Name: r.TeamName})
				}
			}
		}
		out = org.MapPage(page, func(r personRow) org.Person {
			d := divs[r.ID]
			if d == nil {
				d = []uuid.UUID{}
			}
			per := org.Person{ID: r.ID, Name: r.DisplayName, Role: r.Role, DivisionIDs: d}
			if teams != nil {
				per.Teams = teams[r.ID]
				if per.Teams == nil {
					per.Teams = []org.TeamRef{}
				}
			}
			return per
		})
		return nil
	})
	return out, err
}

// reviewerCandidates is GET /people?purpose=reviewer&division_id=: the users
// PUT /projects|objectives/{id}/people accept for divisionID (active admins
// and managers, team members of the division, its supervisors), so a
// supervisor can pick managers/admins outside their own divisions. Only id,
// name and role are returned (no division_ids). The caller must be able to
// read the division (else an empty page); a missing division is empty too.
func (s *Service) reviewerCandidates(ctx context.Context, p authz.Principal, divisionID uuid.UUID, role, qPrefix *string, lq org.ListQuery) (org.Page[org.Person], error) {
	filters := pagination.Filters{"q": strVal(qPrefix), "role": strVal(role), "purpose": "reviewer", "division_id": divisionID.String()}
	fh := pagination.FilterHash("people:name_asc", filters)
	var out org.Page[org.Person]
	err := s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		ok := p.CanReadDivision(divisionID)
		if ok {
			found, err := qq.ProjectDivisionExists(ctx, q.ProjectDivisionExistsParams{TenantID: p.TenantID, ID: divisionID})
			if err != nil {
				return err
			}
			ok = found
		}
		if !ok {
			_, err := pagination.Decode(lq.Cursor, fh)
			out = org.Page[org.Person]{Items: []org.Person{}}
			return err
		}
		// Unsigned cursor: the boundary person must be in the candidate set.
		resolve := func(id uuid.UUID) (string, error) {
			ids, err := qq.ProjectAssignableUsers(ctx, q.ProjectAssignableUsersParams{TenantID: p.TenantID, UserIds: []uuid.UUID{id}, DivisionID: divisionID})
			if err != nil {
				return "", err
			}
			if len(ids) == 0 {
				return "", pagination.ErrInvalidCursor
			}
			r, err := qq.GetUser(ctx, q.GetUserParams{TenantID: p.TenantID, ID: id})
			if errors.Is(err, pgx.ErrNoRows) {
				return "", pagination.ErrInvalidCursor
			}
			return r.DisplayName, err
		}
		qt, rt := strVal(qPrefix), text(role)
		fetch := func(name string, id uuid.UUID, limit int32, backward bool) ([]personRow, error) {
			if !backward {
				rs, err := qq.ListReviewerCandidates(ctx, q.ListReviewerCandidatesParams{TenantID: p.TenantID, Role: rt, Q: qt, DivisionID: divisionID, AfterName: name, AfterID: id, RowLimit: limit})
				return conv(rs, func(r q.ListReviewerCandidatesRow) personRow { return personRow(r) }), err
			}
			rs, err := qq.ListReviewerCandidatesBefore(ctx, q.ListReviewerCandidatesBeforeParams{TenantID: p.TenantID, Role: rt, Q: qt, DivisionID: divisionID, BeforeName: name, BeforeID: id, RowLimit: limit})
			return conv(rs, func(r q.ListReviewerCandidatesBeforeRow) personRow { return personRow(r) }), err
		}
		page, err := org.PageByName(lq, fh, func(r personRow) (string, uuid.UUID) { return r.DisplayName, r.ID }, resolve, fetch)
		if err != nil {
			return err
		}
		out = org.MapPage(page, func(r personRow) org.Person {
			return org.Person{ID: r.ID, Name: r.DisplayName, Role: r.Role}
		})
		return nil
	})
	return out, err
}

// idOrNil returns *id, or the nil uuid (archived divisions: no explicit filter).
func idOrNil(id *uuid.UUID) uuid.UUID {
	if id == nil {
		return uuid.Nil()
	}
	return *id
}
