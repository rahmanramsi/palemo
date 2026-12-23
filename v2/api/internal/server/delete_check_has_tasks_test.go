package server_test

import (
	"context"
	"net/http"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"uuid"

	"github.com/palemo/palemo/v2/api/internal/api/gen"
	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/objectives"
	"github.com/palemo/palemo/v2/api/internal/projects"
	"github.com/palemo/palemo/v2/api/internal/server"
)

func TestDeleteCheckHasTasksMatchesDeleteGuard(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	div := f.seedDivision(t, f.tenant, "Delete check")
	objective, rejectedKpi, emptyKpi := uuid.NewV7(), uuid.NewV7(), uuid.NewV7()
	rejectedProject, emptyProject := uuid.NewV7(), uuid.NewV7()
	f.db.Seed(t, f.tenant, func(tx pgx.Tx) error {
		ctx := context.Background()
		if _, err := tx.Exec(ctx, seedMissionSQL, f.tenant, div); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `INSERT INTO objectives (id, tenant_id, division_id, year, name, created_by, mission_id) VALUES ($1, $2, $3, $4, 'O', $5, `+firstMissionSQL+`)`,
			objective, f.tenant, div, time.Now().Year(), f.admin); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `INSERT INTO kpis (id, tenant_id, division_id, objective_id, name, baseline, target, actual_source, weight, created_by)
			VALUES ($1, $2, $3, $4, 'KR', 0, 100, 'tasks_done_percent', 50, $5), ($6, $2, $3, $4, 'KE', 0, 100, 'tasks_done_percent', 50, $5)`,
			rejectedKpi, f.tenant, div, objective, f.admin, emptyKpi); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `INSERT INTO projects (id, tenant_id, division_id, name, start_date, finish_date, created_by)
			VALUES ($1, $2, $3, 'PR', current_date - 30, current_date + 30, $4), ($5, $2, $3, 'PE', current_date - 30, current_date + 30, $4)`,
			rejectedProject, f.tenant, div, f.admin, emptyProject); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `INSERT INTO tasks (id, tenant_id, division_id, kpi_id, project_id, title, status, created_by, number)
			VALUES ($1, $2, $3, $4, NULL, 'T', 'rejected', $6, (('x' || substr(md5(random()::text), 1, 13))::bit(52)::bigint + 1)),
			       ($7, $2, $3, NULL, $5, 'T', 'rejected', $6, (('x' || substr(md5(random()::text), 1, 13))::bit(52)::bigint + 1))`,
			uuid.NewV7(), f.tenant, div, rejectedKpi, rejectedProject, f.admin, uuid.NewV7())
		return err
	})

	project := func(id uuid.UUID) gen.ProjectDetail {
		return getJSON[gen.ProjectDetail](t, h, f.cookie, "/api/v1/projects/"+id.String())
	}
	kpi := func(id uuid.UUID) gen.Kpi { return getJSON[gen.Kpi](t, h, f.cookie, "/api/v1/kpis/"+id.String()) }

	if p := project(rejectedProject); !p.HasTasks || p.TasksTotal != 0 {
		t.Errorf("rejected-only project: has_tasks %v tasks_total %d; want true and 0", p.HasTasks, p.TasksTotal)
	}
	if p := project(emptyProject); p.HasTasks {
		t.Errorf("empty project: has_tasks true; want false")
	}
	if k := kpi(rejectedKpi); k.HasTasks == nil || !*k.HasTasks || k.TasksTotal != 0 {
		t.Errorf("rejected-only kpi: has_tasks %v tasks_total %d; want true and 0", k.HasTasks, k.TasksTotal)
	}
	if k := kpi(emptyKpi); k.HasTasks == nil || *k.HasTasks {
		t.Errorf("empty kpi: has_tasks %v; want false", k.HasTasks)
	}

	problemOf(t, do(h, req(http.MethodDelete, "/api/v1/projects/"+rejectedProject.String(), f.cookie, "")),
		http.StatusConflict, projects.CodeProjectHasTasks)
	problemOf(t, do(h, req(http.MethodDelete, "/api/v1/kpis/"+rejectedKpi.String(), f.cookie, "")),
		http.StatusConflict, objectives.CodeKpiHasTasks)
	mustStatus(t, do(h, req(http.MethodDelete, "/api/v1/projects/"+emptyProject.String(), f.cookie, "")), http.StatusNoContent)
	mustStatus(t, do(h, req(http.MethodDelete, "/api/v1/kpis/"+emptyKpi.String(), f.cookie, "")), http.StatusNoContent)
}
