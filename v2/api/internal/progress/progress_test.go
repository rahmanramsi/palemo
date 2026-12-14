package progress

import (
	"testing"
	"time"

	"github.com/palemo/palemo/v2/api/internal/kpiperiod"
)

// The one business-logic test allowed for wave 3 (PLAN §7 + wave brief):
// the Q3 risk rule at its boundaries.
func TestRiskRule(t *testing.T) {
	t.Parallel()
	f := func(v float64) *float64 { return &v }
	start, finish := Date(2026, time.January, 1), Date(2026, time.January, 11) // 10-day span
	tests := []struct {
		name string
		got  Risk
		want Risk
	}{
		{"exactly elapsed-10 is on_track", Rule(f(40), 50, false), OnTrack},
		{"just below elapsed-10 is at_risk", Rule(f(39.99), 50, false), AtRisk},
		{"nil progress counts as 0", Rule(nil, 10.5, false), AtRisk},
		{"nil progress early is on_track", Rule(nil, 10, false), OnTrack},
		{"past end below 100 is late", Rule(f(99.99), 100, true), Late},
		{"past end at 100 is on_track", Rule(f(100), 100, true), OnTrack},
		{"late wins over at_risk", Rule(f(0), 100, true), Late},
		{"project on finish day not late", ProjectRisk(9, 10, start, finish, finish), OnTrack},
		{"project day after finish late", ProjectRisk(9, 10, start, finish, finish.AddDate(0, 0, 1)), Late},
		{"project 3/10 at 50% elapsed at_risk", ProjectRisk(3, 10, start, finish, Date(2026, time.January, 6)), AtRisk},
		{"project 4/10 at 50% elapsed on_track", ProjectRisk(4, 10, start, finish, Date(2026, time.January, 6)), OnTrack},
		{"project without tasks before start", ProjectRisk(0, 0, start, finish, start), OnTrack},
		{"kpi no actual on Dec 31", KPIRisk(nil, 2026, Date(2026, time.December, 31)), NotMeasured},
		{"kpi no actual mid-year", KPIRisk(nil, 2026, Date(2026, time.June, 1)), NotMeasured},
		{"kpi no actual after year", KPIRisk(nil, 2025, Date(2026, time.January, 1)), Late},
		{"kpi future year", KPIRisk(nil, 2027, Date(2026, time.June, 1)), NotMeasured},
		{"kpi measured 0 mid-year", KPIRisk(f(0), 2026, Date(2026, time.June, 1)), AtRisk},
		{"kpi measured on track", KPIRisk(f(50), 2026, Date(2026, time.June, 1)), OnTrack},
		{"objective no kpis after year", ObjectiveRisk(nil, 2025, Date(2026, time.January, 1)), Late},
		{"objective no kpis this year", ObjectiveRisk(nil, 2026, Date(2026, time.February, 1)), NotMeasured},
		{"kpi achieved after year", KPIRisk(f(120), 2025, Date(2026, time.March, 1)), OnTrack},
	}
	for _, tc := range tests {
		if tc.got != tc.want {
			t.Errorf("%s: got %s, want %s", tc.name, tc.got, tc.want)
		}
	}
	if e := YearElapsed(2026, Date(2026, time.December, 31)); e != 100 {
		t.Errorf("YearElapsed on Dec 31 = %v, want 100", e)
	}
	if a := KPIAchievement(100, 50, f(75)); a == nil || *a != 50 {
		t.Errorf("lower_is_better achievement = %v, want 50", a)
	}
}

