package reviews

import (
	"uuid"

	"github.com/palemo/palemo/v2/api/internal/authz"
)

// Flags is the display-only ReviewPermissions of r for p: the same
// authz.Resource decideReview checks (current eligibility, own work by the
// snapshot or current assignee, submitter) and the pending state. Pure, no
// query. currentAssignee is the task's current assignee (r.Task.AssigneeID
// for queue/get reads; the task's assignee for a history), nil if unknown.
func Flags(p authz.Principal, r Review, currentAssignee *uuid.UUID) authz.ReviewPermissions {
	if currentAssignee == nil && r.Task != nil {
		currentAssignee = r.Task.AssigneeID
	}
	return authz.ReviewFlags(p, resourceOf(p, r, currentAssignee), r.Status == StatusPending, r.KpiYearClosed)
}
