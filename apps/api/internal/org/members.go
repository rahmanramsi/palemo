package org

import (
	"context"
	"errors"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/palemo/palemo/api/internal/audit"
	"github.com/palemo/palemo/api/internal/authz"
	"github.com/palemo/palemo/api/internal/platform/apperr"
	"github.com/palemo/palemo/api/internal/platform/db/q"
	"github.com/palemo/palemo/api/internal/platform/intconv"
	"github.com/palemo/palemo/api/internal/platform/pagination"
	"github.com/palemo/palemo/api/internal/reviewroute"
	"github.com/palemo/palemo/api/internal/timetracking"
)

const (
	defaultMemberLimit = 50
	maxMemberLimit     = 100
)

type DivisionMember struct {
	UserID    uuid.UUID
	Name      string
	Role      authz.DivisionRole
	CreatedAt time.Time
	Teams     []TeamRef
}

func memberTeams(ctx context.Context, qq *q.Queries, tenantID, divisionID uuid.UUID, userIDs []uuid.UUID) (map[uuid.UUID][]TeamRef, error) {
	out := make(map[uuid.UUID][]TeamRef, len(userIDs))
	if len(userIDs) == 0 {
		return out, nil
	}
	rows, err := qq.ListPeopleTeamsInDivision(ctx, q.ListPeopleTeamsInDivisionParams{TenantID: tenantID, UserIds: userIDs, DivisionID: divisionID})
	if err != nil {
		return nil, err
	}
	for _, r := range rows {
		out[r.UserID] = append(out[r.UserID], TeamRef{ID: r.TeamID, Name: r.TeamName})
	}
	return out, nil
}

func teamsOrEmpty(ts []TeamRef) []TeamRef {
	if ts == nil {
		return []TeamRef{}
	}
	return ts
}

type MemberPage struct {
	Items      []DivisionMember
	NextCursor *string
}

func (s *Service) ListDivisionMembers(ctx context.Context, divisionID uuid.UUID, cursor *string, limit int) (MemberPage, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return MemberPage{}, err
	}
	if err := authz.Require(ctx, authz.ActionDivisionRead, authz.Resource{DivisionID: divisionID}); err != nil {
		return MemberPage{}, err
	}
	fh := pagination.FilterHash("division_members:"+divisionID.String(), pagination.Filters{})
	cur, err := pagination.Decode(cursor, fh)
	if err != nil {
		return MemberPage{}, err
	}
	if !cur.IsZero() && (cur.Dir != pagination.Next || len(cur.Values) != 1) {
		return MemberPage{}, pagination.ErrInvalidCursor
	}
	if limit < 1 {
		limit = defaultMemberLimit
	}
	limit = min(limit, maxMemberLimit)
	afterName, afterID := "", uuid.Nil()
	if !cur.IsZero() {
		afterName, afterID = cur.Values[0], cur.ID
	}
	var out MemberPage
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if _, err := qq.GetDivision(ctx, q.GetDivisionParams{TenantID: p.TenantID, ID: divisionID}); err != nil {
			return notFoundIfNoRows(err)
		}
		rows, err := qq.ListDivisionMembers(ctx, q.ListDivisionMembersParams{TenantID: p.TenantID, DivisionID: divisionID,
			AfterName: afterName, AfterID: afterID, RowLimit: intconv.SaturateInt32(limit + 1)})
		if err != nil {
			return err
		}
		more := len(rows) > limit
		if more {
			rows = rows[:limit]
		}
		ids := make([]uuid.UUID, 0, len(rows))
		for _, r := range rows {
			ids = append(ids, r.UserID)
		}
		teams, err := memberTeams(ctx, qq, p.TenantID, divisionID, ids)
		if err != nil {
			return err
		}
		out.Items = make([]DivisionMember, 0, len(rows))
		for _, r := range rows {
			out.Items = append(out.Items, DivisionMember{UserID: r.UserID, Name: r.DisplayName,
				Role: authz.DivisionRole(r.Role), CreatedAt: UTC(r.CreatedAt), Teams: teamsOrEmpty(teams[r.UserID])})
		}
		if more {
			last := rows[len(rows)-1]
			c, err := pagination.Encode(pagination.Cursor{Dir: pagination.Next, Values: []string{last.DisplayName}, ID: last.UserID}, fh)
			if err != nil {
				return err
			}
			out.NextCursor = &c
		}
		return nil
	})
	return out, err
}

