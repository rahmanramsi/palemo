package timetracking

import (
	"context"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/api/internal/audit"
	"github.com/palemo/palemo/api/internal/platform/db/q"
)

const (
	ReasonUserDeactivated       = "user_deactivated"
	ReasonDivisionMemberRemoved = "division_member_removed"
)

const sqlRunsTimerInDivision = `
SELECT EXISTS (SELECT 1
               FROM time_entries e
               JOIN tasks t ON t.tenant_id = e.tenant_id AND t.id = e.task_id
               WHERE e.tenant_id = $1 AND e.user_id = $2 AND e.ended_at IS NULL AND t.division_id = $3)`

func StopMemberTimer(ctx context.Context, tx pgx.Tx, tenantID, divisionID, userID uuid.UUID) error {
	var runsHere bool
	if err := tx.QueryRow(ctx, sqlRunsTimerInDivision, tenantID, userID, divisionID).Scan(&runsHere); err != nil || !runsHere {
		return err
	}
	_, err := StopUserTimer(ctx, tx, tenantID, userID, ReasonDivisionMemberRemoved)
	return err
}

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
