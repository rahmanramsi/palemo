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
	"github.com/palemo/palemo/v2/api/internal/tasknum"
)

var errDivisionNameTaken = apperr.New(apperr.ErrConflict, httpx.CodeConflict,
	"A division with this name already exists.")

const CodeTaskPrefixTaken = "task_prefix_taken"

var errTaskPrefixTaken = apperr.New(apperr.ErrConflict, CodeTaskPrefixTaken,
	"Another division uses this task prefix.")

type divisionRow = q.GetDivisionRow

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
		ID: r.ID, Name: r.Name, TaskPrefix: r.TaskPrefix, Vision: textPtr(r.Vision), Missions: ms,
		Supervisors: sups, TeamCount: x.counts[r.ID], MemberCount: x.members[r.ID], ObjectiveCount: x.objectives[r.ID], Version: r.Version, CreatedAt: UTC(r.CreatedAt), UpdatedAt: UTC(r.UpdatedAt),
		ArchivedAt: timePtr(r.ArchivedAt),
	}
}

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
		out.sups[r.DivisionID] = append(out.sups[r.DivisionID], Person{ID: r.UserID, Name: r.DisplayName, TenantRole: r.TenantRole.String})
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

func (s *Service) ListDivisions(ctx context.Context, lq ListQuery, f NameList, archived bool) (Page[Division], error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Page[Division]{}, err
	}
	if err := authz.Require(ctx, authz.ActionDivisionList, authz.Resource{}); err != nil {
		return Page[Division]{}, err
	}
	if archived && !p.IsAdmin() {
		return Page[Division]{}, authz.Decision{Effect: authz.Deny}.Err()
	}
	vis := divisionVisibility{membersOnly: !p.SeesAllDivisions(), viewerID: p.UserID}
	filters := pagination.Filters{"q": f.Q}
	if archived {
		filters["archived"] = "true"
	}
	fh := pagination.FilterHash("divisions:"+f.Sort.Tag(), filters)
	var out Page[Division]
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		resolveBoundaryWithListVisibility := func(id uuid.UUID) ([]string, error) {
			r, err := qq.GetDivision(ctx, q.GetDivisionParams{TenantID: p.TenantID, ID: id})
			if err != nil {
				if errors.Is(err, pgx.ErrNoRows) {
					return nil, pagination.ErrInvalidCursor
				}
				return nil, err
			}
			if vis.membersOnly && !p.MemberOf(r.ID) {
				return nil, pagination.ErrInvalidCursor
			}
			return []string{r.Name}, nil
		}
		fetch := func(after []string, id uuid.UUID, limit int32, backward bool) ([]divisionRow, error) {
			return fetchDivisions(ctx, qq, p.TenantID, vis, f, archived, after, id, limit, backward)
		}
		page, err := pagination.Keyset(lq.Cursor, lq.Limit, fh, nameOrCreatedKey(f.Sort, func(r divisionRow) (string, pgtype.Timestamptz, uuid.UUID) {
			return r.Name, r.CreatedAt, r.ID
		}), resolveBoundaryWithListVisibility, fetch)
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

type divisionVisibility struct {
	membersOnly bool
	viewerID    uuid.UUID
}

