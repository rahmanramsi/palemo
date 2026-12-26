package server_test

import (
	"context"
	"encoding/json/v2"
	"fmt"
	"net/http"
	"strconv"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/api/gen"
	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/progress"
	"github.com/palemo/palemo/v2/api/internal/server"
)

type scoreProject struct {
	status            string
	finish, completed string
	deleted           bool
}

func (f *fixture) seedScoreProject(t *testing.T, tenant, division, by uuid.UUID, p scoreProject) uuid.UUID {
	t.Helper()
	id := uuid.NewV7()
	f.db.Seed(t, tenant, func(tx pgx.Tx) error {
		_, err := tx.Exec(context.Background(), `INSERT INTO projects (id, tenant_id, division_id, name, status, start_date, finish_date, completed_at, deleted_at, created_by)
			VALUES ($1, $2, $3, 'Score project', $4, DATE '2020-01-01', $5::date, nullif($6, '')::timestamptz, CASE WHEN $7 THEN now() END, $8)`,
			id, tenant, division, p.status, p.finish, p.completed, p.deleted, by)
		return err
	})
	f.finishDateChosenBefore(t, tenant, id)
	return id
}

func (f *fixture) finishDateChosenBefore(t *testing.T, tenant, project uuid.UUID) {
	t.Helper()
	f.db.Seed(t, tenant, func(tx pgx.Tx) error {
		ctx := context.Background()
		if _, err := tx.Exec(ctx, `ALTER TABLE projects DISABLE TRIGGER projects_track_finish_date`); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `UPDATE projects SET finish_date_set_on = DATE '2020-01-01' WHERE tenant_id = $1 AND id = $2`, tenant, project); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `ALTER TABLE projects ENABLE TRIGGER projects_track_finish_date`)
		return err
	})
}

func (f *fixture) seedMeasuredObjective(t *testing.T, tenant, division, by uuid.UUID, year int, achievement float64) {
	t.Helper()
	objective := f.seedObjective(t, tenant, division, by, year, "Measured")
	kpi := uuid.NewV7()
	f.db.Seed(t, tenant, func(tx pgx.Tx) error {
		ctx := context.Background()
		if _, err := tx.Exec(ctx, `INSERT INTO kpis (id, tenant_id, division_id, objective_id, name, baseline, target, actual_source, frequency, aggregation, weight, created_by)
			VALUES ($1, $2, $3, $4, 'Yearly', 0, 100, 'checkins', 'yearly', 'latest', 100, $5)`, kpi, tenant, division, objective, by); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `INSERT INTO kpi_checkins (tenant_id, kpi_id, period_start, value, created_by, updated_by) VALUES ($1, $2, make_date($3, 1, 1), $4, $5, $5)`,
			tenant, kpi, year, achievement, by)
		return err
	})
}

func scoreOverview(t *testing.T, h http.Handler, cookie string, year int) map[string]gen.DashboardDivisionSummary {
	t.Helper()
	w := do(h, req(http.MethodGet, "/api/v1/dashboard/overview?year="+strconv.Itoa(year), cookie, ""))
	if w.Code != http.StatusOK {
		t.Fatalf("overview = %d %s", w.Code, w.Body)
	}
	var o gen.DashboardOverview
	if err := json.Unmarshal(w.Body.Bytes(), &o); err != nil {
		t.Fatal(err)
	}
	out := map[string]gen.DashboardDivisionSummary{}
	for _, d := range o.Divisions {
		out[d.Division.Name] = d
	}
	return out
}

func wantScore(t *testing.T, got gen.DashboardDivisionSummary, score *float64, points float64, onTime, counted int32) {
	t.Helper()
	name := got.Division.Name
	if score == nil != got.Score.IsNull() {
		t.Errorf("%s: score null = %v, want %v", name, got.Score.IsNull(), score == nil)
	} else if score != nil && got.Score.MustGet() != *score {
		t.Errorf("%s: score = %v, want %v", name, got.Score.MustGet(), *score)
	}
	if got.ProjectPoints != points || got.ProjectsOnTime != onTime || got.ProjectsCounted != counted {
		t.Errorf("%s: points %v, on time %d of %d; want %v, %d of %d", name, got.ProjectPoints, got.ProjectsOnTime,
			got.ProjectsCounted, points, onTime, counted)
	}
}

