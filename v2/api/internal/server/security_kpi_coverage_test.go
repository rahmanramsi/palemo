package server_test

import (
	"net/http"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/server"
)

// Package 5 R2/R3: the objective achievement covers only the MEASURED
// SCORED KPIs (weights renormalised; the 120 % cap stays); monitoring KPIs
// (tracking_only or no target) are not_measured, excluded from weights and
// every aggregate, and counted in RiskCounts.monitoring. Checked on the Go
// path (GET /objectives/{id}) and the SQL aggregates (?risk= list, mission
// summary, dashboard).
func TestKpiCoverageAndMonitoring(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	deps := f.deps()
	deps.Now = func() time.Time { return checkinClock }
	h := f.handler(t, handlers.New(deps), server.Options{})

	div := f.seedDivision(t, f.tenant, "Sales")
	obj := f.seedObjective(t, f.tenant, div, f.admin, 2027, "Grow")
	a, b, c, d := uuid.NewV7(), uuid.NewV7(), uuid.NewV7(), uuid.NewV7()
	f.exec(t, f.tenant, `INSERT INTO kpis (id, tenant_id, division_id, objective_id, name, baseline, target, actual, actual_source,
			tracking_only, weight, position, created_by) VALUES
		($1, $5, $6, $7, 'Measured', 0, 100, 80, 'manual', false, 50, 0, $8),
		($2, $5, $6, $7, 'Unmeasured', 0, 100, NULL, 'manual', false, 50, 1, $8),
		($3, $5, $6, $7, 'Tracked', 0, 100, 500, 'manual', true, 100, 2, $8),
		($4, $5, $6, $7, 'No target', NULL, NULL, 7, 'manual', false, 100, 3, $8)`,
		a, b, c, d, f.tenant, div, obj, f.admin)

	type objectiveJSON struct {
		Achievement      *float64 `json:"achievement"`
		RiskStatus       string   `json:"risk_status"`
		MeasuredKpiCount int      `json:"measured_kpi_count"`
		ScoredKpiCount   int      `json:"scored_kpi_count"`
		MeasuredWeight   int      `json:"measured_weight"`
		Kpis             []struct {
			ID         string   `json:"id"`
			Monitoring bool     `json:"monitoring"`
			RiskStatus string   `json:"risk_status"`
			Target     float64  `json:"target"`
			TargetVal  *float64 `json:"target_value"`
		} `json:"kpis"`
	}
	get := func(path string) []byte {
		t.Helper()
		w := do(h, req(http.MethodGet, path, f.cookie, ""))
		if w.Code != http.StatusOK {
			t.Fatalf("GET %s = %d %s", path, w.Code, w.Body)
		}
		return w.Body.Bytes()
	}
	o := jsonOf[objectiveJSON](t, get("/api/v1/objectives/"+obj.String()))
	// R2: only "Measured" counts (80), not (80 + 0)/2 = 40 and not the
	// tracking-only 500 % (capped 120).
	if o.Achievement == nil || *o.Achievement != 80 || o.MeasuredKpiCount != 1 || o.ScoredKpiCount != 2 || o.MeasuredWeight != 50 {
		t.Fatalf("objective coverage = %+v", o)
	}
	for _, k := range o.Kpis {
		mon := k.ID == c.String() || k.ID == d.String()
		if k.Monitoring != mon || (mon && k.RiskStatus != "not_measured") {
			t.Errorf("KPI %s monitoring=%v risk=%s", k.ID, k.Monitoring, k.RiskStatus)
		}
		if k.ID == d.String() && (k.TargetVal != nil || k.Target != 0) {
			t.Errorf("no-target KPI: target %v target_value %v", k.Target, k.TargetVal)
		}
	}
	// SQL path (?risk=) classifies the objective the same way.
	if ids := listIDs(t, do(h, req(http.MethodGet, "/api/v1/objectives?year=2027&risk="+o.RiskStatus, f.cookie, ""))); !slices.Contains(ids, obj.String()) {
		t.Errorf("objective missing under ?risk=%s (SQL and Go disagree)", o.RiskStatus)
	}
	ms := jsonOf[struct {
		Items []struct {
			Achievement      *float64 `json:"achievement"`
			MeasuredKpiCount int      `json:"measured_kpi_count"`
			ScoredKpiCount   int      `json:"scored_kpi_count"`
		} `json:"items"`
	}](t, get("/api/v1/divisions/"+div.String()+"/mission-summary?year=2027"))
	if len(ms.Items) == 0 || ms.Items[0].Achievement == nil || *ms.Items[0].Achievement != 80 ||
		ms.Items[0].MeasuredKpiCount != 1 || ms.Items[0].ScoredKpiCount != 2 {
		t.Errorf("mission summary = %+v", ms.Items)
	}
	type counts struct {
		NotMeasured int `json:"not_measured"`
		Monitoring  int `json:"monitoring"`
		Total       int `json:"total"`
	}
	dd := jsonOf[struct {
		ObjectiveAchievement *float64 `json:"objective_achievement"`
		KpiAchievement       *float64 `json:"kpi_achievement"`
		Kpis                 counts   `json:"kpis"`
		ScoredKpiCount       int      `json:"scored_kpi_count"`
		MeasuredKpiCount     int      `json:"measured_kpi_count"`
	}](t, get("/api/v1/dashboard/divisions/"+div.String()+"?year=2027"))
	if dd.ObjectiveAchievement == nil || *dd.ObjectiveAchievement != 80 || dd.KpiAchievement == nil || *dd.KpiAchievement != 80 ||
		dd.Kpis.Monitoring != 2 || dd.Kpis.NotMeasured != 3 || dd.Kpis.Total != 4 || dd.ScoredKpiCount != 2 || dd.MeasuredKpiCount != 1 {
		t.Errorf("dashboard division = %+v", dd)
	}
	ov := jsonOf[struct {
		Totals struct {
			Kpis counts `json:"kpis"`
		} `json:"totals"`
	}](t, get("/api/v1/dashboard/overview?year=2027"))
	if ov.Totals.Kpis.Monitoring != 2 {
		t.Errorf("overview totals = %+v", ov.Totals)
	}

	// R3 weights: monitoring KPIs may not be listed; the scored ones total 100.
	oe := etagOf(t, do(h, req(http.MethodGet, "/api/v1/objectives/"+obj.String(), f.cookie, "")))
	problemOf(t, do(h, withIfMatch(http.MethodPut, "/api/v1/objectives/"+obj.String()+"/kpi-weights", f.cookie,
		`{"weights":[{"kpi_id":"`+a.String()+`","weight":50},{"kpi_id":"`+b.String()+`","weight":40},{"kpi_id":"`+c.String()+`","weight":10}]}`, oe)),
		http.StatusUnprocessableEntity, "kpi_weights_incomplete")
	if w := do(h, withIfMatch(http.MethodPut, "/api/v1/objectives/"+obj.String()+"/kpi-weights", f.cookie,
		`{"weights":[{"kpi_id":"`+a.String()+`","weight":60},{"kpi_id":"`+b.String()+`","weight":40}]}`, oe)); w.Code != http.StatusOK {
		t.Fatalf("scored weights = %d %s", w.Code, w.Body)
	}
	weights := func() map[string]int {
		out := map[string]int{}
		for _, id := range []uuid.UUID{a, b} {
			out[id.String()] = f.countRows(t, f.tenant, `SELECT weight FROM kpis WHERE id = $1`, id)
		}
		return out
	}
	// Creating a monitoring KPI (no target) leaves the scored weights.
	w := do(h, idemReq(http.MethodPost, "/api/v1/objectives/"+obj.String()+"/kpis", f.cookie,
		`{"name":"Trend","unit":"%","direction":"higher_is_better","actual_source":"checkins","definition":"Rata-rata bulanan"}`))
	if w.Code != http.StatusCreated {
		t.Fatalf("create monitoring KPI = %d %s", w.Code, w.Body)
	}
	created := jsonOf[struct {
		ID          string `json:"id"`
		Monitoring  bool   `json:"monitoring"`
		Aggregation string `json:"aggregation"`
		Frequency   string `json:"frequency"`
		Periods     []any  `json:"periods"`
	}](t, w.Body.Bytes())
	if !created.Monitoring || created.Aggregation != "average" || created.Frequency != "monthly" || len(created.Periods) != 12 {
		t.Fatalf("created = %+v (R10: %% → average)", created)
	}
	if got := weights(); got[a.String()] != 60 || got[b.String()] != 40 {
		t.Fatalf("weights changed by a monitoring KPI: %v", got)
	}
	// Giving it a target makes it scored: equal split over the 3 scored KPIs.
	ke := etagOf(t, do(h, req(http.MethodGet, "/api/v1/kpis/"+created.ID, f.cookie, "")))
	if w := do(h, withIfMatch(http.MethodPatch, "/api/v1/kpis/"+created.ID, f.cookie, `{"target":50}`, ke)); w.Code != http.StatusOK {
		t.Fatalf("set target = %d %s", w.Code, w.Body)
	}
	if got := weights(); got[a.String()] != 34 || got[b.String()] != 33 {
		t.Fatalf("weights after monitoring → scored = %v, want 34/33/33", got)
	}
	// A scored check-in sum KPI starts every year at 0: a non-zero baseline
	// is rejected (create and PATCH); tracking-only or average is fine.
	pr := problemOf(t, do(h, idemReq(http.MethodPost, "/api/v1/objectives/"+obj.String()+"/kpis", f.cookie,
		`{"name":"Leads","unit":"leads","direction":"higher_is_better","actual_source":"checkins","baseline":100,"target":120}`)),
		http.StatusUnprocessableEntity, httpx.CodeValidation)
	if len(pr.Errors) != 1 || pr.Errors[0].Field != "baseline" || pr.Errors[0].Code != "kpi_sum_baseline_not_zero" {
		t.Fatalf("sum baseline errors = %+v", pr.Errors)
	}
	for _, body := range []string{
		`{"name":"Leads avg","unit":"leads","direction":"higher_is_better","actual_source":"checkins","aggregation":"average","baseline":100,"target":120}`,
		`{"name":"Leads watch","unit":"leads","direction":"higher_is_better","actual_source":"checkins","tracking_only":true,"baseline":100,"target":120}`,
	} {
		w := do(h, idemReq(http.MethodPost, "/api/v1/objectives/"+obj.String()+"/kpis", f.cookie, body))
		if w.Code != http.StatusCreated {
			t.Fatalf("%s = %d %s", body, w.Code, w.Body)
		}
		k := jsonOf[struct {
			ID      string `json:"id"`
			Version int    `json:"version"`
		}](t, w.Body.Bytes())
		if strings.Contains(body, "average") {
			pr := problemOf(t, do(h, withIfMatch(http.MethodPatch, "/api/v1/kpis/"+k.ID, f.cookie, `{"aggregation":"sum"}`, strconv.Itoa(k.Version))),
				http.StatusUnprocessableEntity, httpx.CodeValidation)
			if len(pr.Errors) != 1 || pr.Errors[0].Code != "kpi_sum_baseline_not_zero" {
				t.Fatalf("PATCH sum errors = %+v", pr.Errors)
			}
		}
		if w := do(h, withIfMatch(http.MethodDelete, "/api/v1/kpis/"+k.ID, f.cookie, "", strconv.Itoa(k.Version))); w.Code != http.StatusNoContent {
			t.Fatalf("delete %s = %d %s", k.ID, w.Code, w.Body)
		}
	}
}

