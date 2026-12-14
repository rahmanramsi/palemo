package org

import (
	"context"
	"errors"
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

// CodeSupervisorRoleRequired is the 422 code when a supervisor id is not an
// active user with role supervisor in this tenant (422, documented in DivisionSupervisorsPut).
const CodeSupervisorRoleRequired = "supervisor_role_required"

var errDivisionNameTaken = apperr.New(apperr.ErrConflict, httpx.CodeConflict,
	"A division with this name already exists.")

// divisionRow is the common shape of every division query row.
type divisionRow = q.GetDivisionRow

// divisionExtras holds the per-division child data loaded for one page
// (supervisors, team/member/objective counts, active missions), one query
// each, never per row.
type divisionExtras struct {
	sups       map[uuid.UUID][]Person
	counts     map[uuid.UUID]int32
	members    map[uuid.UUID]int32
	objectives map[uuid.UUID]int32
	missions   map[uuid.UUID][]Mission
}

func divisionFrom(r divisionRow, x divisionExtras) Division {
	sups := x.sups[r.ID]
	if sups == nil {
		sups = []Person{}
	}
	ms := x.missions[r.ID]
	if ms == nil {
		ms = []Mission{}
	}
	return Division{
		ID: r.ID, Name: r.Name, Vision: textPtr(r.Vision), Missions: ms,
		Supervisors: sups, TeamCount: x.counts[r.ID], MemberCount: x.members[r.ID], ObjectiveCount: x.objectives[r.ID], Version: r.Version, CreatedAt: UTC(r.CreatedAt), UpdatedAt: UTC(r.UpdatedAt),
		ArchivedAt: timePtr(r.ArchivedAt),
	}
}

// supervisorsOf loads the supervisors, team/member/objective counts and
// active missions of ids (five queries for the whole page). year: the
// current year in the organization time zone (Division.objective_count).
func supervisorsOf(ctx context.Context, qq *q.Queries, tenantID uuid.UUID, ids []uuid.UUID, year int16) (divisionExtras, error) {
	out := divisionExtras{sups: make(map[uuid.UUID][]Person, len(ids)), counts: make(map[uuid.UUID]int32, len(ids)),
		members: make(map[uuid.UUID]int32, len(ids)), objectives: make(map[uuid.UUID]int32, len(ids))}
	if len(ids) == 0 {
		return out, nil
	}
	rows, err := qq.ListDivisionSupervisors(ctx, q.ListDivisionSupervisorsParams{TenantID: tenantID, DivisionIds: ids})
	if err != nil {
		return divisionExtras{}, err
	}
	for _, r := range rows {
		out.sups[r.DivisionID] = append(out.sups[r.DivisionID], Person{ID: r.UserID, Name: r.DisplayName, Role: r.Role})
	}
	counts, err := qq.CountDivisionTeams(ctx, q.CountDivisionTeamsParams{TenantID: tenantID, DivisionIds: ids})
	if err != nil {
		return divisionExtras{}, err
	}
	for _, c := range counts {
		out.counts[c.DivisionID] = c.TeamCount
	}
	members, err := qq.CountDivisionMembers(ctx, q.CountDivisionMembersParams{TenantID: tenantID, DivisionIds: ids})
	if err != nil {
		return divisionExtras{}, err
	}
	for _, c := range members {
		out.members[c.DivisionID] = c.MemberCount
	}
	objs, err := qq.CountDivisionObjectives(ctx, q.CountDivisionObjectivesParams{TenantID: tenantID, DivisionIds: ids, Year: year})
	if err != nil {
		return divisionExtras{}, err
	}
	for _, c := range objs {
		out.objectives[c.DivisionID] = c.ObjectiveCount
	}
	if out.missions, err = activeMissionsOf(ctx, qq, tenantID, ids); err != nil {
		return divisionExtras{}, err
	}
	return out, nil
}

func loadDivision(ctx context.Context, qq *q.Queries, tenantID, id uuid.UUID, year int16) (Division, error) {
	r, err := qq.GetDivision(ctx, q.GetDivisionParams{TenantID: tenantID, ID: id})
	if err != nil {
		return Division{}, notFoundIfNoRows(err)
	}
	sups, err := supervisorsOf(ctx, qq, tenantID, []uuid.UUID{id}, year)
	if err != nil {
		return Division{}, err
	}
	return divisionFrom(r, sups), nil
}

// ListDivisions lists the divisions the caller may read (PLAN §2c: staff
// and supervisors only their own), filtered by f.Q and ordered by f.Sort
// (name or created_at, then id). archived false (default) lists only active
// divisions; true only archived ones and is admin only (403 forbidden).
func (s *Service) ListDivisions(ctx context.Context, lq ListQuery, f NameList, archived bool) (Page[Division], error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Page[Division]{}, err
	}
	if err := authz.Require(ctx, authz.ActionDivisionList, authz.Resource{}); err != nil {
		return Page[Division]{}, err
	}
	if archived && p.Role != authz.RoleAdmin {
		return Page[Division]{}, authz.Decision{Effect: authz.Deny}.Err()
	}
	vis := authz.ReadableDivisions(p)
	filters := pagination.Filters{"q": f.Q}
	if archived {
		filters["archived"] = "true"
	}
	fh := pagination.FilterHash("divisions:"+f.Sort.Tag(), filters)
	var out Page[Division]
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if !vis.All && len(vis.IDs) == 0 {
			_, err := pagination.Decode(lq.Cursor, fh) // still reject a bad cursor
			out = Page[Division]{Items: []Division{}}
			return err
		}
		// Cursors are unsigned: the boundary row must pass the list's
		// visibility predicate, or a forged id would reveal a hidden row.
		resolve := func(id uuid.UUID) ([]string, error) {
			r, err := qq.GetDivision(ctx, q.GetDivisionParams{TenantID: p.TenantID, ID: id})
			if err != nil {
				if errors.Is(err, pgx.ErrNoRows) {
					return nil, pagination.ErrInvalidCursor
				}
				return nil, err
			}
			if !vis.All && !slices.Contains(vis.IDs, r.ID) {
				return nil, pagination.ErrInvalidCursor
			}
			return []string{r.Name}, nil
		}
		fetch := func(after []string, id uuid.UUID, limit int32, backward bool) ([]divisionRow, error) {
			return fetchDivisions(ctx, qq, p.TenantID, vis, f, archived, after, id, limit, backward)
		}
		page, err := pagination.Keyset(lq.Cursor, lq.Limit, fh, nameOrCreatedKey(f.Sort, func(r divisionRow) (string, pgtype.Timestamptz, uuid.UUID) {
			return r.Name, r.CreatedAt, r.ID
		}), resolve, fetch)
		if err != nil {
			return err
		}
		ids := make([]uuid.UUID, 0, len(page.Items))
		for _, r := range page.Items {
			ids = append(ids, r.ID)
		}
		sups, err := supervisorsOf(ctx, qq, p.TenantID, ids, s.currentYear(ctx, p))
		if err != nil {
			return err
		}
		out = fromKeyset(page, func(r divisionRow) Division { return divisionFrom(r, sups) })
		return nil
	})
	return out, err
}

