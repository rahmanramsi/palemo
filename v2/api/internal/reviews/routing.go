package reviews

import (
	"slices"
	"uuid"

	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/reviewroute"
)

type Pool = reviewroute.Pool

const (
	PoolDesignated          = reviewroute.PoolDesignated
	PoolTask                = reviewroute.PoolTask
	PoolDivisionSupervisors = reviewroute.PoolDivisionSupervisors
	PoolManagers            = reviewroute.PoolManagers
	PoolAdmins              = reviewroute.PoolAdmins
)

type RoutingInput = reviewroute.Input

type Route = reviewroute.Route

func RouteReview(in RoutingInput) (Route, bool) { return reviewroute.Compute(in) }

func CurrentlyEligible(p authz.Principal, pool Pool, division uuid.UUID, inSnapshot bool, taskReviewers, pics []uuid.UUID) bool {
	switch pool {
	case PoolDesignated:
		return inSnapshot
	case PoolTask:
		return slices.Contains(taskReviewers, p.UserID) && !slices.Contains(pics, p.UserID)
	case PoolDivisionSupervisors:
		return p.Supervises(division)
	case PoolManagers:
		return p.Role == authz.RoleManager
	case PoolAdmins:
		return p.Role == authz.RoleAdmin
	}
	return false
}
