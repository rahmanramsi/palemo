package server_test

import (
	"context"
	"encoding/json/v2"
	"math"
	"net/http"
	"strconv"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"uuid"

	"github.com/palemo/palemo/v2/api/internal/api/gen"
	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/server"
)

type progressSeed struct {
	objective, kpi, project, rejectedOnly uuid.UUID
	kpiTodo, projectTodo                  []uuid.UUID
}

func (f *fixture) seedProgressWork(t *testing.T, division uuid.UUID) progressSeed {
	t.Helper()
	s := progressSeed{objective: uuid.NewV7(), kpi: uuid.NewV7(), project: uuid.NewV7(), rejectedOnly: uuid.NewV7()}
	year := time.Now().Year()
	const insertTask = `INSERT INTO tasks (id, tenant_id, division_id, kpi_id, project_id, title, status, completed_at, created_by, number)
		VALUES ($1, $2, $3, $4, $5, 'T', $6::text, CASE WHEN $6::text = 'done' THEN now() END, $7, (('x' || substr(md5(random()::text), 1, 13))::bit(52)::bigint + 1))`
	f.db.Seed(t, f.tenant, func(tx pgx.Tx) error {
		ctx := context.Background()
		if _, err := tx.Exec(ctx, seedMissionSQL, f.tenant, division); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `INSERT INTO objectives (id, tenant_id, division_id, year, name, created_by, mission_id) VALUES ($1, $2, $3, $4, 'O', $5, `+firstMissionSQL+`)`,
			s.objective, f.tenant, division, year, f.admin); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `INSERT INTO kpis (id, tenant_id, division_id, objective_id, name, baseline, target, actual_source, weight, created_by)
			VALUES ($1, $2, $3, $4, 'K', 0, 100, 'tasks_done_percent', 100, $5)`, s.kpi, f.tenant, division, s.objective, f.admin); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `INSERT INTO projects (id, tenant_id, division_id, name, start_date, finish_date, created_by)
			VALUES ($1, $2, $3, 'P', current_date - 90, current_date + 10, $4), ($5, $2, $3, 'R', current_date - 30, current_date + 30, $4)`,
			s.project, f.tenant, division, f.admin, s.rejectedOnly); err != nil {
			return err
		}
		add := func(kpi, project *uuid.UUID, status string) (uuid.UUID, error) {
			id := uuid.NewV7()
			_, err := tx.Exec(ctx, insertTask, id, f.tenant, division, kpi, project, status, f.admin)
			return id, err
		}
		for i := range 5 {
			status := "done"
			if i >= 2 {
				status = "todo"
			}
			kid, err := add(&s.kpi, nil, status)
			if err != nil {
				return err
			}
			pid, err := add(nil, &s.project, status)
			if err != nil {
				return err
			}
			if status == "todo" {
				s.kpiTodo = append(s.kpiTodo, kid)
				s.projectTodo = append(s.projectTodo, pid)
			}
		}
		for range 2 {
			if _, err := add(nil, &s.rejectedOnly, "rejected"); err != nil {
				return err
			}
		}
		return nil
	})
	return s
}

func getJSON[T any](t *testing.T, h http.Handler, cookie, path string) T {
	t.Helper()
	w := do(h, req(http.MethodGet, path, cookie, ""))
	if w.Code != http.StatusOK {
		t.Fatalf("GET %s = %d %s", path, w.Code, w.Body)
	}
	var v T
	if err := json.Unmarshal(w.Body.Bytes(), &v); err != nil {
		t.Fatalf("GET %s: %v", path, err)
	}
	return v
}

func near(a, b, tol float64) bool { return math.Abs(a-b) <= tol }

func nullableNum[T ~float64](t *testing.T, what string, v interface {
	Get() (T, error)
}) float64 {
	t.Helper()
	x, err := v.Get()
	if err != nil {
		t.Fatalf("%s is null", what)
	}
	return float64(x)
}