// fetchDivisions runs the list query for the sort key and shape (one
// index-ordered query per shape, see divisions.sql).
func fetchDivisions(ctx context.Context, qq *q.Queries, tenantID uuid.UUID, vis authz.DivisionFilter, f NameList, archived bool, after []string, id uuid.UUID, limit int32, backward bool) ([]divisionRow, error) {
	shape := f.Sort.ShapeOf(after == nil, backward)
	if f.Sort.Key == SortCreatedAt {
		at, err := pagination.TimeBound(after, shape)
		if err != nil {
			return nil, err
		}
		switch {
		case vis.All && shape == pagination.After:
			rs, err := qq.ListDivisionsByCreated(ctx, q.ListDivisionsByCreatedParams{TenantID: tenantID, Q: f.Q, Archived: archived, AfterAt: at, AfterID: id, RowLimit: limit})
			return convRows(rs, func(r q.ListDivisionsByCreatedRow) divisionRow { return divisionRow(r) }), err
		case vis.All:
			rs, err := qq.ListDivisionsByCreatedBefore(ctx, q.ListDivisionsByCreatedBeforeParams{TenantID: tenantID, Q: f.Q, Archived: archived, BeforeAt: at, BeforeID: id, RowLimit: limit})
			return convRows(rs, func(r q.ListDivisionsByCreatedBeforeRow) divisionRow { return divisionRow(r) }), err
		case shape == pagination.After:
			rs, err := qq.ListVisibleDivisionsByCreated(ctx, q.ListVisibleDivisionsByCreatedParams{TenantID: tenantID, Q: f.Q, Archived: archived, DivisionIds: vis.IDs, AfterAt: at, AfterID: id, RowLimit: limit})
			return convRows(rs, func(r q.ListVisibleDivisionsByCreatedRow) divisionRow { return divisionRow(r) }), err
		default:
			rs, err := qq.ListVisibleDivisionsByCreatedBefore(ctx, q.ListVisibleDivisionsByCreatedBeforeParams{TenantID: tenantID, Q: f.Q, Archived: archived, DivisionIds: vis.IDs, BeforeAt: at, BeforeID: id, RowLimit: limit})
			return convRows(rs, func(r q.ListVisibleDivisionsByCreatedBeforeRow) divisionRow { return divisionRow(r) }), err
		}
	}
	name, err := pagination.NameBound(after)
	if err != nil {
		return nil, err
	}
	switch {
	case vis.All && shape == pagination.After:
		rs, err := qq.ListDivisions(ctx, q.ListDivisionsParams{TenantID: tenantID, Q: f.Q, Archived: archived, AfterName: name, AfterID: id, RowLimit: limit})
		return convRows(rs, func(r q.ListDivisionsRow) divisionRow { return divisionRow(r) }), err
	case vis.All && shape == pagination.Before:
		rs, err := qq.ListDivisionsBefore(ctx, q.ListDivisionsBeforeParams{TenantID: tenantID, Q: f.Q, Archived: archived, BeforeName: name, BeforeID: id, RowLimit: limit})
		return convRows(rs, func(r q.ListDivisionsBeforeRow) divisionRow { return divisionRow(r) }), err
	case vis.All:
		rs, err := qq.ListDivisionsLast(ctx, q.ListDivisionsLastParams{TenantID: tenantID, Q: f.Q, Archived: archived, RowLimit: limit})
		return convRows(rs, func(r q.ListDivisionsLastRow) divisionRow { return divisionRow(r) }), err
	case shape == pagination.After:
		rs, err := qq.ListVisibleDivisions(ctx, q.ListVisibleDivisionsParams{TenantID: tenantID, Q: f.Q, Archived: archived, DivisionIds: vis.IDs, AfterName: name, AfterID: id, RowLimit: limit})
		return convRows(rs, func(r q.ListVisibleDivisionsRow) divisionRow { return divisionRow(r) }), err
	case shape == pagination.Before:
		rs, err := qq.ListVisibleDivisionsBefore(ctx, q.ListVisibleDivisionsBeforeParams{TenantID: tenantID, Q: f.Q, Archived: archived, DivisionIds: vis.IDs, BeforeName: name, BeforeID: id, RowLimit: limit})
		return convRows(rs, func(r q.ListVisibleDivisionsBeforeRow) divisionRow { return divisionRow(r) }), err
	default:
		rs, err := qq.ListVisibleDivisionsLast(ctx, q.ListVisibleDivisionsLastParams{TenantID: tenantID, Q: f.Q, Archived: archived, DivisionIds: vis.IDs, RowLimit: limit})
		return convRows(rs, func(r q.ListVisibleDivisionsLastRow) divisionRow { return divisionRow(r) }), err
	}
}

