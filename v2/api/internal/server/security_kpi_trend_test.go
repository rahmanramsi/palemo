package server_test

import (
	"net/http"
	"strconv"
	"testing"
	"time"
	"uuid"

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/progress"
	"github.com/palemo/palemo/v2/api/internal/server"
)

type periodJSON struct {
	Start string `json:"start"`
	Label string `json:"label"`
}

type trendJSON struct {
	LastPeriod     periodJSON  `json:"last_period"`
	LastValue      float64     `json:"last_value"`
	PreviousPeriod *periodJSON `json:"previous_period"`
	PreviousValue  *float64    `json:"previous_value"`
	Delta          *float64    `json:"delta"`
	Improving      *bool       `json:"improving"`
}

// trendFields is the part of Kpi / KpiSummary this test reads. The pointer
// members must be present in the JSON (always sent, null when empty):
// presence is checked through the raw map.
type trendFields struct {
	ID                string      `json:"id"`
	Trend             *trendJSON  `json:"trend"`
	LastCheckinPeriod *periodJSON `json:"last_checkin_period"`
}

// KPI trend (api-gaps-5 #1/#2) on every KPI surface — GET /kpis/{id},
// GET /kpis (list), GET /objectives/{id} (KpiSummary cards) — and the check-in
// activity (#3) with period and before/after values on the KPI and the
// objective activity. A lower_is_better check-in KPI: a drop is an
// improvement; a gap period is skipped; a non check-in KPI has null trend.
func TestKpiTrendAndCheckinActivity(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	deps := f.deps()
	deps.Now = func() time.Time { return checkinClock }
	h := f.handler(t, handlers.New(deps), server.Options{})

	div := f.seedDivision(t, f.tenant, "Support")
	obj := f.seedObjective(t, f.tenant, div, f.admin, 2027, "Faster support")
	kpi := uuid.NewV7()
	f.exec(t, f.tenant, `INSERT INTO kpis (id, tenant_id, division_id, objective_id, name, baseline, target, direction,
		actual_source, frequency, aggregation, weight, created_by)
		VALUES ($1, $2, $3, $4, 'Response hours', 10, 2, 'lower_is_better', 'checkins', 'monthly', 'average', 50, $5)`,
		kpi, f.tenant, div, obj, f.admin)
	manual := f.seedKPI(t, f.tenant, div, obj, f.admin, nil)
	f.exec(t, f.tenant, `UPDATE kpis SET weight = 50 WHERE tenant_id = $1 AND id = $2`, f.tenant, manual)
	base := "/api/v1/kpis/" + kpi.String()

	post := func(period string, value int) kpiCheckinJSON {
		t.Helper()
		w := do(h, idemReq(http.MethodPost, base+"/checkins", f.cookie, `{"period_start":"`+period+`","value":`+strconv.Itoa(value)+`}`))
		if w.Code != http.StatusCreated {
			t.Fatalf("POST check-in %s = %d %s", period, w.Code, w.Body)
		}
		return jsonOf[kpiCheckinJSON](t, w.Body.Bytes())
	}
	getKpi := func() (trendFields, map[string]any) {
		t.Helper()
		w := do(h, req(http.MethodGet, base, f.cookie, ""))
		if w.Code != http.StatusOK {
			t.Fatalf("GET kpi = %d %s", w.Code, w.Body)
		}
		return jsonOf[trendFields](t, w.Body.Bytes()), jsonOf[map[string]any](t, w.Body.Bytes())
	}
	f64 := func(p *float64) any {
		if p == nil {
			return nil
		}
		return *p
	}
	boolOf := func(p *bool) any {
		if p == nil {
			return nil
		}
		return *p
	}

	// No check-in yet: trend and last_checkin_period are sent as null.
	k, raw := getKpi()
	for _, key := range []string{"trend", "last_checkin_period"} {
		if v, ok := raw[key]; !ok || v != nil {
			t.Errorf("without check-ins %s = %v (present %v), want null", key, v, ok)
		}
	}

	jan := post("2027-01-01", 8)
	mar := post("2027-03-01", 6) // February skipped
	k, _ = getKpi()
	if k.Trend == nil || k.Trend.LastPeriod.Label != "2027-03" || k.Trend.LastValue != 6 ||
		k.Trend.PreviousPeriod == nil || k.Trend.PreviousPeriod.Label != "2027-01" || f64(k.Trend.PreviousValue) != 8.0 ||
		f64(k.Trend.Delta) != -2.0 || boolOf(k.Trend.Improving) != true {
		t.Fatalf("trend after Jan 8, Mar 6 (lower is better) = %+v", k.Trend)
	}
	if k.LastCheckinPeriod == nil || k.LastCheckinPeriod.Start != "2027-03-01" || k.LastCheckinPeriod.Label != "2027-03" {
		t.Errorf("last_checkin_period = %+v, want 2027-03", k.LastCheckinPeriod)
	}

	// Same trend in the list (GET /kpis) and on the objective's KPI cards; the
	// manual KPI has null trend / last_checkin_period in both.
	w := do(h, req(http.MethodGet, "/api/v1/kpis?objective_id="+obj.String(), f.cookie, ""))
	if w.Code != http.StatusOK {
		t.Fatalf("GET /kpis = %d %s", w.Code, w.Body)
	}
	list := jsonOf[struct {
		Items []struct {
			Kpi trendFields `json:"kpi"`
		} `json:"items"`
	}](t, w.Body.Bytes())
	w = do(h, req(http.MethodGet, "/api/v1/objectives/"+obj.String(), f.cookie, ""))
	if w.Code != http.StatusOK {
		t.Fatalf("GET objective = %d %s", w.Code, w.Body)
	}
	detail := jsonOf[struct {
		Kpis []trendFields `json:"kpis"`
	}](t, w.Body.Bytes())
	rawDetail := jsonOf[struct {
		Kpis []map[string]any `json:"kpis"`
	}](t, w.Body.Bytes())
	var surfaces [][]trendFields
	var fromList []trendFields
	for _, it := range list.Items {
		fromList = append(fromList, it.Kpi)
	}
	surfaces = append(surfaces, fromList, detail.Kpis)
	for i, s := range surfaces {
		if len(s) != 2 {
			t.Fatalf("surface %d has %d KPIs", i, len(s))
		}
		for _, x := range s {
			switch x.ID {
			case kpi.String():
				if x.Trend == nil || x.Trend.LastPeriod.Label != "2027-03" || f64(x.Trend.Delta) != -2.0 ||
					boolOf(x.Trend.Improving) != true || x.LastCheckinPeriod == nil || x.LastCheckinPeriod.Label != "2027-03" {
					t.Errorf("surface %d: check-in KPI trend = %+v, last period %+v", i, x.Trend, x.LastCheckinPeriod)
				}
			case manual.String():
				if x.Trend != nil || x.LastCheckinPeriod != nil {
					t.Errorf("surface %d: manual KPI trend = %+v, last period %+v, want null", i, x.Trend, x.LastCheckinPeriod)
				}
			}
		}
	}
	for _, m := range rawDetail.Kpis {
		if _, ok := m["trend"]; !ok {
			t.Error("KpiSummary.trend missing (must always be sent)")
		}
		if _, ok := m["last_checkin_period"]; !ok {
			t.Error("KpiSummary.last_checkin_period missing (must always be sent)")
		}
	}

	// A rise of a lower_is_better KPI is not an improvement.
	w = do(h, withIfMatch(http.MethodPatch, base+"/checkins/"+mar.ID, f.cookie, `{"value":9}`, strconv.Itoa(mar.Version)))
	if w.Code != http.StatusOK {
		t.Fatalf("PATCH check-in = %d %s", w.Code, w.Body)
	}
	if k, _ = getKpi(); k.Trend == nil || f64(k.Trend.Delta) != 1.0 || boolOf(k.Trend.Improving) != false {
		t.Errorf("trend after Mar 6 → 9 = %+v, want delta 1, improving false", k.Trend)
	}

	// Only one check-in left: no previous period, delta, improving.
	w = do(h, withIfMatch(http.MethodDelete, base+"/checkins/"+jan.ID, f.cookie, "", strconv.Itoa(jan.Version)))
	if w.Code != http.StatusNoContent {
		t.Fatalf("DELETE check-in = %d %s", w.Code, w.Body)
	}
	if k, _ = getKpi(); k.Trend == nil || k.Trend.LastPeriod.Label != "2027-03" || k.Trend.PreviousPeriod != nil ||
		k.Trend.PreviousValue != nil || k.Trend.Delta != nil || k.Trend.Improving != nil {
		t.Errorf("trend with one check-in = %+v", k.Trend)
	}

	// Check-in activity: newest first — delete Jan (8 → null), update Mar
	// (6 → 9), create Mar (null → 6), create Jan (null → 8); the same entries
	// appear in the objective activity.
	type entry struct {
		Action  string `json:"action"`
		Checkin *struct {
			PeriodStart string      `json:"period_start"`
			Period      *periodJSON `json:"period"`
			ValueBefore *float64    `json:"value_before"`
			ValueAfter  *float64    `json:"value_after"`
		} `json:"checkin"`
	}
	want := []struct {
		action, start, label string
		before, after        any
	}{
		{"kpi.checkin_delete", "2027-01-01", "2027-01", 8.0, nil},
		{"kpi.checkin_update", "2027-03-01", "2027-03", 6.0, 9.0},
		{"kpi.checkin_upsert", "2027-03-01", "2027-03", nil, 6.0},
		{"kpi.checkin_upsert", "2027-01-01", "2027-01", nil, 8.0},
	}
	for _, path := range []string{base + "/activity", "/api/v1/objectives/" + obj.String() + "/activity"} {
		w := do(h, req(http.MethodGet, path, f.cookie, ""))
		if w.Code != http.StatusOK {
			t.Fatalf("GET %s = %d %s", path, w.Code, w.Body)
		}
		page := jsonOf[struct {
			Items []entry `json:"items"`
		}](t, w.Body.Bytes())
		rawPage := jsonOf[struct {
			Items []map[string]any `json:"items"`
		}](t, w.Body.Bytes())
		var got []entry
		for i, e := range page.Items {
			if _, ok := rawPage.Items[i]["checkin"]; !ok {
				t.Errorf("%s: entry %s has no checkin member (must always be sent)", path, e.Action)
			}
			if e.Checkin != nil {
				got = append(got, e)
			} else if len(e.Action) > 12 && e.Action[:12] == "kpi.checkin_" {
				t.Errorf("%s: %s without checkin", path, e.Action)
			}
		}
		if len(got) != len(want) {
			t.Fatalf("%s: %d check-in entries, want %d: %+v", path, len(got), len(want), got)
		}
		for i, wv := range want {
			c := got[i].Checkin
			if got[i].Action != wv.action || c.PeriodStart != wv.start || c.Period == nil || c.Period.Label != wv.label ||
				f64(c.ValueBefore) != wv.before || f64(c.ValueAfter) != wv.after {
				t.Errorf("%s: entry %d = %s %+v (period %+v, %v → %v), want %+v", path, i, got[i].Action, c, c.Period,
					f64(c.ValueBefore), f64(c.ValueAfter), wv)
			}
		}
	}
}