func lockLiveDivision(ctx context.Context, qq *q.Queries, tenantID, divisionID uuid.UUID) error {
	d, err := qq.LockDivision(ctx, q.LockDivisionParams{TenantID: tenantID, ID: divisionID})
	if err != nil {
		return notFoundIfNoRows(err)
	}
	if d.ArchivedAt.Valid {
		return authz.ErrDivisionArchived("")
	}
	return nil
}

func currentMemberRole(ctx context.Context, qq *q.Queries, tenantID, divisionID, userID uuid.UUID) (authz.DivisionRole, bool, error) {
	m, err := qq.LockDivisionMember(ctx, q.LockDivisionMemberParams{TenantID: tenantID, DivisionID: divisionID, UserID: userID})
	if errors.Is(err, pgx.ErrNoRows) {
		return "", false, nil
	}
	if err != nil {
		return "", false, err
	}
	return authz.DivisionRole(m.Role), true, nil
}

func (s *Service) PutDivisionMember(ctx context.Context, divisionID, userID uuid.UUID, role authz.DivisionRole) (DivisionMember, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return DivisionMember{}, err
	}
	if !role.Valid() {
		v := &apperr.ValidationError{}
		v.Add("role", "not_allowed", "Unknown division role.")
		return DivisionMember{}, v
	}
	if err := s.requireOnDivision(ctx, p, authz.ActionDivisionMemberManage, authz.Resource{DivisionID: divisionID,
		SupervisorChange: role == authz.DivisionRoleSupervisor}); err != nil {
		return DivisionMember{}, err
	}
	var out DivisionMember
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if err := lockLiveDivision(ctx, qq, p.TenantID, divisionID); err != nil {
			return err
		}
		u, err := qq.LockActiveUser(ctx, q.LockActiveUserParams{TenantID: p.TenantID, ID: userID})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		cur, isMember, err := currentMemberRole(ctx, qq, p.TenantID, divisionID, userID)
		if err != nil {
			return err
		}
		if isMember && cur == authz.DivisionRoleSupervisor {
			if err := authz.Require(ctx, authz.ActionDivisionMemberManage, authz.Resource{DivisionID: divisionID, SupervisorChange: true}); err != nil {
				return err
			}
		}
		out = DivisionMember{UserID: u.ID, Name: u.DisplayName, Role: role, Teams: []TeamRef{}}
		if isMember {
			teams, err := memberTeams(ctx, qq, p.TenantID, divisionID, []uuid.UUID{userID})
			if err != nil {
				return err
			}
			out.Teams = teamsOrEmpty(teams[userID])
		}
		switch {
		case !isMember:
			r, err := qq.InsertDivisionMember(ctx, q.InsertDivisionMemberParams{TenantID: p.TenantID, DivisionID: divisionID,
				UserID: userID, Role: string(role), CreatedBy: &p.UserID})
			if err != nil {
				return err
			}
			out.CreatedAt = UTC(r.CreatedAt)
			return audit.Record(ctx, tx, audit.Event{Action: "division.member_add", EntityType: audit.EntityDivision, EntityID: divisionID,
				After: audit.Fields{"user_id": userID.String(), "role": string(role)}})
		case cur == role:
			m, err := qq.GetDivisionMember(ctx, q.GetDivisionMemberParams{TenantID: p.TenantID, DivisionID: divisionID, UserID: userID})
			if err != nil {
				return err
			}
			out.CreatedAt = UTC(m.CreatedAt)
			return nil
		default:
			r, err := qq.UpdateDivisionMemberRole(ctx, q.UpdateDivisionMemberRoleParams{Role: string(role), TenantID: p.TenantID,
				DivisionID: divisionID, UserID: userID})
			if err != nil {
				return err
			}
			out.CreatedAt = UTC(r.CreatedAt)
			return audit.Record(ctx, tx, audit.Event{Action: "division.member_role", EntityType: audit.EntityDivision, EntityID: divisionID,
				Before: audit.Fields{"role": string(cur)},
				After:  audit.Fields{"user_id": userID.String(), "role": string(role)}})
		}
	})
	return out, err
}

