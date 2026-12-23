package collab

import (
	"context"
	"errors"
	"slices"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
)

type taskRef = q.CollabTaskRow

func loadTask(ctx context.Context, qq *q.Queries, tenantID, taskID uuid.UUID) (taskRef, error) {
	t, err := qq.CollabTask(ctx, q.CollabTaskParams{TenantID: tenantID, ID: taskID})
	if errors.Is(err, pgx.ErrNoRows) {
		return taskRef{}, apperr.ErrNotFound
	}
	return t, err
}

func callerResource(ctx context.Context, qq *q.Queries, p authz.Principal, t taskRef) (authz.Resource, error) {
	flags, err := qq.CollabCallerTaskFlags(ctx, q.CollabCallerTaskFlagsParams{TenantID: p.TenantID, UserID: p.UserID, Ids: []uuid.UUID{t.ID}})
	if err != nil {
		return authz.Resource{}, err
	}
	res := authz.Resource{DivisionID: t.DivisionID, IsCreator: t.CreatedBy == p.UserID}
	if len(flags) == 1 {
		f := flags[0]
		res.IsAssignee, res.IsPIC, res.IsReviewer, res.IsSubmitter, res.IsDecider = f.IsPic, f.IsPic, f.IsReviewer, f.IsSubmitter, f.IsDecider
	}
	res.IsTeamMember = p.MemberOf(t.DivisionID)
	if t.ProjectID != nil {
		if res.IsTeamMember, err = qq.TaskCallerInProject(ctx, q.TaskCallerInProjectParams{TenantID: p.TenantID,
			ProjectID: *t.ProjectID, UserID: p.UserID}); err != nil {
			return authz.Resource{}, err
		}
	}
	return res, nil
}

func requireTaskRead(ctx context.Context, qq *q.Queries, p authz.Principal, taskID uuid.UUID) (taskRef, authz.Resource, error) {
	t, err := loadTask(ctx, qq, p.TenantID, taskID)
	if err != nil {
		return taskRef{}, authz.Resource{}, err
	}
	res, err := callerResource(ctx, qq, p, t)
	if err != nil {
		return taskRef{}, authz.Resource{}, err
	}
	if err := authz.Require(ctx, authz.ActionTaskRead, res); err != nil {
		return taskRef{}, authz.Resource{}, err
	}
	return t, res, nil
}

func principalFor(tenantID, divisionID uuid.UUID, f q.CollabUserTaskFactsRow) (authz.Principal, authz.Resource) {
	p := authz.Principal{TenantID: tenantID, UserID: f.UserID, TenantRole: authz.TenantRole(f.TenantRole.String),
		Memberships: []authz.Membership{}}
	switch {
	case f.Supervises:
		p.Memberships = append(p.Memberships, authz.Membership{DivisionID: divisionID, Role: authz.DivisionRoleSupervisor})
	case f.DivisionMember:
		p.Memberships = append(p.Memberships, authz.Membership{DivisionID: divisionID, Role: authz.DivisionRoleStaff})
	}
	return p, authz.Resource{DivisionID: divisionID, IsAssignee: f.IsPic, IsPIC: f.IsPic, IsReviewer: f.IsReviewer,
		IsSubmitter: f.IsSubmitter, IsDecider: f.IsDecider}
}

func readersAmong(ctx context.Context, qq *q.Queries, tenantID uuid.UUID, t taskRef, userIDs []uuid.UUID) ([]uuid.UUID, error) {
	if len(userIDs) == 0 {
		return []uuid.UUID{}, nil
	}
	facts, err := qq.CollabUserTaskFacts(ctx, q.CollabUserTaskFactsParams{TenantID: tenantID, UserIds: userIDs,
		DivisionID: t.DivisionID, ProjectID: t.ProjectID, TaskID: t.ID})
	if err != nil {
		return nil, err
	}
	readable := make(map[uuid.UUID]bool, len(facts))
	for _, f := range facts {
		p, res := principalFor(tenantID, t.DivisionID, f)
		res.IsCreator = t.CreatedBy == f.UserID
		readable[f.UserID] = authz.Decide(p, authz.ActionTaskRead, res).Allowed()
	}
	out := make([]uuid.UUID, 0, len(userIDs))
	for _, id := range userIDs {
		if readable[id] && !slices.Contains(out, id) {
			out = append(out, id)
		}
	}
	return out, nil
}

func readableTasks(ctx context.Context, qq *q.Queries, p authz.Principal, ids []uuid.UUID) (map[uuid.UUID]taskRef, error) {
	out := map[uuid.UUID]taskRef{}
	if len(ids) == 0 {
		return out, nil
	}
	ts, err := qq.CollabTasks(ctx, q.CollabTasksParams{TenantID: p.TenantID, Ids: ids})
	if err != nil {
		return nil, err
	}
	flags, err := qq.CollabCallerTaskFlags(ctx, q.CollabCallerTaskFlagsParams{TenantID: p.TenantID, UserID: p.UserID, Ids: ids})
	if err != nil {
		return nil, err
	}
	byID := make(map[uuid.UUID]q.CollabCallerTaskFlagsRow, len(flags))
	for _, f := range flags {
		byID[f.ID] = f
	}
	for _, t := range ts {
		f := byID[t.ID]
		res := authz.Resource{DivisionID: t.DivisionID, IsCreator: t.CreatedBy == p.UserID, IsAssignee: f.IsPic, IsPIC: f.IsPic,
			IsReviewer: f.IsReviewer, IsSubmitter: f.IsSubmitter, IsDecider: f.IsDecider}
		if authz.Decide(p, authz.ActionTaskRead, res).Allowed() {
			out[t.ID] = taskRef(t)
		}
	}
	return out, nil
}