func TestDivisionScoreOverview(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	const year = 2025
	ops, fin, biz := f.seedDivision(t, f.tenant, "Operations"), f.seedDivision(t, f.tenant, "Finance"), f.seedDivision(t, f.tenant, "Business")
	f.seedMeasuredObjective(t, f.tenant, ops, f.admin, year, 71)
	f.seedMeasuredObjective(t, f.tenant, fin, f.admin, year, 300)
	for _, p := range []scoreProject{
		{status: "completed", finish: "2025-06-30", completed: "2025-06-30T16:59:59Z"},
		{status: "completed", finish: "2025-06-30", completed: "2025-06-30T17:00:00Z"},
		{status: "completed", finish: "2025-12-31", completed: "2025-12-31T16:59:59Z"},
		{status: "active", finish: "2025-03-01"},
		{status: "cancelled", finish: "2025-03-01"},
		{status: "completed", finish: "2024-12-31", completed: "2025-01-02T03:00:00Z"},
		{status: "completed", finish: "2025-05-01", completed: "2025-04-01T03:00:00Z", deleted: true},
	} {
		f.seedScoreProject(t, f.tenant, ops, f.admin, p)
	}
	f.seedScoreProject(t, f.tenant, fin, f.admin, scoreProject{status: "completed", finish: "2025-05-01", completed: "2025-04-01T03:00:00Z"})
	f.seedScoreProject(t, f.tenant, biz, f.admin, scoreProject{status: "completed", finish: "2025-05-01", completed: "2025-04-01T03:00:00Z"})

	other := f.db.SeedTenant(t, "Other")
	otherAdmin := f.addUser(t, other, "admin@other.test", "admin")
	otherDiv := f.seedDivision(t, other, "Secret")
	f.seedMeasuredObjective(t, other, otherDiv, otherAdmin, year, 50)
	f.seedScoreProject(t, other, otherDiv, otherAdmin, scoreProject{status: "active", finish: "2025-05-01"})

	sup := f.addUser(t, f.tenant, "sup@example.test", "supervisor")
	f.seedSupervisor(t, f.tenant, ops, sup, f.admin)
	staff := f.addUser(t, f.tenant, "staff@example.test", "staff")
	f.addMember(t, f.tenant, ops, staff, "staff")
	manager := f.addUser(t, f.tenant, "mgr@example.test", "manager")

	v := func(x float64) *float64 { return &x }
	for role, cookie := range map[string]string{"admin": f.cookie, "manager": f.login(t, manager)} {
		o := scoreOverview(t, h, cookie, year)
		if len(o) != 3 {
			t.Errorf("%s sees %d divisions, want 3", role, len(o))
		}
		wantScore(t, o["Operations"], v(81), 10, 2, 4)
		wantScore(t, o["Finance"], v(140), 20, 1, 1)
		wantScore(t, o["Business"], nil, 20, 1, 1)
	}
	supervised := scoreOverview(t, h, f.login(t, sup), year)
	if len(supervised) != 1 {
		t.Errorf("supervisor sees %d divisions, want 1", len(supervised))
	}
	wantScore(t, supervised["Operations"], v(81), 10, 2, 4)
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/dashboard/overview", f.login(t, staff), "")), http.StatusForbidden, authz.CodeForbidden)

	secret := scoreOverview(t, h, f.loginIn(t, other, otherAdmin), year)
	if len(secret) != 1 {
		t.Errorf("other tenant sees %d divisions, want 1", len(secret))
	}
	wantScore(t, secret["Secret"], v(50), 0, 0, 1)

	wantScore(t, scoreOverview(t, h, f.cookie, 2024)["Operations"], nil, 0, 0, 1)
	wantScore(t, scoreOverview(t, h, f.cookie, 2030)["Operations"], nil, 0, 0, 0)
}

