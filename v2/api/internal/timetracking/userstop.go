package timetracking

import (
	"context"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/audit"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
)

const ReasonUserDeactivated = "user_deactivated"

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