func fetchDivisions(ctx context.Context, qq *q.Queries, tenantID uuid.UUID, vis divisionVisibility, f NameList, archived bool, after []string, id uuid.UUID, limit int32, backward bool) ([]divisionRow, error) {
	shape := f.Sort.ShapeOf(after == nil, backward)
	mo, viewer := vis.membersOnly, vis.viewerID
	if f.Sort.Key == SortCreatedAt {
		at, err := pagination.TimeBound(after, shape)
		if err != nil {
			return nil, err
		}
		if shape == pagination.After {
			rs, err := qq.ListDivisionsByCreated(ctx, q.ListDivisionsByCreatedParams{TenantID: tenantID, Q: f.Q, Archived: archived, MembersOnly: mo, ViewerID: viewer, AfterAt: at, AfterID: id, RowLimit: limit})
			return convRows(rs, func(r q.ListDivisionsByCreatedRow) divisionRow { return divisionRow(r) }), err
		}
		rs, err := qq.ListDivisionsByCreatedBefore(ctx, q.ListDivisionsByCreatedBeforeParams{TenantID: tenantID, Q: f.Q, Archived: archived, MembersOnly: mo, ViewerID: viewer, BeforeAt: at, BeforeID: id, RowLimit: limit})
		return convRows(rs, func(r q.ListDivisionsByCreatedBeforeRow) divisionRow { return divisionRow(r) }), err
	}
	name, err := pagination.NameBound(after)
	if err != nil {
		return nil, err
	}
	switch shape {
	case pagination.After:
		rs, err := qq.ListDivisions(ctx, q.ListDivisionsParams{TenantID: tenantID, Q: f.Q, Archived: archived, MembersOnly: mo, ViewerID: viewer, AfterName: name, AfterID: id, RowLimit: limit})
		return convRows(rs, func(r q.ListDivisionsRow) divisionRow { return divisionRow(r) }), err
	case pagination.Before:
		rs, err := qq.ListDivisionsBefore(ctx, q.ListDivisionsBeforeParams{TenantID: tenantID, Q: f.Q, Archived: archived, MembersOnly: mo, ViewerID: viewer, BeforeName: name, BeforeID: id, RowLimit: limit})
		return convRows(rs, func(r q.ListDivisionsBeforeRow) divisionRow { return divisionRow(r) }), err
	default:
		rs, err := qq.ListDivisionsLast(ctx, q.ListDivisionsLastParams{TenantID: tenantID, Q: f.Q, Archived: archived, MembersOnly: mo, ViewerID: viewer, RowLimit: limit})
		return convRows(rs, func(r q.ListDivisionsLastRow) divisionRow { return divisionRow(r) }), err
	}
}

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

type DivisionInput struct {
	Name     string
	Vision   *string
	Missions []MissionItem
}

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
		prefix, err := tasknum.AutoPrefix(ctx, qq, p.TenantID, in.Name)
		if err != nil {
			return err
		}
		r, err := qq.CreateDivision(ctx, q.CreateDivisionParams{
			TenantID: p.TenantID, Name: in.Name, Vision: ptrText(in.Vision), TaskPrefix: prefix,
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
		after := profileFields(audit.Fields{"name": r.Name, "task_prefix": r.TaskPrefix}, d.Vision)
		after["missions"] = missionsAudit(d.Missions)
		return audit.Record(ctx, tx, audit.Event{
			Action: "division.create", EntityType: audit.EntityDivision, EntityID: r.ID,
			After: after,
		})
	})
	return d, err
}

func profileFields(f audit.Fields, vision *string) audit.Fields {
	audit.PutText(f, "vision", vision)
	return f
}

type DivisionPatch struct {
	Name       *string
	TaskPrefix *string
	SetVision  bool
	Vision     *string
	Missions   []MissionItem
	MatchText  bool
}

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
	if in.TaskPrefix != nil {
		if err := authz.Require(ctx, authz.ActionDivisionSetTaskPrefix, res); err != nil {
			return Division{}, err
		}
	}
	var d Division
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		missionReplacementLock, err := qq.LockDivision(ctx, q.LockDivisionParams{TenantID: p.TenantID, ID: id})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		if err := CheckVersion(version, missionReplacementLock.Version); err != nil {
			return err
		}
		if in.TaskPrefix != nil {
			if err := qq.LockDivisionTaskPrefixes(ctx, p.TenantID); err != nil {
				return err
			}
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
			Name: ptrText(in.Name), SetVision: in.SetVision, Vision: ptrText(in.Vision), TaskPrefix: ptrText(in.TaskPrefix),
			TenantID: p.TenantID, ID: id, Version: version,
		})
		if IsUniqueViolation(err, "divisions_tenant_name_uidx") {
			return errDivisionNameTaken
		}
		if IsUniqueViolation(err, "divisions_tenant_task_prefix_key") {
			return errTaskPrefixTaken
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
		before := profileFields(audit.Fields{"name": cur.Name, "task_prefix": cur.TaskPrefix, "version": cur.Version}, textPtr(cur.Vision))
		after := profileFields(audit.Fields{"name": r.Name, "task_prefix": r.TaskPrefix, "version": r.Version}, d.Vision)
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