// GetDivision returns a readable division (unreadable or missing → 404).
func (s *Service) GetDivision(ctx context.Context, id uuid.UUID) (Division, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Division{}, err
	}
	if err := authz.Require(ctx, authz.ActionDivisionRead, authz.Resource{DivisionID: id}); err != nil {
		return Division{}, err
	}
	var d Division
	err = s.InTx(ctx, func(tx pgx.Tx) (err error) {
		d, err = loadDivision(ctx, q.New(tx), p.TenantID, id, s.currentYear(ctx, p))
		return err
	})
	return d, err
}

// DivisionInput is a validated create body. Missions: initial active list
// (items without ids; the deprecated mission text is split by the handler).
type DivisionInput struct {
	Name     string
	Vision   *string
	Missions []MissionItem
}

// CreateDivision creates a division (admin; audited).
func (s *Service) CreateDivision(ctx context.Context, in DivisionInput) (Division, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Division{}, err
	}
	if err := authz.Require(ctx, authz.ActionDivisionCreate, authz.Resource{}); err != nil {
		return Division{}, err
	}
	var d Division
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		r, err := qq.CreateDivision(ctx, q.CreateDivisionParams{
			TenantID: p.TenantID, Name: in.Name, Vision: ptrText(in.Vision),
		})
		if IsUniqueViolation(err, "divisions_tenant_name_uidx") {
			return errDivisionNameTaken
		}
		if err != nil {
			return err
		}
		x := divisionExtras{}
		if len(in.Missions) > 0 {
			_, ms, err := replaceMissions(ctx, qq, p.TenantID, r.ID, in.Missions, false)
			if err != nil {
				return err
			}
			x.missions = map[uuid.UUID][]Mission{r.ID: ms}
		}
		d = divisionFrom(divisionRow(r), x)
		after := profileFields(audit.Fields{"name": r.Name}, d.Vision)
		after["missions"] = missionsAudit(d.Missions)
		return audit.Record(ctx, tx, audit.Event{
			Action: "division.create", EntityType: audit.EntityDivision, EntityID: r.ID,
			After: after,
		})
	})
	return d, err
}