// Package 5 R1: a check-in KPI with sum aggregation compares its achievement
// with the stepped expected line (completed periods ÷ periods); average
// compares with the target (100 %). Same result in Go (GET) and SQL (?risk=).
func TestKpiCheckinExpectedLine(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	deps := f.deps()
	deps.Now = func() time.Time { return checkinClock } // 2027-07-28: 6 of 12 months completed
	h := f.handler(t, handlers.New(deps), server.Options{})

	div := f.seedDivision(t, f.tenant, "Sales")
	obj := f.seedObjective(t, f.tenant, div, f.admin, 2027, "Grow")
	sum := f.seedCheckinKPI(t, f.tenant, div, obj, f.admin, nil) // target 120, sum, monthly
	avg := uuid.NewV7()
	f.exec(t, f.tenant, `INSERT INTO kpis (id, tenant_id, division_id, objective_id, name, baseline, target, actual_source,
			frequency, aggregation, unit, weight, position, created_by)
		VALUES ($1, $2, $3, $4, 'Satisfaction', NULL, 100, 'checkins', 'monthly', 'average', '%', 50, 1, $5)`, avg, f.tenant, div, obj, f.admin)
	for m := 1; m <= 6; m++ {
		for _, k := range []struct {
			id uuid.UUID
			v  int
		}{{sum, 10}, {avg, 80}} {
			f.exec(t, f.tenant, `INSERT INTO kpi_checkins (tenant_id, kpi_id, period_start, value, created_by, updated_by)
				VALUES ($1, $2, make_date(2027, $3, 1), $4, $5, $5)`, f.tenant, k.id, m, k.v, f.admin)
		}
	}
	k := jsonOf[kpiJSON](t, do(h, req(http.MethodGet, "/api/v1/kpis/"+sum.String(), f.cookie, "")).Body.Bytes())
	// 60 of 120 = 50 % vs stepped 50 % → on track (year elapsed ~57 % would not matter).
	if k.Actual == nil || *k.Actual != 60 || k.Achievement == nil || *k.Achievement != 50 || k.RiskStatus != "on_track" {
		t.Fatalf("sum KPI = %+v", k)
	}
	if len(k.Periods) != 12 || *k.Periods[0].Expected != 10 || *k.Periods[5].Expected != 60 || *k.Periods[11].Expected != 120 ||
		!k.Periods[5].Completed || k.Periods[6].Completed || *k.Periods[5].ActualToDate != 60 || k.Periods[6].ActualToDate == nil {
		t.Fatalf("sum KPI periods = %+v", k.Periods)
	}
	ka := jsonOf[kpiJSON](t, do(h, req(http.MethodGet, "/api/v1/kpis/"+avg.String(), f.cookie, "")).Body.Bytes())
	if ka.Actual == nil || *ka.Actual != 80 || ka.RiskStatus != "at_risk" || *ka.Periods[3].Expected != 100 {
		t.Fatalf("average KPI = %+v", ka)
	}
	for risk, id := range map[string]uuid.UUID{"on_track": sum, "at_risk": avg} {
		ids := kpiListIDs(t, do(h, req(http.MethodGet, "/api/v1/kpis?year=2027&risk="+risk+"&objective_id="+obj.String(), f.cookie, "")))
		if len(ids) != 1 || ids[0] != id.String() {
			t.Errorf("?risk=%s = %v, want [%s] (SQL and Go disagree)", risk, ids, id)
		}
	}
}