// Owner decision 2026-12-13 #2: each KPI contributes at most 120 % to the
// objective average; the KPI's own value stays raw; no lower bound.
func TestObjectiveAchievementCapsEachKPI(t *testing.T) {
	t.Parallel()
	f := func(v float64) *float64 { return &v }
	if got := CappedKPIAchievement(f(300)); *got != AchievementCapPercent {
		t.Errorf("capped(300) = %v", *got)
	}
	if got := CappedKPIAchievement(f(-50)); *got != -50 {
		t.Errorf("capped(-50) = %v, want -50 (no lower bound)", *got)
	}
	if CappedKPIAchievement(nil) != nil {
		t.Error("capped(nil) must stay nil")
	}
	raw := f(300)
	got := ObjectiveAchievement([]Weighted{{Weight: 50, Achievement: raw}, {Weight: 50, Achievement: f(60)}})
	if got == nil || *got != 90 {
		t.Errorf("objective = %v, want 90 ((120+60)/2)", got)
	}
	if *raw != 300 {
		t.Error("the KPI's own achievement must not be modified")
	}
}

// R2/R3 (coordinator 2026-12-13): the objective achievement is the weighted
// average over the MEASURED SCORED KPIs only (weights renormalised);
// monitoring KPIs never count, even with an achievement.
func TestObjectiveAchievementMeasuredScoredOnly(t *testing.T) {
	t.Parallel()
	f := func(v float64) *float64 { return &v }
	got, cov := ObjectiveAchievementCoverage([]Weighted{
		{Weight: 50, Achievement: f(80)},
		{Weight: 30, Achievement: nil},                       // scored, not measured: ignored
		{Weight: 20, Achievement: f(40)},                     // measured
		{Weight: 100, Achievement: f(500), Monitoring: true}, // monitoring: never counts
	})
	want := (50*80.0 + 20*40.0) / 70
	if got == nil || *got < want-1e-9 || *got > want+1e-9 {
		t.Errorf("objective = %v, want %v", got, want)
	}
	if cov != (Coverage{Scored: 3, Measured: 2, MeasuredWeight: 70}) {
		t.Errorf("coverage = %+v", cov)
	}
	if a, c := ObjectiveAchievementCoverage([]Weighted{{Weight: 100, Achievement: f(90), Monitoring: true}}); a != nil || c.Scored != 0 {
		t.Errorf("only monitoring KPIs: %v %+v, want nil", a, c)
	}
}

// R1: a check-in KPI with sum aggregation compares with the stepped
// expected line (completed periods ÷ periods), average/latest with 100;
// R3: monitoring KPIs are never late.
func TestKPIRiskOfCheckins(t *testing.T) {
	t.Parallel()
	f := func(v float64) *float64 { return &v }
	today := Date(2027, time.July, 15) // 6 of 12 months completed → expected 50 %
	if r := KPIRiskOf(f(45), 2027, today, false, SourceCheckins, kpiperiod.Sum, kpiperiod.Monthly); r != OnTrack {
		t.Errorf("sum 45 vs 50 = %s, want on_track", r)
	}
	if r := KPIRiskOf(f(39), 2027, today, false, SourceCheckins, kpiperiod.Sum, kpiperiod.Monthly); r != AtRisk {
		t.Errorf("sum 39 vs 50 = %s, want at_risk", r)
	}
	if r := KPIRiskOf(f(89), 2027, today, false, SourceCheckins, kpiperiod.Average, kpiperiod.Monthly); r != AtRisk {
		t.Errorf("average 89 vs 100 = %s, want at_risk", r)
	}
	// Same 41 %: on track on the stepped line (50 − 10), at risk on the
	// year-elapsed line of a manual KPI (~53.7 − 10).
	if r := KPIRiskOf(f(41), 2027, today, false, SourceCheckins, kpiperiod.Sum, kpiperiod.Monthly); r != OnTrack {
		t.Errorf("sum 41 vs 50 = %s, want on_track", r)
	}
	if r := KPIRiskOf(f(41), 2027, today, false, SourceManual, kpiperiod.Sum, kpiperiod.Monthly); r != AtRisk {
		t.Errorf("manual 41 vs elapsed ~53.7 = %s, want at_risk (old rule)", r)
	}
	if r := KPIRiskOf(nil, 2026, today, true, SourceCheckins, kpiperiod.Sum, kpiperiod.Monthly); r != NotMeasured {
		t.Errorf("monitoring past year = %s, want not_measured", r)
	}
}
