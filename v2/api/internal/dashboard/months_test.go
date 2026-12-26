package dashboard

import (
	"testing"
	"time"
	"uuid"

	"github.com/palemo/palemo/v2/api/internal/kpiperiod"
	"github.com/palemo/palemo/v2/api/internal/progress"
)

const testYear = 2026

type value struct {
	month  time.Month
	amount float64
}

func testKPI(objective uuid.UUID, weight int, f kpiperiod.Frequency, a kpiperiod.Aggregation, target float64, values ...value) yearKPI {
	zero := 0.0
	k := yearKPI{ID: uuid.NewV7(), ObjectiveID: objective, Weight: weight, Frequency: f, Aggregation: a, Baseline: &zero, Target: &target}
	for _, v := range values {
		k.Values = append(k.Values, kpiperiod.Value{Start: kpiperiod.Date(testYear, v.month, 1), Value: v.amount})
	}
	k.Achievement = progress.KPIAchievementOf(k.Baseline, k.Target, kpiperiod.Aggregate(a, k.Values))
	return k
}

const none = -1

func TestMonthPoints(t *testing.T) {
	t.Parallel()
	one, two := uuid.NewV7(), uuid.NewV7()
	monthly := testKPI(one, 100, kpiperiod.Monthly, kpiperiod.Sum, 120, value{1, 10}, value{2, 5}, value{3, 10}, value{4, 10})
	quarterly := testKPI(one, 100, kpiperiod.Quarterly, kpiperiod.Sum, 100, value{1, 20})
	earlyQuarterly := testKPI(one, 100, kpiperiod.Quarterly, kpiperiod.Sum, 100, value{1, 20}, value{4, 30})
	average := testKPI(two, 100, kpiperiod.Monthly, kpiperiod.Average, 100, value{1, 60}, value{2, 100})
	capped := testKPI(one, 300, kpiperiod.Monthly, kpiperiod.Latest, 10, value{1, 50})
	yearly := testKPI(one, 100, kpiperiod.Yearly, kpiperiod.Latest, 10, value{1, 8})
	ofTasks := testKPI(two, 100, kpiperiod.Monthly, kpiperiod.Sum, 10)
	ofTasks.CountedFromTasks, ofTasks.Achievement = true, new(40.0)
	followed := testKPI(one, 100, kpiperiod.Monthly, kpiperiod.Sum, 10, value{1, 1})
	followed.Monitoring = true
	unfilled := testKPI(one, 100, kpiperiod.Monthly, kpiperiod.Sum, 10)

	may := kpiperiod.Date(testYear, time.May, 10)
	after := kpiperiod.Date(testYear+1, time.January, 3)
	const x = 25.0 / 3
	for _, c := range []struct {
		name             string
		kpis             []yearKPI
		today            time.Time
		actual, expected [12]float64
	}{
		{"a sum follows the months and the expected line runs on", []yearKPI{monthly, unfilled, followed}, may,
			[12]float64{x, 12.5, 250.0 / 12, 350.0 / 12, none, none, none, none, none, none, none, none},
			[12]float64{x, 2 * x, 3 * x, 4 * x, 5 * x, 6 * x, 7 * x, 8 * x, 9 * x, 10 * x, 11 * x, 100}},
		{"a quarterly KPI joins both lines in March and steps in both", []yearKPI{monthly, quarterly}, may,
			[12]float64{x, 12.5, (250.0/12 + 20) / 2, (350.0/12 + 20) / 2, none, none, none, none, none, none, none, none},
			[12]float64{x, 2 * x, 25, (4*x + 25) / 2, (5*x + 25) / 2, 50, (7*x + 50) / 2, (8*x + 50) / 2, 75, (10*x + 75) / 2, (11*x + 75) / 2, 100}},
		{"a quarter filled before it ends counts in the current month, in both lines", []yearKPI{earlyQuarterly}, may,
			[12]float64{none, none, 20, 20, 50, none, none, none, none, none, none, none},
			[12]float64{none, none, 25, 25, 50, 50, 50, 50, 75, 75, 75, 100}},
		{"objectives count equally and an average is expected in full from the start", []yearKPI{quarterly, average}, may,
			[12]float64{60, 80, 50, none, none, none, none, none, none, none, none, none},
			[12]float64{100, 100, 62.5, 62.5, 62.5, 75, 75, 75, 87.5, 87.5, 87.5, 100}},
		{"weights and the 120 cap are those of the page", []yearKPI{monthly, capped}, may,
			[12]float64{(x + 3*120) / 4, (12.5 + 360) / 4, (250.0/12 + 360) / 4, (350.0/12 + 360) / 4, none, none, none, none, none, none, none, none},
			[12]float64{(x + 300) / 4, (2*x + 300) / 4, (3*x + 300) / 4, (4*x + 300) / 4, (5*x + 300) / 4, (6*x + 300) / 4, (7*x + 300) / 4, (8*x + 300) / 4, (9*x + 300) / 4, (10*x + 300) / 4, (11*x + 300) / 4, 100}},
		{"a yearly KPI appears in December of a finished year", []yearKPI{monthly, yearly}, after,
			[12]float64{x, 12.5, 250.0 / 12, 350.0 / 12, 350.0 / 12, 350.0 / 12, 350.0 / 12, 350.0 / 12, 350.0 / 12, 350.0 / 12, 350.0 / 12, (350.0/12 + 80) / 2},
			[12]float64{x, 2 * x, 3 * x, 4 * x, 5 * x, 6 * x, 7 * x, 8 * x, 9 * x, 10 * x, 11 * x, 100}},
		{"a KPI counted from tasks has only its value of today", []yearKPI{monthly, ofTasks}, may,
			[12]float64{x, 12.5, 250.0 / 12, 350.0 / 12, (350.0/12 + 40) / 2, none, none, none, none, none, none, none},
			[12]float64{x, 2 * x, 3 * x, 4 * x, 4 * x, 6 * x, 7 * x, 8 * x, 9 * x, 10 * x, 11 * x, 100}},
		{"nothing measured draws nothing", []yearKPI{unfilled}, may,
			[12]float64{none, none, none, none, none, none, none, none, none, none, none, none},
			[12]float64{none, none, none, none, none, none, none, none, none, none, none, none}},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			for i, p := range monthPoints(c.kpis, testYear, c.today) {
				for _, line := range []struct {
					name string
					got  *float64
					want float64
				}{{"achievement", p.Achievement, c.actual[i]}, {"expected", p.Expected, c.expected[i]}} {
					switch {
					case line.want == none && line.got != nil:
						t.Errorf("%s in month %d = %v, want none", line.name, p.Month, *line.got)
					case line.want != none && (line.got == nil || progress.Round1(*line.got) != progress.Round1(line.want)):
						t.Errorf("%s in month %d = %v, want %v", line.name, p.Month, line.got, line.want)
					}
				}
			}
		})
	}
}

