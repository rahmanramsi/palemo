package tasks

import (
	"context"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/audit"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
)

// StopTaskTimers closes every running time entry on a task when tracking it
// is no longer allowed (approved/rejected, reassigned, deleted), in the
// caller's transaction, at the DB clock (capped at 12 h like auto-close),
// audited as a system action with the reason.
func StopTaskTimers(ctx context.Context, tx pgx.Tx, qq *q.Queries, tenantID, taskID uuid.UUID, reason string) error {
	rs, err := qq.TimeStopForTask(ctx, q.TimeStopForTaskParams{TenantID: tenantID, TaskID: taskID})
	if err != nil {
		return err
	}
	for _, r := range rs {
		after := audit.Fields{"ended_at": r.EndedAt.Time.UTC().Format(time.RFC3339Nano), "auto_closed": r.AutoClosed,
			"duration_seconds": int64(r.EndedAt.Time.Sub(r.StartedAt.Time) / time.Second), "reason": reason}
		if err := audit.Record(ctx, tx, audit.Event{Action: "time_entry.system_stop", EntityType: audit.EntityTimeEntry,
			EntityID: r.ID, System: true, Before: audit.Fields{"ended_at": nil, "auto_closed": false}, After: after}); err != nil {
			return err
		}
	}
	return nil
}
