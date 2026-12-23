package server_test

import (
	"context"
	"testing"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/api/gen"
	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/server"
)

func TestKPIWithOnlyRejectedTasksHasNoActual(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	div := f.seedDivision(t, f.tenant, "Rejected only")
	s := f.seedProgressWork(t, div)
	f.db.Seed(t, f.tenant, func(tx pgx.Tx) error {
		_, err := tx.Exec(context.Background(), `UPDATE tasks SET status = 'rejected', completed_at = NULL WHERE tenant_id = $1 AND kpi_id = $2`,
			f.tenant, s.kpi)
		return err
	})
	k := getJSON[gen.Kpi](t, h, f.cookie, "/api/v1/kpis/"+s.kpi.String())
	if k.TasksTotal != 0 || k.TasksDone != 0 {
		t.Fatalf("kpi tasks %d/%d; want 0/0", k.TasksDone, k.TasksTotal)
	}
	if k.Actual.IsSpecified() && !k.Actual.IsNull() {
		t.Fatalf("kpi actual %v; want null", k.Actual)
	}
	if k.Achievement.IsSpecified() && !k.Achievement.IsNull() {
		t.Fatalf("kpi achievement %v; want null", k.Achievement)
	}
}