// profileFields adds vision as length + digest (no free text in audit).
func profileFields(f audit.Fields, vision *string) audit.Fields {
	audit.PutText(f, "vision", vision)
	return f
}

// DivisionPatch is a validated PATCH body. Name nil = unchanged; SetVision
// false = vision unchanged, true = write Vision (nil clears it). Missions
// nil = list unchanged; otherwise the new active list (see replaceMissions);
// MatchText: the list came from the deprecated mission text.
type DivisionPatch struct {
	Name      *string
	SetVision bool
	Vision    *string
	Missions  []MissionItem
	MatchText bool
}

// UpdateDivision changes name (admin) and/or vision and the mission list
// (admin, manager, supervisor of the division) with If-Match, in one
// transaction with one audit event; the division version always increments.
func (s *Service) UpdateDivision(ctx context.Context, id uuid.UUID, version int32, in DivisionPatch) (Division, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Division{}, err
	}
	res := authz.Resource{DivisionID: id}
	if err := authz.Require(ctx, authz.ActionDivisionUpdateProfile, res); err != nil {
		return Division{}, err
	}
	if in.Name != nil {
		if err := authz.Require(ctx, authz.ActionDivisionRename, res); err != nil {
			return Division{}, err
		}
	}
	var d Division
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		// Row lock first: serializes mission list replacements per division.
		lock, err := qq.LockDivision(ctx, q.LockDivisionParams{TenantID: p.TenantID, ID: id})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		if err := CheckVersion(version, lock.Version); err != nil {
			return err
		}
		cur, err := qq.GetDivision(ctx, q.GetDivisionParams{TenantID: p.TenantID, ID: id})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		var msBefore, msAfter []Mission
		if in.Missions != nil {
			if msBefore, msAfter, err = replaceMissions(ctx, qq, p.TenantID, id, in.Missions, in.MatchText); err != nil {
				return err
			}
		}
		r, err := qq.UpdateDivision(ctx, q.UpdateDivisionParams{
			Name: ptrText(in.Name), SetVision: in.SetVision, Vision: ptrText(in.Vision),
			TenantID: p.TenantID, ID: id, Version: version,
		})
		if IsUniqueViolation(err, "divisions_tenant_name_uidx") {
			return errDivisionNameTaken
		}
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrVersionMismatch
		}
		if err != nil {
			return err
		}
		sups, err := supervisorsOf(ctx, qq, p.TenantID, []uuid.UUID{id}, s.currentYear(ctx, p))
		if err != nil {
			return err
		}
		d = divisionFrom(divisionRow(r), sups)
		before := profileFields(audit.Fields{"name": cur.Name, "version": cur.Version}, textPtr(cur.Vision))
		after := profileFields(audit.Fields{"name": r.Name, "version": r.Version}, d.Vision)
		if in.Missions != nil {
			before["missions"], after["missions"] = missionsAudit(msBefore), missionsAudit(msAfter)
		}
		return audit.Record(ctx, tx, audit.Event{
			Action: "division.update", EntityType: audit.EntityDivision, EntityID: id,
			Before: before, After: after,
		})
	})
	return d, err
}