func (s *Service) DeleteDivisionMember(ctx context.Context, divisionID, userID uuid.UUID) error {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return err
	}
	if err := s.requireOnDivision(ctx, p, authz.ActionDivisionMemberManage, authz.Resource{DivisionID: divisionID}); err != nil {
		return err
	}
	return s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if err := lockLiveDivision(ctx, qq, p.TenantID, divisionID); err != nil {
			return err
		}
		cur, isMember, err := currentMemberRole(ctx, qq, p.TenantID, divisionID, userID)
		if err != nil || !isMember {
			return err
		}
		if cur == authz.DivisionRoleSupervisor {
			if err := authz.Require(ctx, authz.ActionDivisionMemberManage, authz.Resource{DivisionID: divisionID, SupervisorChange: true}); err != nil {
				return err
			}
		}
		return ReleaseMember(ctx, tx, p.TenantID, divisionID, userID, cur)
	})
}

func actorOf(ctx context.Context) *uuid.UUID {
	if p, ok := authz.PrincipalFrom(ctx); ok {
		return &p.UserID
	}
	return nil
}

type releaseEvent struct {
	kind  string
	field string
	ids   []uuid.UUID
	extra audit.Fields
}

func ReleaseMember(ctx context.Context, tx pgx.Tx, tenantID, divisionID, userID uuid.UUID, role authz.DivisionRole) error {
	qq := q.New(tx)
	pending, err := pendingReviewsOfMember(ctx, qq, tenantID, divisionID, userID, role == authz.DivisionRoleSupervisor)
	if err != nil {
		return err
	}
	if _, err := qq.KeepFormerTaskAssignees(ctx, q.KeepFormerTaskAssigneesParams{RemovedBy: actorOf(ctx), TenantID: tenantID, DivisionID: divisionID, UserID: userID}); err != nil {
		return err
	}
	primary, err := qq.ReleaseTaskPrimaryAssignee(ctx, q.ReleaseTaskPrimaryAssigneeParams{TenantID: tenantID, DivisionID: divisionID, UserID: userID})
	if err != nil {
		return err
	}
	secondary, err := qq.ReleaseTaskSecondaryAssignees(ctx, q.ReleaseTaskSecondaryAssigneesParams{TenantID: tenantID, DivisionID: divisionID, UserID: userID})
	if err != nil {
		return err
	}
	reviewers, err := qq.ReleaseTaskReviewers(ctx, q.ReleaseTaskReviewersParams{TenantID: tenantID, DivisionID: divisionID, UserID: userID})
	if err != nil {
		return err
	}
	if _, err := qq.KeepFormerKpiPics(ctx, q.KeepFormerKpiPicsParams{RemovedBy: actorOf(ctx), TenantID: tenantID, DivisionID: divisionID, UserID: userID}); err != nil {
		return err
	}
	kpiPrimary, err := qq.ReleaseKpiPrimaryPic(ctx, q.ReleaseKpiPrimaryPicParams{TenantID: tenantID, DivisionID: divisionID, UserID: userID})
	if err != nil {
		return err
	}
	kpiSecondary, err := qq.ReleaseKpiSecondaryPics(ctx, q.ReleaseKpiSecondaryPicsParams{TenantID: tenantID, DivisionID: divisionID, UserID: userID})
	if err != nil {
		return err
	}
	teams, err := qq.ReleaseTeamMembers(ctx, q.ReleaseTeamMembersParams{TenantID: tenantID, DivisionID: divisionID, UserID: userID})
	if err != nil {
		return err
	}
	objectives, err := qq.ReleaseObjectivePeople(ctx, q.ReleaseObjectivePeopleParams{TenantID: tenantID, DivisionID: divisionID, UserID: userID})
	if err != nil {
		return err
	}
	projects, err := qq.ReleaseProjectPeople(ctx, q.ReleaseProjectPeopleParams{TenantID: tenantID, DivisionID: divisionID, UserID: userID})
	if err != nil {
		return err
	}
	removed, err := qq.DeleteDivisionMember(ctx, q.DeleteDivisionMemberParams{TenantID: tenantID, DivisionID: divisionID, UserID: userID})
	if err != nil {
		return notFoundIfNoRows(err)
	}
	rerouted, err := rerouteReleased(ctx, qq, tenantID, divisionID, pending)
	if err != nil {
		return err
	}
	if len(teams) > 0 {
		if err := qq.BumpTeamVersions(ctx, q.BumpTeamVersionsParams{TenantID: tenantID, Ids: teams}); err != nil {
			return err
		}
	}
	if err := timetracking.StopMemberTimer(ctx, tx, tenantID, divisionID, userID); err != nil {
		return err
	}
	events := []audit.Event{{Action: "division.member_remove", EntityType: audit.EntityDivision, EntityID: divisionID,
		Before: audit.Fields{"user_id": userID.String(), "role": removed.Role}, After: audit.Fields{}}}
	for _, r := range []releaseEvent{
		{kind: "task_primary_pic", field: "task_ids", ids: idsOf(primary, func(r q.ReleaseTaskPrimaryAssigneeRow) uuid.UUID { return r.ID }),
			extra: audit.Fields{"assignee_ids": promotedOf(primary, func(r q.ReleaseTaskPrimaryAssigneeRow) (uuid.UUID, *uuid.UUID) { return r.ID, r.AssigneeID })}},
		{kind: "task_pic", field: "task_ids", ids: secondary},
		{kind: "task_reviewer", field: "task_ids", ids: reviewers},
		{kind: "kpi_primary_pic", field: "kpi_ids", ids: idsOf(kpiPrimary, func(r q.ReleaseKpiPrimaryPicRow) uuid.UUID { return r.ID }),
			extra: audit.Fields{"pic_ids": promotedOf(kpiPrimary, func(r q.ReleaseKpiPrimaryPicRow) (uuid.UUID, *uuid.UUID) { return r.ID, r.PicID })}},
		{kind: "kpi_pic", field: "kpi_ids", ids: kpiSecondary},
		{kind: "team_member", field: "team_ids", ids: teams},
		{kind: "objective_person", field: "objective_ids", ids: idsOf(objectives, func(r q.ReleaseObjectivePeopleRow) uuid.UUID { return r.ObjectiveID })},
		{kind: "project_person", field: "project_ids", ids: idsOf(projects, func(r q.ReleaseProjectPeopleRow) uuid.UUID { return r.ProjectID })},
		{kind: "review_reroute", field: "review_ids", ids: rerouted},
	} {
		if len(r.ids) == 0 {
			continue
		}
		after := audit.Fields{"user_id": userID.String(), "kind": r.kind, r.field: sortedIDs(r.ids)}
		for k, v := range r.extra {
			after[k] = v
		}
		events = append(events, audit.Event{Action: "division.member_release", EntityType: audit.EntityDivision,
			EntityID: divisionID, Before: audit.Fields{}, After: after})
	}
	return audit.RecordMany(ctx, tx, events)
}