func TestMovedFinishDateKeepsCountingAsLate(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	div := f.seedDivision(t, f.tenant, "Ops")
	today := progress.DateOf(time.Now(), progress.Location)
	at := func(days int) string { return today.AddDate(0, 0, days).Format(time.DateOnly) }
	patch := func(id uuid.UUID, version int, body string) gen.ProjectDetail {
		t.Helper()
		w := do(h, withIfMatch(http.MethodPatch, "/api/v1/projects/"+id.String(), f.cookie, body, strconv.Itoa(version)))
		if w.Code != http.StatusOK {
			t.Fatalf("PATCH %s = %d %s", body, w.Code, w.Body)
		}
		return jsonOf[gen.ProjectDetail](t, w.Body.Bytes())
	}
	finish := func(date string) string { return fmt.Sprintf(`{"finish_date":%q}`, date) }
	passed := func(id uuid.UUID) string {
		t.Helper()
		var got *time.Time
		f.db.Seed(t, f.tenant, func(tx pgx.Tx) error {
			return tx.QueryRow(context.Background(), `SELECT passed_finish_date FROM projects WHERE id = $1`, id).Scan(&got)
		})
		if got == nil {
			return ""
		}
		return got.Format(time.DateOnly)
	}
	seed := func(days int) uuid.UUID {
		return f.seedScoreProject(t, f.tenant, div, f.admin, scoreProject{status: "active", finish: at(days)})
	}

	t.Run("moved before it passed", func(t *testing.T) {
		id := seed(0)
		if p := patch(id, 1, finish(at(30))); p.FinishDatePassed || passed(id) != "" {
			t.Errorf("passed = %v %q, want none", p.FinishDatePassed, passed(id))
		}
	})
	t.Run("moved after it passed, then undone and moved again", func(t *testing.T) {
		id := seed(-1)
		if p := patch(id, 1, finish(at(30))); !p.FinishDatePassed {
			t.Error("finish_date_passed = false after the move")
		}
		patch(id, 2, finish(at(-1)))
		patch(id, 3, finish(at(60)))
		if got := passed(id); got != at(-1) {
			t.Errorf("passed date = %q, want %q", got, at(-1))
		}
	})
	t.Run("moved while reopening", func(t *testing.T) {
		id := f.seedScoreProject(t, f.tenant, div, f.admin, scoreProject{status: "cancelled", finish: at(-5)})
		patch(id, 1, fmt.Sprintf(`{"status":"active","finish_date":%q}`, at(30)))
		if got := passed(id); got != at(-5) {
			t.Errorf("passed date = %q, want %q", got, at(-5))
		}
	})
	t.Run("past date chosen by mistake and corrected the same day", func(t *testing.T) {
		id := seed(20)
		if p := patch(id, 1, finish(at(-3))); p.FinishDatePassed {
			t.Error("finish_date_passed = true on the day the past date was chosen")
		}
		patch(id, 2, finish(at(20)))
		if got := passed(id); got != "" {
			t.Errorf("passed date = %q, want none", got)
		}
	})
	t.Run("past date corrected a day later", func(t *testing.T) {
		id := seed(20)
		patch(id, 1, finish(at(-3)))
		f.finishDateChosenBefore(t, f.tenant, id)
		patch(id, 2, finish(at(20)))
		if got := passed(id); got != at(-3) {
			t.Errorf("passed date = %q, want %q", got, at(-3))
		}
	})
	t.Run("direct update cannot clear or forge the stored date", func(t *testing.T) {
		id := seed(-1)
		patch(id, 1, finish(at(30)))
		f.db.Seed(t, f.tenant, func(tx pgx.Tx) error {
			_, err := tx.Exec(context.Background(), `UPDATE projects SET passed_finish_date = NULL, finish_date_set_on = DATE '2000-01-01' WHERE id = $1`, id)
			return err
		})
		if got := passed(id); got != at(-1) {
			t.Errorf("passed date = %q, want %q", got, at(-1))
		}
	})
}

func TestFinishDatePassesInTheOrganizationTimeZone(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	west, err := time.LoadLocation("Pacific/Pago_Pago")
	if err != nil {
		t.Fatal(err)
	}
	todayInTheWest := progress.DateOf(time.Now(), west)
	for zone, wantPassed := range map[string]bool{"Pacific/Pago_Pago": false, "Pacific/Kiritimati": true} {
		tenant := f.db.SeedTenant(t, zone)
		f.db.Seed(t, tenant, func(tx pgx.Tx) error {
			_, err := tx.Exec(context.Background(), `UPDATE tenants SET timezone = $2 WHERE id = $1`, tenant, zone)
			return err
		})
		admin := f.addUser(t, tenant, "admin@zone.test", "admin")
		div := f.seedDivision(t, tenant, "Zone")
		id := f.seedScoreProject(t, tenant, div, admin, scoreProject{status: "active", finish: todayInTheWest.Format(time.DateOnly)})
		w := do(h, withIfMatch(http.MethodPatch, "/api/v1/projects/"+id.String(), f.loginIn(t, tenant, admin),
			fmt.Sprintf(`{"finish_date":%q}`, todayInTheWest.AddDate(0, 1, 0).Format(time.DateOnly)), "1"))
		if w.Code != http.StatusOK {
			t.Fatalf("%s: PATCH = %d %s", zone, w.Code, w.Body)
		}
		if p := jsonOf[gen.ProjectDetail](t, w.Body.Bytes()); p.FinishDatePassed != wantPassed {
			t.Errorf("%s: finish_date_passed = %v, want %v", zone, p.FinishDatePassed, wantPassed)
		}
	}
}
