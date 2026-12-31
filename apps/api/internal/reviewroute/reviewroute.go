package reviewroute

import (
	"context"
	"errors"
	"slices"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/api/internal/authz"
	"github.com/palemo/palemo/api/internal/platform/db/q"
)

type Pool string

const (
	PoolDesignated  Pool = "assigned_reviewers"
	PoolTask        Pool = "task_reviewers"
	PoolSupervisors Pool = "supervisors"
	PoolManagers    Pool = "managers"
	PoolAdmins      Pool = "admins"
)

const (
	SourceTask        = "task"
	SourceProject     = "project"
	SourceObjective   = "objective"
	SourceSupervisors = "supervisors"
	SourceManagers    = "managers"
	SourceAdmins      = "admins"
)

const (
	MaxAssignees = 10
	MaxReviewers = 5
)

type Input struct {
	AssigneeID           uuid.UUID
	PICs                 []uuid.UUID
	SubmitterID          uuid.UUID
	AssigneeTenantRole   authz.TenantRole
	AssigneeDivisionRole authz.DivisionRole
	TaskReviewers        []uuid.UUID
	Designated           []uuid.UUID
	Supervisors          []uuid.UUID
	Managers             []uuid.UUID
	Admins               []uuid.UUID
}

func Levels(tenantRole authz.TenantRole, divisionRole authz.DivisionRole) []Pool {
	switch {
	case tenantRole == authz.TenantRoleAdmin || tenantRole == authz.TenantRoleManager:
		return []Pool{PoolAdmins}
	case divisionRole == authz.DivisionRoleSupervisor:
		return []Pool{PoolManagers, PoolAdmins}
	}
	return []Pool{PoolSupervisors, PoolManagers, PoolAdmins}
}

func RolePool(p authz.Principal) Pool {
	switch {
	case p.IsManager():
		return PoolManagers
	case p.IsAdmin():
		return PoolAdmins
	}
	return ""
}

type Route struct {
	Pool      Pool
	Reviewers []uuid.UUID
}

func Compute(in Input) (Route, bool) {
	eligible := func(ids []uuid.UUID) []uuid.UUID {
		out := make([]uuid.UUID, 0, len(ids))
		for _, id := range ids {
			if id == uuid.Nil() || id == in.AssigneeID || id == in.SubmitterID || slices.Contains(in.PICs, id) || slices.Contains(out, id) {
				continue
			}
			out = append(out, id)
		}
		return out
	}
	if d := eligible(in.TaskReviewers); len(d) > 0 {
		return Route{Pool: PoolTask, Reviewers: d}, true
	}
	if d := eligible(in.Designated); len(d) > 0 {
		return Route{Pool: PoolDesignated, Reviewers: d}, true
	}
	for _, pool := range Levels(in.AssigneeTenantRole, in.AssigneeDivisionRole) {
		var ids []uuid.UUID
		switch pool {
		case PoolSupervisors:
			ids = in.Supervisors
		case PoolManagers:
			ids = in.Managers
		default:
			ids = in.Admins
		}
		if e := eligible(ids); len(e) > 0 {
			return Route{Pool: pool, Reviewers: e}, true
		}
	}
	return Route{}, false
}

type Task struct {
	ID                   uuid.UUID
	DivisionID           uuid.UUID
	KpiID                *uuid.UUID
	ProjectID            *uuid.UUID
	AssigneeID           *uuid.UUID
	AssigneeTenantRole   string
	AssigneeDivisionRole string
}

func Source(r Route, t Task) string {
	switch r.Pool {
	case PoolTask:
		return SourceTask
	case PoolDesignated:
		if t.KpiID != nil {
			return SourceObjective
		}
		return SourceProject
	case PoolSupervisors:
		return SourceSupervisors
	case PoolManagers:
		return SourceManagers
	}
	return SourceAdmins
}

func Load(ctx context.Context, qq *q.Queries, tenantID uuid.UUID, t Task, submitter uuid.UUID) (Route, bool, error) {
	in := Input{SubmitterID: submitter}
	if t.AssigneeID != nil {
		in.AssigneeID = *t.AssigneeID
		in.AssigneeTenantRole = authz.TenantRole(t.AssigneeTenantRole)
		in.AssigneeDivisionRole = authz.DivisionRole(t.AssigneeDivisionRole)
	}
	var err error
	if in.PICs, err = qq.TaskAssigneeIDs(ctx, q.TaskAssigneeIDsParams{TenantID: tenantID, ID: t.ID}); err != nil {
		return Route{}, false, err
	}
	if in.TaskReviewers, err = qq.TaskReviewerIDs(ctx, q.TaskReviewerIDsParams{TenantID: tenantID, TaskID: t.ID}); err != nil {
		return Route{}, false, err
	}
	if t.KpiID != nil || t.ProjectID != nil {
		if in.Designated, err = qq.ReviewDesignatedReviewers(ctx, q.ReviewDesignatedReviewersParams{
			TenantID: tenantID, KpiID: t.KpiID, ProjectID: t.ProjectID}); err != nil {
			return Route{}, false, err
		}
	}
	if in.Supervisors, err = qq.ReviewDivisionSupervisors(ctx, q.ReviewDivisionSupervisorsParams{
		TenantID: tenantID, DivisionID: t.DivisionID}); err != nil {
		return Route{}, false, err
	}
	if in.Managers, err = qq.ReviewUsersWithRole(ctx, q.ReviewUsersWithRoleParams{TenantID: tenantID, TenantRole: string(authz.TenantRoleManager)}); err != nil {
		return Route{}, false, err
	}
	if in.Admins, err = qq.ReviewUsersWithRole(ctx, q.ReviewUsersWithRoleParams{TenantID: tenantID, TenantRole: string(authz.TenantRoleAdmin)}); err != nil {
		return Route{}, false, err
	}
	r, ok := Compute(in)
	return r, ok, nil
}

func Reroute(ctx context.Context, qq *q.Queries, tenantID uuid.UUID, t Task) (bool, Pool, Pool, error) {
	pending, err := qq.PendingReviewForTask(ctx, q.PendingReviewForTaskParams{TenantID: tenantID, TaskID: t.ID})
	if err != nil {
		return false, "", "", ignoreNoRows(err)
	}
	r, ok, err := Load(ctx, qq, tenantID, t, pending.SubmittedBy)
	if err != nil || !ok {
		return false, "", "", err
	}
	if r.Pool == PoolDesignated {
		if err := qq.InsertReviewReviewersMissing(ctx, q.InsertReviewReviewersMissingParams{TenantID: tenantID,
			ReviewID: pending.ID, UserIds: r.Reviewers}); err != nil {
			return false, "", "", err
		}
	}
	if Pool(pending.ReviewerPool) == r.Pool {
		return false, r.Pool, r.Pool, nil
	}
	if _, err := qq.SetPendingReviewPool(ctx, q.SetPendingReviewPoolParams{TenantID: tenantID, ID: pending.ID,
		ReviewerPool: string(r.Pool)}); err != nil {
		return false, "", "", err
	}
	return true, Pool(pending.ReviewerPool), r.Pool, nil
}

func ignoreNoRows(err error) error {
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	return err
}

func Contains(ids []uuid.UUID, id uuid.UUID) bool { return slices.Contains(ids, id) }
