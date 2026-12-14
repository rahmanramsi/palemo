package timetracking

import (
	"context"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/audit"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
)

// ReasonProjectClosed is the audited reason of timers stopped because their
// task's project was completed or cancelled.
const ReasonProjectClosed = "project_closed"

// StopProjectTimers closes every running time entry on the tasks of a
// project that is being closed, in the caller's transaction, at the DB clock
// (capped at 12 h like auto-close). Each stop is audited as a system action
// (time_entry.system_stop) with the reason, like tasks.StopTaskTimers. It
// returns the number of entries stopped (bounded: one running entry per user).
func StopProjectTimers(ctx context.Context, tx pgx.Tx, qq *q.Queries, tenantID, projectID uuid.UUID, reason string) (int, error) {
	pid := projectID
	rs, err := qq.TimeStopForProject(ctx, q.TimeStopForProjectParams{TenantID: tenantID, ProjectID: &pid})
	if err != nil {
		return 0, err
	}
	for _, r := range rs {
		after := audit.Fields{"ended_at": r.EndedAt.Time.UTC().Format(time.RFC3339Nano), "auto_closed": r.AutoClosed,
			"duration_seconds": int64(r.EndedAt.Time.Sub(r.StartedAt.Time) / time.Second), "reason": reason,
			"task_id": r.TaskID.String(), "project_id": projectID.String()}
		if err := audit.Record(ctx, tx, audit.Event{Action: "time_entry.system_stop", EntityType: audit.EntityTimeEntry,
			EntityID: r.ID, System: true, Before: audit.Fields{"ended_at": nil, "auto_closed": false}, After: after}); err != nil {
			return 0, err
		}
	}
	return len(rs), nil
}