const releaseBatch = 1000

func pendingReviewsOfMember(ctx context.Context, qq *q.Queries, tenantID, divisionID, userID uuid.UUID, wasSupervisor bool) ([]q.ReleasePendingReviewsOfMemberRow, error) {
	var out []q.ReleasePendingReviewsOfMemberRow
	after := q.ReleasePendingReviewsOfMemberParams{TenantID: tenantID, DivisionID: divisionID, UserID: userID,
		WasSupervisor: wasSupervisor, AfterSubmittedAt: pgtype.Timestamptz{InfinityModifier: pgtype.NegativeInfinity, Valid: true}}
	for {
		page, err := qq.ReleasePendingReviewsOfMember(ctx, after)
		if err != nil {
			return nil, err
		}
		out = append(out, page...)
		if len(page) < releaseBatch {
			return out, nil
		}
		last := page[len(page)-1]
		after.AfterSubmittedAt, after.AfterID = last.SubmittedAt, last.ID
	}
}

type reviewPools struct {
	supervisors, managers, admins []uuid.UUID
}

func loadReviewPools(ctx context.Context, qq *q.Queries, tenantID, divisionID uuid.UUID) (reviewPools, error) {
	var p reviewPools
	var err error
	if p.supervisors, err = qq.ReviewDivisionSupervisors(ctx, q.ReviewDivisionSupervisorsParams{TenantID: tenantID, DivisionID: divisionID}); err != nil {
		return p, err
	}
	if p.managers, err = qq.ReviewUsersWithRole(ctx, q.ReviewUsersWithRoleParams{TenantID: tenantID, TenantRole: string(authz.TenantRoleManager)}); err != nil {
		return p, err
	}
	p.admins, err = qq.ReviewUsersWithRole(ctx, q.ReviewUsersWithRoleParams{TenantID: tenantID, TenantRole: string(authz.TenantRoleAdmin)})
	return p, err
}

