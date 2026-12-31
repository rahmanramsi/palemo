package users

import (
	"context"
	"errors"
	"slices"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/api/internal/authz"
	"github.com/palemo/palemo/api/internal/org"
	"github.com/palemo/palemo/api/internal/platform/db/q"
	"github.com/palemo/palemo/api/internal/platform/pagination"
)

const (
	maxDivisionIDs = 200
	maxMemberships = 1000
)

type personRow = q.ListPeopleRow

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
	filters := pagination.Filters{"q": strVal(qPrefix), "tenant_role": strVal(role)}
	all := p.SeesAllDivisions() && divisionID == nil
	if divisionID != nil {
		filters["division_id"] = divisionID.String()
	}
	fh := pagination.FilterHash("people:name_asc", filters)
	var out org.Page[org.Person]
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if divisionID != nil && !p.CanReadDivision(*divisionID) {
			_, err := pagination.Decode(lq.Cursor, fh)
			out = org.Page[org.Person]{Items: []org.Person{}}
			return err
		}
		resolveBoundaryVisibleToCaller := func(id uuid.UUID) (string, error) {
			r, err := qq.GetUser(ctx, q.GetUserParams{TenantID: p.TenantID, ID: id})
			if errors.Is(err, pgx.ErrNoRows) || err == nil && r.DeactivatedAt.Valid {
				return "", pagination.ErrInvalidCursor
			}
			if err != nil {
				return "", err
			}
			if !all {
				rows, err := qq.ListPeopleDivisionIDs(ctx, q.ListPeopleDivisionIDsParams{TenantID: p.TenantID, UserIds: []uuid.UUID{id}, IncludeArchived: true})
				if err != nil {
					return "", err
				}
				visible := func(d q.ListPeopleDivisionIDsRow) bool {
					if divisionID != nil {
						return d.DivisionID == *divisionID
					}
					return p.MemberOf(d.DivisionID)
				}
				if !slices.ContainsFunc(rows, visible) {
					return "", pagination.ErrInvalidCursor
				}
			}
			return r.DisplayName, nil
		}
		qt, rt := strVal(qPrefix), text(role)
		fetch := func(name string, id uuid.UUID, limit int32, backward bool) ([]personRow, error) {
			switch {
			case all && !backward:
				return qq.ListPeople(ctx, q.ListPeopleParams{TenantID: p.TenantID, Q: qt, TenantRole: rt, AfterName: name, AfterID: id, RowLimit: limit})
			case all:
				rs, err := qq.ListPeopleBefore(ctx, q.ListPeopleBeforeParams{TenantID: p.TenantID, Q: qt, TenantRole: rt, BeforeName: name, BeforeID: id, RowLimit: limit})
				return conv(rs, func(r q.ListPeopleBeforeRow) personRow { return personRow(r) }), err
			case divisionID != nil && !backward:
				rs, err := qq.ListPeopleInDivision(ctx, q.ListPeopleInDivisionParams{TenantID: p.TenantID, Q: qt, TenantRole: rt, DivisionID: *divisionID, AfterName: name, AfterID: id, RowLimit: limit})
				return conv(rs, func(r q.ListPeopleInDivisionRow) personRow { return personRow(r) }), err
			case divisionID != nil:
				rs, err := qq.ListPeopleInDivisionBefore(ctx, q.ListPeopleInDivisionBeforeParams{TenantID: p.TenantID, Q: qt, TenantRole: rt, DivisionID: *divisionID, BeforeName: name, BeforeID: id, RowLimit: limit})
				return conv(rs, func(r q.ListPeopleInDivisionBeforeRow) personRow { return personRow(r) }), err
			case !backward:
				rs, err := qq.ListPeopleSharingDivisions(ctx, q.ListPeopleSharingDivisionsParams{TenantID: p.TenantID, Q: qt, TenantRole: rt, ViewerID: p.UserID, AfterName: name, AfterID: id, RowLimit: limit})
				return conv(rs, func(r q.ListPeopleSharingDivisionsRow) personRow { return personRow(r) }), err
			default:
				rs, err := qq.ListPeopleSharingDivisionsBefore(ctx, q.ListPeopleSharingDivisionsBeforeParams{TenantID: p.TenantID, Q: qt, TenantRole: rt, ViewerID: p.UserID, BeforeName: name, BeforeID: id, RowLimit: limit})
				return conv(rs, func(r q.ListPeopleSharingDivisionsBeforeRow) personRow { return personRow(r) }), err
			}
		}
		page, err := org.PageByName(lq, fh, func(r personRow) (string, uuid.UUID) { return r.DisplayName, r.ID }, resolveBoundaryVisibleToCaller, fetch)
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
		open := map[uuid.UUID]int32{}
		if divisionID != nil && len(ids) > 0 {
			rows, err := qq.OpenTaskCountsByAssignee(ctx, q.OpenTaskCountsByAssigneeParams{
				TenantID: p.TenantID, UserIds: ids, DivisionID: *divisionID})
			if err != nil {
				return err
			}
			for _, r := range rows {
				open[r.UserID] = r.OpenCount
			}
		}
		out = org.MapPage(page, func(r personRow) org.Person {
			d := divs[r.ID]
			if d == nil {
				d = []uuid.UUID{}
			}
			per := org.Person{ID: r.ID, Name: r.DisplayName, TenantRole: r.TenantRole.String, DivisionIDs: d}
			if divisionID != nil {
				n := open[r.ID]
				per.OpenTasks = &n
			}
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

func (s *Service) reviewerCandidates(ctx context.Context, p authz.Principal, divisionID uuid.UUID, role, qPrefix *string, lq org.ListQuery) (org.Page[org.Person], error) {
	filters := pagination.Filters{"q": strVal(qPrefix), "tenant_role": strVal(role), "purpose": "reviewer", "division_id": divisionID.String()}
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
		resolveBoundaryInCandidateSet := func(id uuid.UUID) (string, error) {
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
				rs, err := qq.ListReviewerCandidates(ctx, q.ListReviewerCandidatesParams{TenantID: p.TenantID, TenantRole: rt, Q: qt, DivisionID: divisionID, AfterName: name, AfterID: id, RowLimit: limit})
				return conv(rs, func(r q.ListReviewerCandidatesRow) personRow { return personRow(r) }), err
			}
			rs, err := qq.ListReviewerCandidatesBefore(ctx, q.ListReviewerCandidatesBeforeParams{TenantID: p.TenantID, TenantRole: rt, Q: qt, DivisionID: divisionID, BeforeName: name, BeforeID: id, RowLimit: limit})
			return conv(rs, func(r q.ListReviewerCandidatesBeforeRow) personRow { return personRow(r) }), err
		}
		page, err := org.PageByName(lq, fh, func(r personRow) (string, uuid.UUID) { return r.DisplayName, r.ID }, resolveBoundaryInCandidateSet, fetch)
		if err != nil {
			return err
		}
		out = org.MapPage(page, func(r personRow) org.Person {
			return org.Person{ID: r.ID, Name: r.DisplayName, TenantRole: r.TenantRole.String}
		})
		return nil
	})
	return out, err
}

func idOrNil(id *uuid.UUID) uuid.UUID {
	if id == nil {
		return uuid.Nil()
	}
	return *id
}
