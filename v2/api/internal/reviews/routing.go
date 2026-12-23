package reviews

import (
	"slices"
	"uuid"

	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/reviewroute"
)

type Pool = reviewroute.Pool

const (
	PoolDesignated  = reviewroute.PoolDesignated
	PoolTask        = reviewroute.PoolTask
	PoolSupervisors = reviewroute.PoolSupervisors
	PoolManagers    = reviewroute.PoolManagers
	PoolAdmins      = reviewroute.PoolAdmins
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
	case PoolSupervisors:
		return p.Supervises(division)
	case PoolManagers:
		return p.IsManager()
	case PoolAdmins:
		return p.IsAdmin()
	}
	return false
}
