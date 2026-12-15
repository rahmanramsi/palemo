package reviews

import (
	"uuid"

	"github.com/palemo/palemo/v2/api/internal/authz"
)

func Flags(p authz.Principal, r Review, currentAssignee *uuid.UUID) authz.ReviewPermissions {
	if currentAssignee == nil && r.Task != nil {
		currentAssignee = r.Task.AssigneeID
	}
	return authz.ReviewFlags(p, resourceOf(p, r, currentAssignee), r.Status == StatusPending, r.KpiYearClosed)
}
