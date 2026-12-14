package server_test

import (
	"context"
	"encoding/json/v2"
	"net/http"
	"strconv"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/progress"
	"github.com/palemo/palemo/v2/api/internal/server"
)

// Owner decision 2026-12-13 #2: every aggregate caps each KPI at 120 %
// (progress.AchievementCapPercent) before weighting; the KPI's own
// achievement stays raw. KPI 300 % + KPI 60 % (equal weights) → objective,
// mission summary and dashboard report 90 (not 180), through the Go path
// (GET /objectives/{id}) and every SQL aggregate (list ?risk=, mission
// summary, dashboard overview and division).
func TestAchievementCapInAggregates(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})

	div := f.seedDivision(t, f.tenant, "Sales")
	year := progress.DateOf(time.Now(), progress.Location).Year()
	obj := f.seedObjective(t, f.tenant, div, f.admin, year, "Grow")
	f.db.Seed(t, f.tenant, func(tx pgx.Tx) error {
		_, err := tx.Exec(context.Background(), `INSERT INTO kpis (tenant_id, division_id, objective_id, name, baseline, target, actual, actual_source, weight, position, created_by)
			VALUES ($1, $2, $3, 'Over', 0, 100, 300, 'manual', 50, 0, $4), ($1, $2, $3, 'Under', 0, 100, 60, 'manual', 50, 1, $4)`,
			f.tenant, div, obj, f.admin)
		return err
	})

	get := func(path string, out any) {
		t.Helper()
		w := do(h, req(http.MethodGet, path, f.cookie, ""))
		if w.Code != http.StatusOK {
			t.Fatalf("GET %s = %d %s", path, w.Code, w.Body)
		}
		if err := json.Unmarshal(w.Body.Bytes(), out); err != nil {
			t.Fatal(err)
		}
	}
	near := func(name string, got *float64, want float64) {
		t.Helper()
		if got == nil || *got < want-0.05 || *got > want+0.05 {
			t.Errorf("%s = %v, want %v", name, got, want)
		}
	}
	type achievements struct {
		ObjectiveAchievement *float64 `json:"objective_achievement"`
		KpiAchievement       *float64 `json:"kpi_achievement"`
	}

	var d struct {
		Achievement *float64 `json:"achievement"`
		RiskStatus  string   `json:"risk_status"`
		Kpis        []struct {
			Name        string   `json:"name"`
			Achievement *float64 `json:"achievement"`
		} `json:"kpis"`
	}
	get("/api/v1/objectives/"+obj.String(), &d)
	near("objective achievement", d.Achievement, 90)
	raw := map[string]float64{}
	for _, k := range d.Kpis {
		if k.Achievement != nil {
			raw[k.Name] = *k.Achievement
		}
	}
	if raw["Over"] != 300 || raw["Under"] != 60 {
		t.Errorf("KPI achievements must stay raw, got %v", raw)
	}

	// SQL path of the list (?risk=): the objective has the same (capped) risk.
	found := false
	for _, id := range listIDs(t, do(h, req(http.MethodGet, "/api/v1/objectives?risk="+d.RiskStatus+"&year="+strconv.Itoa(year), f.cookie, ""))) {
		found = found || id == obj.String()
	}
	if !found {
		t.Errorf("objective not listed under ?risk=%s (SQL and Go risk disagree)", d.RiskStatus)
	}

	var ms struct {
		Items []struct {
			Achievement *float64 `json:"achievement"`
		} `json:"items"`
	}
	get("/api/v1/divisions/"+div.String()+"/mission-summary?year="+strconv.Itoa(year), &ms)
	if len(ms.Items) == 0 {
		t.Fatal("mission summary has no items")
	}
	near("mission achievement", ms.Items[0].Achievement, 90)

	var ov struct {
		Divisions []achievements `json:"divisions"`
	}
	get("/api/v1/dashboard/overview?year="+strconv.Itoa(year), &ov)
	if len(ov.Divisions) != 1 {
		t.Fatalf("dashboard divisions = %v", ov.Divisions)
	}
	near("overview objective_achievement", ov.Divisions[0].ObjectiveAchievement, 90)
	near("overview kpi_achievement", ov.Divisions[0].KpiAchievement, 90)

	var dd achievements
	get("/api/v1/dashboard/divisions/"+div.String()+"?year="+strconv.Itoa(year), &dd)
	near("division objective_achievement", dd.ObjectiveAchievement, 90)
	near("division kpi_achievement", dd.KpiAchievement, 90)
}
