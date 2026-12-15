package jobs_test

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/palemo/palemo/v2/api/internal/ecopa/maintenance"
	"github.com/palemo/palemo/v2/api/internal/platform/jobs"
	"github.com/palemo/palemo/v2/api/internal/platform/testdb"
)

func TestInsertOnlyClientEnqueuesUniquePerPeriodAndRunningClientStopsGracefully(t *testing.T) {
	if _, _, err := jobs.Enqueue(context.Background(), nil, nil, maintenance.CleanupArgs{}, nil); !errors.Is(err, jobs.ErrUnavailable) {
		t.Fatalf("nil client: %v", err)
	}
	d := testdb.New(t)
	ctx := context.Background()

	insertOnlyReg := jobs.NewRegistry()
	maintenance.Register(insertOnlyReg, maintenance.Deps{Pool: d.App})
	c, err := jobs.Start(ctx, d.App, insertOnlyReg, jobs.Options{Run: false})
	if err != nil || insertOnlyReg.Running() {
		t.Fatalf("insert-only start: %v", err)
	}
	if _, ins, err := jobs.Enqueue(ctx, c, nil, maintenance.AuditPurgeArgs{}, nil); err != nil || !ins {
		t.Fatalf("enqueue: %v %v", ins, err)
	}
	if _, ins, err := jobs.Enqueue(ctx, c, nil, maintenance.AuditPurgeArgs{}, nil); err != nil || ins {
		t.Fatalf("duplicate in the same period was inserted: %v %v", ins, err)
	}

	runningReg := jobs.NewRegistry()
	maintenance.Register(runningReg, maintenance.Deps{Pool: d.App})
	c2, err := jobs.Start(ctx, d.App, runningReg, jobs.Options{Run: true, MaxWorkers: 2})
	if err != nil || !runningReg.Running() {
		t.Fatalf("start: %v", err)
	}
	stopCtx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	if err := jobs.Stop(stopCtx, c2, runningReg.Running()); err != nil {
		t.Fatalf("stop: %v", err)
	}
}
