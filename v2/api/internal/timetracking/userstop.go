package timetracking

import (
	"context"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/audit"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
)

// ReasonUserDeactivated is the audited reason of a timer stopped because its
// owner was deactivated (admin updateUser) or lost access through Ecopa
// (access revoked, identity disabled or deleted).
const ReasonUserDeactivated = "user_deactivated"

// StopUserTimer closes the user's running time entry, if any, in the
// caller's tenant transaction at the DB clock (capped at 12 h like
// auto-close), audited as a system action (time_entry.system_stop) with the
// reason. A disabled user can no longer stop it, and the lazy auto-close only
// runs for its owner, so without this the entry would stay open. ctx must
// carry the tenant (audit). Returns the number of entries stopped (0 or 1).
func StopUserTimer(ctx context.Context, tx pgx.Tx, tenantID, userID uuid.UUID, reason string) (int, error) {
	rs, err := q.New(tx).TimeStopForUser(ctx, q.TimeStopForUserParams{TenantID: tenantID, UserID: userID})
	if err != nil {
		return 0, err
	}
	for _, r := range rs {
		after := audit.Fields{"ended_at": r.EndedAt.Time.UTC().Format(time.RFC3339Nano), "auto_closed": r.AutoClosed,
			"duration_seconds": int64(r.EndedAt.Time.Sub(r.StartedAt.Time) / time.Second), "reason": reason,
			"task_id": r.TaskID.String(), "user_id": r.UserID.String()}
		if err := audit.Record(ctx, tx, audit.Event{Action: "time_entry.system_stop", EntityType: audit.EntityTimeEntry,
			EntityID: r.ID, System: true, Before: audit.Fields{"ended_at": nil, "auto_closed": false}, After: after}); err != nil {
			return 0, err
		}
	}
	return len(rs), nil
}
