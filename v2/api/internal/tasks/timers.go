package tasks

import (
	"context"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/audit"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
)

func StopTaskTimers(ctx context.Context, tx pgx.Tx, qq *q.Queries, tenantID, taskID uuid.UUID, reason string) error {
	rs, err := qq.TimeStopForTask(ctx, q.TimeStopForTaskParams{TenantID: tenantID, TaskID: taskID})
	if err != nil {
		return err
	}
	return auditStops(ctx, tx, reason, convRows(rs, func(r q.TimeStopForTaskRow) q.TimeStopForTaskExceptRow { return q.TimeStopForTaskExceptRow(r) }))
}

func StopRemovedAssigneeTimers(ctx context.Context, tx pgx.Tx, qq *q.Queries, tenantID, taskID uuid.UUID, keep []uuid.UUID) error {
	rs, err := qq.TimeStopForTaskExcept(ctx, q.TimeStopForTaskExceptParams{TenantID: tenantID, TaskID: taskID, KeepUserIds: keep})
	if err != nil {
		return err
	}
	return auditStops(ctx, tx, "task_reassigned", rs)
}

func auditStops(ctx context.Context, tx pgx.Tx, reason string, rs []q.TimeStopForTaskExceptRow) error {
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