// api-gaps-5 #4 (JR5-04): a mission with one objective reports the same
// achievement as that objective on every surface. The mission summary was
// rounded to 1 decimal (61.45 → 61.5, shown "62%") while the objective was
// sent raw (61.45, shown "61%"); every achievement is now rounded the same
// way after aggregation.
func TestMissionSummaryMatchesObjectiveAchievement(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})

	div := f.seedDivision(t, f.tenant, "Ops")
	year := progress.DateOf(time.Now(), progress.Location).Year()
	obj := f.seedObjective(t, f.tenant, div, f.admin, year, "Reliable")
	// Weighted 40/30/15/15 of 44.3636…, 64.4444…, 91.6666…, 70.8333… = 61.4537…
	// (the Operations seed); plus a monitoring KPI that takes no part.
	f.exec(t, f.tenant, `INSERT INTO kpis (tenant_id, division_id, objective_id, name, baseline, target, actual, actual_source,
		weight, position, created_by, tracking_only) VALUES
		($1, $2, $3, 'A', 70, 95, 81.0909, 'manual', 40, 0, $4, false),
		($1, $2, $3, 'B', 3, 4.5, 3.9667, 'manual', 30, 1, $4, false),
		($1, $2, $3, 'C', 0, 120, 110, 'manual', 15, 2, $4, false),
		($1, $2, $3, 'D', 0, 24, 17, 'manual', 15, 3, $4, false),
		($1, $2, $3, 'M', NULL, NULL, 300, 'manual', 100, 4, $4, true)`, f.tenant, div, obj, f.admin)

	get := func(path string) []byte {
		t.Helper()
		w := do(h, req(http.MethodGet, path, f.cookie, ""))
		if w.Code != http.StatusOK {
			t.Fatalf("GET %s = %d %s", path, w.Code, w.Body)
		}
		return w.Body.Bytes()
	}
	type ach struct {
		Achievement *float64 `json:"achievement"`
	}
	detail := jsonOf[ach](t, get("/api/v1/objectives/"+obj.String()))
	list := jsonOf[struct {
		Items []ach `json:"items"`
	}](t, get("/api/v1/objectives?division_id="+div.String()+"&year="+strconv.Itoa(year)))
	ms := jsonOf[struct {
		Items []struct {
			ObjectiveCount int      `json:"objective_count"`
			Achievement    *float64 `json:"achievement"`
		} `json:"items"`
	}](t, get("/api/v1/divisions/"+div.String()+"/mission-summary?year="+strconv.Itoa(year)))
	dd := jsonOf[struct {
		ObjectiveAchievement *float64 `json:"objective_achievement"`
	}](t, get("/api/v1/dashboard/divisions/"+div.String()+"?year="+strconv.Itoa(year)))

	if detail.Achievement == nil || *detail.Achievement != 61.5 {
		t.Fatalf("objective achievement = %v, want 61.5 (1 decimal)", detail.Achievement)
	}
	var mission *float64
	for _, it := range ms.Items {
		if it.ObjectiveCount == 1 {
			mission = it.Achievement
		}
	}
	for name, got := range map[string]*float64{
		"objective list":                  list.Items[0].Achievement,
		"mission summary":                 mission,
		"dashboard objective_achievement": dd.ObjectiveAchievement,
	} {
		if got == nil || *got != *detail.Achievement {
			t.Errorf("%s = %v, want %v (objective detail)", name, got, *detail.Achievement)
		}
	}
}