func TestProgressLeavesRejectedOutOfNumeratorAndDenominator(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	div := f.seedDivision(t, f.tenant, "Progress")
	s := f.seedProgressWork(t, div)
	year := time.Now().Year()

	kpi := func() gen.Kpi { return getJSON[gen.Kpi](t, h, f.cookie, "/api/v1/kpis/"+s.kpi.String()) }
	project := func(id uuid.UUID) gen.ProjectDetail {
		return getJSON[gen.ProjectDetail](t, h, f.cookie, "/api/v1/projects/"+id.String())
	}

	before := kpi()
	if before.TasksTotal != 5 || before.TasksDone != 2 || !near(nullableNum[float64](t, "kpi actual", before.Actual), 40, 1e-9) {
		t.Fatalf("before: kpi tasks %d/%d actual %v; want 2/5 = 40", before.TasksDone, before.TasksTotal, before.Actual)
	}
	if p := project(s.project); p.TasksTotal != 5 || p.TasksDone != 2 || !near(p.Progress, 40, 1e-9) {
		t.Fatalf("before: project tasks %d/%d progress %v; want 2/5 = 40", p.TasksDone, p.TasksTotal, p.Progress)
	}

	f.db.Seed(t, f.tenant, func(tx pgx.Tx) error {
		_, err := tx.Exec(context.Background(), `UPDATE tasks SET status = 'rejected' WHERE tenant_id = $1 AND id = ANY($2)`,
			f.tenant, []uuid.UUID{s.kpiTodo[0], s.kpiTodo[1], s.projectTodo[0], s.projectTodo[1]})
		return err
	})

	const want = 200.0 / 3
	after := kpi()
	if after.TasksTotal != 3 || after.TasksDone != 2 || !near(nullableNum[float64](t, "kpi actual", after.Actual), want, 1e-9) {
		t.Fatalf("after: kpi tasks %d/%d actual %v; want 2/3", after.TasksDone, after.TasksTotal, after.Actual)
	}
	kpiAch := nullableNum[float64](t, "kpi achievement", after.Achievement)
	if !near(kpiAch, want, 0.05) {
		t.Errorf("after: kpi achievement %v; want %v", kpiAch, want)
	}
	p := project(s.project)
	if p.TasksTotal != 3 || p.TasksDone != 2 || !near(p.Progress, want, 1e-9) {
		t.Errorf("after: project tasks %d/%d progress %v; want 2/3", p.TasksDone, p.TasksTotal, p.Progress)
	}
	if r := project(s.rejectedOnly); r.TasksTotal != 0 || r.TasksDone != 0 || r.Progress != 0 {
		t.Errorf("rejected-only project: tasks %d/%d progress %v; want 0/0 and 0%%", r.TasksDone, r.TasksTotal, r.Progress)
	}

	t.Run("kpi lists agree", func(t *testing.T) {
		check := func(path string, items []gen.Kpi) {
			if len(items) != 1 || items[0].TasksTotal != 3 || items[0].TasksDone != 2 ||
				!near(nullableNum[float64](t, path+" actual", items[0].Actual), want, 1e-9) {
				t.Errorf("%s = %+v; want one KPI 2/3", path, items)
			}
		}
		across := "/api/v1/kpis?division_id=" + div.String()
		var items []gen.Kpi
		for _, it := range getJSON[gen.KpiWithObjectiveList](t, h, f.cookie, across).Items {
			items = append(items, it.Kpi)
		}
		check(across, items)
		perObjective := "/api/v1/objectives/" + s.objective.String() + "/kpis"
		check(perObjective, getJSON[gen.KpiList](t, h, f.cookie, perObjective).Items)
	})

	t.Run("objective, mission and dashboard agree", func(t *testing.T) {
		o := getJSON[gen.ObjectiveDetail](t, h, f.cookie, "/api/v1/objectives/"+s.objective.String())
		if v := nullableNum[float64](t, "objective achievement", o.Achievement); !near(v, kpiAch, 0.05) {
			t.Errorf("objective achievement %v; want %v", v, kpiAch)
		}
		ol := getJSON[gen.ObjectiveList](t, h, f.cookie, "/api/v1/objectives?division_id="+div.String()+"&year="+strconv.Itoa(year))
		if len(ol.Items) != 1 || !near(nullableNum[float64](t, "objective list achievement", ol.Items[0].Achievement), kpiAch, 0.05) {
			t.Errorf("objective list = %+v; want achievement %v", ol.Items, kpiAch)
		}
		ms := getJSON[gen.MissionSummary](t, h, f.cookie, "/api/v1/divisions/"+div.String()+"/mission-summary?year="+strconv.Itoa(year))
		if len(ms.Items) != 1 || !near(nullableNum[float64](t, "mission achievement", ms.Items[0].Achievement), kpiAch, 0.05) {
			t.Errorf("mission summary = %+v; want achievement %v", ms.Items, kpiAch)
		}
		d := getJSON[gen.DashboardDivision](t, h, f.cookie, "/api/v1/dashboard/divisions/"+div.String())
		if v := nullableNum[gen.AchievementPercent](t, "dashboard kpi achievement", d.KpiAchievement); !near(v, kpiAch, 0.05) {
			t.Errorf("dashboard kpi_achievement %v; want %v", v, kpiAch)
		}
		if v := nullableNum[gen.AchievementPercent](t, "dashboard objective achievement", d.ObjectiveAchievement); !near(v, kpiAch, 0.05) {
			t.Errorf("dashboard objective_achievement %v; want %v", v, kpiAch)
		}
		got := map[uuid.UUID]gen.DashboardProjectItem{}
		for _, it := range d.TopProjects {
			got[it.Id] = it
		}
		if it, ok := got[s.project]; !ok || it.TaskCount != 3 || it.DoneCount != 2 ||
			!near(nullableNum[gen.AchievementPercent](t, "dashboard project progress", it.Progress), p.Progress, 0.05) {
			t.Errorf("dashboard top project P = %+v (present %v); want 2/3 and progress %v", it, ok, p.Progress)
		}
		if it, ok := got[s.rejectedOnly]; !ok || it.TaskCount != 0 || it.DoneCount != 0 ||
			nullableNum[gen.AchievementPercent](t, "dashboard rejected-only progress", it.Progress) != 0 {
			t.Errorf("dashboard top project R = %+v (present %v); want 0/0 and 0%%", it, ok)
		}
	})

	t.Run("project list agrees", func(t *testing.T) {
		w := do(h, req(http.MethodGet, "/api/v1/projects?division_id="+div.String(), f.cookie, ""))
		if w.Code != http.StatusOK {
			t.Fatalf("list projects = %d %s", w.Code, w.Body)
		}
		var l struct {
			Items []struct {
				ID         uuid.UUID `json:"id"`
				TasksTotal int32     `json:"tasks_total"`
				TasksDone  int32     `json:"tasks_done"`
				Progress   float64   `json:"progress"`
			} `json:"items"`
		}
		if err := json.Unmarshal(w.Body.Bytes(), &l); err != nil {
			t.Fatal(err)
		}
		seen := 0
		for _, it := range l.Items {
			switch it.ID {
			case s.project:
				seen++
				if it.TasksTotal != 3 || it.TasksDone != 2 || !near(it.Progress, p.Progress, 1e-9) {
					t.Errorf("list P = %+v; want 2/3 progress %v", it, p.Progress)
				}
			case s.rejectedOnly:
				seen++
				if it.TasksTotal != 0 || it.Progress != 0 {
					t.Errorf("list R = %+v; want 0 tasks, 0%%", it)
				}
			}
		}
		if seen != 2 {
			t.Errorf("list saw %d of 2 projects", seen)
		}
	})
}
