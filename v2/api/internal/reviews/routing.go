package reviews

import (
	"slices"
	"uuid"

	"github.com/palemo/palemo/v2/api/internal/authz"
)

// Pool is the reviewer pool of a review (reviews.reviewer_pool, contract
// ReviewerScope). PoolDesignated is stored as 'assigned_reviewers'.
type Pool string

const (
	PoolDesignated          Pool = "assigned_reviewers"
	PoolDivisionSupervisors Pool = "division_supervisors"
	PoolManagers            Pool = "managers"
	PoolAdmins              Pool = "admins"
)

// RoutingInput are the facts the routing needs (loaded by the service at
// submission time). The id lists are the CURRENT active candidates; they may
// be truncated as long as each list holds at least three ids when three or
// more exist (at most two ids are excluded).
type RoutingInput struct {
	AssigneeID          uuid.UUID
	SubmitterID         uuid.UUID
	AssigneeRole        authz.Role
	Designated          []uuid.UUID // objective (via KPI) / project reviewers
	DivisionSupervisors []uuid.UUID // supervisors of the task's division
	Managers            []uuid.UUID
	Admins              []uuid.UUID
}

// Route is the routing decision: the pool and its eligible members after
// exclusion (only Designated members are snapshotted in review_reviewers).
type Route struct {
	Pool      Pool
	Reviewers []uuid.UUID
}

// RouteReview decides who reviews a submission (PLAN Q4). Pure function.
//
//  1. Designated reviewers (objective/project role reviewer) win.
//  2. Otherwise by the assignee's role: staff → supervisors of the task's
//     division; supervisor → all managers; manager → admins; admin → the
//     other admins.
//  3. The assignee and the submitter are excluded from every pool; an empty
//     pool falls through to the next level (supervisors → managers →
//     admins). Nobody left → ok = false (422 no_eligible_reviewer).
func RouteReview(in RoutingInput) (Route, bool) {
	eligible := func(ids []uuid.UUID) []uuid.UUID {
		out := make([]uuid.UUID, 0, len(ids))
		for _, id := range ids {
			if id == uuid.Nil() || id == in.AssigneeID || id == in.SubmitterID || slices.Contains(out, id) {
				continue
			}
			out = append(out, id)
		}
		return out
	}
	if d := eligible(in.Designated); len(d) > 0 {
		return Route{Pool: PoolDesignated, Reviewers: d}, true
	}
	var levels []Pool
	switch in.AssigneeRole {
	case authz.RoleStaff:
		levels = []Pool{PoolDivisionSupervisors, PoolManagers, PoolAdmins}
	case authz.RoleSupervisor:
		levels = []Pool{PoolManagers, PoolAdmins}
	case authz.RoleManager, authz.RoleAdmin:
		levels = []Pool{PoolAdmins}
	default:
		return Route{}, false
	}
	for _, pool := range levels {
		var ids []uuid.UUID
		switch pool {
		case PoolDivisionSupervisors:
			ids = in.DivisionSupervisors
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

// CurrentlyEligible re-checks at decision/read time (§2c G4) whether p may
// decide a review of pool in division (designated: p is in the snapshot;
// the principal is loaded fresh, so role and supervision are current and
// the user is active). Self-review is decided by authz (IsAssignee /
// IsSubmitter), not here.
func CurrentlyEligible(p authz.Principal, pool Pool, division uuid.UUID, inSnapshot bool) bool {
	switch pool {
	case PoolDesignated:
		return inSnapshot
	case PoolDivisionSupervisors:
		return p.Supervises(division)
	case PoolManagers:
		return p.Role == authz.RoleManager
	case PoolAdmins:
		return p.Role == authz.RoleAdmin
	}
	return false
}