// SetDivisionSupervisors replaces the supervisor set (admin; If-Match on
// the division; bumps the division version; audited).
func (s *Service) SetDivisionSupervisors(ctx context.Context, id uuid.UUID, version int32, userIDs []uuid.UUID) (Division, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Division{}, err
	}
	if err := authz.Require(ctx, authz.ActionDivisionSetSupervisors, authz.Resource{DivisionID: id}); err != nil {
		return Division{}, err
	}
	var d Division
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		lock, err := qq.LockDivision(ctx, q.LockDivisionParams{TenantID: p.TenantID, ID: id})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		if err := CheckVersion(version, lock.Version); err != nil {
			return err
		}
		before, err := qq.DeleteDivisionSupervisors(ctx, q.DeleteDivisionSupervisorsParams{TenantID: p.TenantID, DivisionID: id})
		if err != nil {
			return err
		}
		after := []uuid.UUID{}
		if len(userIDs) > 0 {
			after, err = qq.InsertDivisionSupervisors(ctx, q.InsertDivisionSupervisorsParams{
				DivisionID: id, CreatedBy: p.UserID, TenantID: p.TenantID, UserIds: userIDs,
			})
			if err != nil {
				return err
			}
		}
		if len(after) != len(userIDs) {
			return apperr.New(apperr.ErrValidation, CodeSupervisorRoleRequired,
				"Every supervisor must be an active user with role supervisor.")
		}
		r, err := qq.BumpDivisionVersion(ctx, q.BumpDivisionVersionParams{TenantID: p.TenantID, ID: id})
		if err != nil {
			return err
		}
		sups, err := supervisorsOf(ctx, qq, p.TenantID, []uuid.UUID{id}, s.currentYear(ctx, p))
		if err != nil {
			return err
		}
		d = divisionFrom(divisionRow(r), sups)
		return audit.Record(ctx, tx, audit.Event{
			Action: "division.set_supervisors", EntityType: audit.EntityDivision, EntityID: id,
			Before: audit.Fields{"supervisor_ids": sortedIDs(before), "version": lock.Version},
			After:  audit.Fields{"supervisor_ids": sortedIDs(after), "version": r.Version},
		})
	})
	return d, err
}

func sortedIDs(ids []uuid.UUID) []string {
	out := make([]string, 0, len(ids))
	for _, id := range ids {
		out = append(out, id.String())
	}
	slices.Sort(out)
	return out
}

func convRows[A, B any](in []A, f func(A) B) []B {
	out := make([]B, 0, len(in))
	for _, a := range in {
		out = append(out, f(a))
	}
	return out
}