func TestExpectedNow(t *testing.T) {
	t.Parallel()
	objective := uuid.NewV7()
	may := kpiperiod.Date(testYear, time.May, 10)
	for _, c := range []struct {
		name string
		kpi  yearKPI
		want float64
	}{
		{"months that ended", testKPI(objective, 100, kpiperiod.Monthly, kpiperiod.Sum, 120, value{1, 10}), 100.0 / 3},
		{"a month filled early", testKPI(objective, 100, kpiperiod.Monthly, kpiperiod.Sum, 120, value{5, 10}), 125.0 / 3},
		{"quarters that ended", testKPI(objective, 100, kpiperiod.Quarterly, kpiperiod.Sum, 120, value{1, 10}), 25},
		{"an average", testKPI(objective, 100, kpiperiod.Monthly, kpiperiod.Average, 90, value{1, 10}), 100},
	} {
		got := c.kpi.expectedNow(testYear, may)
		if got == nil || progress.Round1(*got) != progress.Round1(c.want) {
			t.Errorf("%s = %v, want %v", c.name, got, c.want)
		}
	}
	if got := testKPI(objective, 100, kpiperiod.Monthly, kpiperiod.Sum, 120).expectedNow(testYear, may); got != nil {
		t.Errorf("a KPI without an actual = %v, want none", *got)
	}
}