func rerouteReleased(ctx context.Context, qq *q.Queries, tenantID, divisionID uuid.UUID, pending []q.ReleasePendingReviewsOfMemberRow) ([]uuid.UUID, error) {
	if len(pending) == 0 {
		return nil, nil
	}
	pools, err := loadReviewPools(ctx, qq, tenantID, divisionID)
	if err != nil {
		return nil, err
	}
	var out []uuid.UUID
	for start := 0; start < len(pending); start += releaseBatch {
		changed, err := rerouteBatch(ctx, qq, tenantID, divisionID, pending[start:min(start+releaseBatch, len(pending))], pools)
		if err != nil {
			return nil, err
		}
		out = append(out, changed...)
	}
	return out, nil
}

func rerouteBatch(ctx context.Context, qq *q.Queries, tenantID, divisionID uuid.UUID, pending []q.ReleasePendingReviewsOfMemberRow, pools reviewPools) ([]uuid.UUID, error) {
	taskIDs := make([]uuid.UUID, 0, len(pending))
	reviewOf := make(map[uuid.UUID]q.ReleasePendingReviewsOfMemberRow, len(pending))
	for _, r := range pending {
		taskIDs = append(taskIDs, r.TaskID)
		reviewOf[r.TaskID] = r
	}
	tasks, err := qq.ReleaseRerouteInputs(ctx, q.ReleaseRerouteInputsParams{TenantID: tenantID, DivisionID: divisionID, TaskIds: taskIDs})
	if err != nil {
		return nil, err
	}
	var addReviews, addUsers, poolReviews []uuid.UUID
	var poolValues []string
	for _, t := range tasks {
		rv := reviewOf[t.ID]
		in := reviewroute.Input{SubmitterID: rv.SubmittedBy, PICs: t.PicIds, TaskReviewers: t.ReviewerIds,
			Designated: t.DesignatedIds, Supervisors: pools.supervisors, Managers: pools.managers, Admins: pools.admins}
		if t.AssigneeID != nil {
			in.AssigneeID = *t.AssigneeID
			in.AssigneeTenantRole = authz.TenantRole(t.AssigneeTenantRole.String)
			in.AssigneeDivisionRole = authz.DivisionRole(t.AssigneeDivisionRole.String)
		}
		route, ok := reviewroute.Compute(in)
		if !ok {
			continue
		}
		if route.Pool == reviewroute.PoolDesignated {
			for _, u := range route.Reviewers {
				addReviews = append(addReviews, rv.ID)
				addUsers = append(addUsers, u)
			}
		}
		if reviewroute.Pool(rv.ReviewerPool) != route.Pool {
			poolReviews = append(poolReviews, rv.ID)
			poolValues = append(poolValues, string(route.Pool))
		}
	}
	if len(addReviews) > 0 {
		if err := qq.ReleaseAddReviewReviewers(ctx, q.ReleaseAddReviewReviewersParams{TenantID: tenantID, DivisionID: divisionID,
			ReviewIds: addReviews, UserIds: addUsers}); err != nil {
			return nil, err
		}
	}
	if len(poolReviews) == 0 {
		return nil, nil
	}
	return qq.ReleaseSetReviewPools(ctx, q.ReleaseSetReviewPoolsParams{TenantID: tenantID, DivisionID: divisionID,
		ReviewIds: poolReviews, Pools: poolValues})
}

func idsOf[R any](rows []R, f func(R) uuid.UUID) []uuid.UUID {
	out := make([]uuid.UUID, 0, len(rows))
	for _, r := range rows {
		out = append(out, f(r))
	}
	return out
}

func promotedOf[R any](rows []R, f func(R) (uuid.UUID, *uuid.UUID)) map[string]any {
	out := make(map[string]any, len(rows))
	for _, r := range rows {
		id, next := f(r)
		if next == nil {
			out[id.String()] = nil
			continue
		}
		out[id.String()] = next.String()
	}
	return out
}
