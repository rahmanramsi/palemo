package personalscore

import (
	"testing"
	"time"
	"uuid"

	"github.com/palemo/palemo/v2/api/internal/kpiperiod"
	"github.com/palemo/palemo/v2/api/internal/progress"
)

func TestUnfilledPeriodsCountAsZero(t *testing.T) {
	t.Parallel()
	const year = 2025
	day := func(y int, m time.Month, d int) time.Time { return time.Date(y, m, d, 0, 0, 0, 0, time.UTC) }
	v := func(x float64) *float64 { return &x }
	months := func(upTo int, except ...int) map[int]float64 {
		out := map[int]float64{}
		for m := 1; m <= upTo; m++ {
			out[m] = 80
		}
		for _, m := range except {
			delete(out, m)
		}
		return out
	}
	afterDeadline, lastEntryDay, midYear, december := day(2026, 1, 7), day(2026, 1, 6), day(2025, 8, 20), day(2025, 12, 10)
	january := day(2025, 1, 1)
	for _, c := range []struct {
		name             string
		frequency        kpiperiod.Frequency
		aggregation      kpiperiod.Aggregation
		baseline, target float64
		filled           map[int]float64
		trackedFrom      time.Time
		today            time.Time
		now, whenSet     *float64
		zeroNow, zeroSet int
	}{
		{name: "average, all filled", aggregation: kpiperiod.Average, target: 100, filled: months(12), today: afterDeadline, now: v(80), whenSet: v(80)},
		{name: "average, 3 of 12 missing: 80*9/12", aggregation: kpiperiod.Average, target: 100, filled: months(12, 2, 5, 9), today: afterDeadline,
			now: v(60), whenSet: v(60), zeroNow: 3, zeroSet: 3},
		{name: "average, nothing is closed in December; a set counts the 4 ended empty months, not December", aggregation: kpiperiod.Average, target: 100,
			filled: months(7), today: december, now: v(80), whenSet: v(50.9), zeroSet: 4},
		{name: "average, a running period that is filled counts", aggregation: kpiperiod.Average, target: 100, filled: months(12, 11), today: december,
			now: v(80), whenSet: v(73.3), zeroSet: 1},
		{name: "average, the last period is open until January 6", aggregation: kpiperiod.Average, target: 100, filled: months(10), today: lastEntryDay,
			now: v(72.7), whenSet: v(66.7), zeroNow: 1, zeroSet: 2},
		{name: "average, months before the KPI was tracked are left out", aggregation: kpiperiod.Average, target: 100, trackedFrom: day(2025, 7, 1),
			filled: map[int]float64{7: 80, 8: 80, 9: 80}, today: afterDeadline, now: v(40), whenSet: v(40), zeroNow: 3, zeroSet: 3},
		{name: "average, lower is better: an empty month is not a perfect 0", aggregation: kpiperiod.Average, baseline: 100, target: 0,
			filled: map[int]float64{1: 20, 2: 20, 3: 20, 4: 20, 5: 20, 6: 20}, today: afterDeadline, now: v(40), whenSet: v(40), zeroNow: 6, zeroSet: 6},
		{name: "average with a baseline: an empty month is the baseline, not an actual of 0", aggregation: kpiperiod.Average, baseline: 60, target: 100,
			filled: months(6), today: afterDeadline, now: v(25), whenSet: v(25), zeroNow: 6, zeroSet: 6},
		{name: "average below the baseline stays 0", aggregation: kpiperiod.Average, baseline: 90, target: 100, filled: months(6), today: afterDeadline,
			now: v(0), whenSet: v(0), zeroNow: 6, zeroSet: 6},
		{name: "latest, only the last period decides", aggregation: kpiperiod.Latest, target: 100, filled: months(12, 2, 5), today: afterDeadline, now: v(80), whenSet: v(80)},
		{name: "latest, the last period is empty", aggregation: kpiperiod.Latest, target: 100, filled: months(11), today: afterDeadline,
			now: v(0), whenSet: v(0), zeroNow: 1, zeroSet: 1},
		{name: "latest, lower is better, the last period is empty", aggregation: kpiperiod.Latest, baseline: 100, target: 0, filled: months(11), today: afterDeadline,
			now: v(0), whenSet: v(0), zeroNow: 1, zeroSet: 1},
		{name: "latest, November is closed and empty but December is filled", aggregation: kpiperiod.Latest, target: 100, filled: months(12, 11), today: lastEntryDay,
			now: v(80), whenSet: v(80)},
		{name: "latest, November is closed and empty, December still open", aggregation: kpiperiod.Latest, target: 100, filled: months(10), today: lastEntryDay,
			now: v(0), whenSet: v(0), zeroNow: 1, zeroSet: 1},
		{name: "latest, December is still running and left out", aggregation: kpiperiod.Latest, target: 100, filled: months(11), today: december, now: v(80), whenSet: v(80)},
		{name: "latest, December runs until the end of its last day", aggregation: kpiperiod.Latest, target: 100, filled: months(11), today: day(2025, 12, 31), now: v(80), whenSet: v(80)},
		{name: "latest, December has ended with entry still open", aggregation: kpiperiod.Latest, target: 100, filled: months(11), today: day(2026, 1, 1), now: v(80), whenSet: v(0), zeroSet: 1},
		{name: "latest, November has ended and is empty", aggregation: kpiperiod.Latest, target: 100, filled: months(10), today: december, now: v(80), whenSet: v(0), zeroSet: 1},
		{name: "latest, November is empty but December is filled", aggregation: kpiperiod.Latest, target: 100, filled: months(12, 11), today: december, now: v(80), whenSet: v(80)},
		{name: "quarterly average, Q4 is still running", frequency: kpiperiod.Quarterly, aggregation: kpiperiod.Average, target: 100, filled: months(7, 2, 3, 4, 5, 6),
			today: december, now: v(80), whenSet: v(53.3), zeroSet: 1},
		{name: "yearly without any actual is 0 when set, although the year is running", frequency: kpiperiod.Yearly, aggregation: kpiperiod.Latest, target: 100, today: december, whenSet: v(0)},
		{name: "sum is never touched", aggregation: kpiperiod.Sum, target: 1200, filled: months(6), today: afterDeadline, now: v(40), whenSet: v(40)},
		{name: "average without any actual waits while everything is open", aggregation: kpiperiod.Average, target: 100, today: midYear, whenSet: v(0)},
		{name: "average without any actual is 0 once a period has closed", aggregation: kpiperiod.Average, target: 100, today: lastEntryDay, now: v(0), whenSet: v(0)},
		{name: "sum without any actual waits until the deadline", aggregation: kpiperiod.Sum, target: 100, today: lastEntryDay, whenSet: v(0)},
	} {
		if c.frequency == "" {
			c.frequency = kpiperiod.Monthly
		}
		if c.trackedFrom.IsZero() {
			c.trackedFrom = january
		}
		var values []kpiperiod.Value
		var filled []time.Time
		for m, x := range c.filled {
			values = append(values, kpiperiod.Value{Start: day(year, time.Month(m), 1), Value: x})
			filled = append(filled, day(year, time.Month(m), 1))
		}
		person := uuid.NewV7()
		k := KPI{ID: uuid.NewV7(), pics: []uuid.UUID{person},
			Achievement: progress.KPIAchievement(c.baseline, c.target, kpiperiod.Aggregate(c.aggregation, values)),
			periods:     periodsOf(c.aggregation, c.frequency, year, c.today, c.trackedFrom, filled)}
		for _, m := range []struct {
			what string
			set  bool
			want *float64
			zero int
		}{{"now", false, c.now, c.zeroNow}, {"when set", true, c.whenSet, c.zeroSet}} {
			calc := calculate(person, []KPI{k}, nil, m.set)
			got := calc.KPIs[0]
			if (got.Counted == nil) != (m.want == nil) || got.Counted != nil && progress.Round1(*got.Counted) != *m.want {
				t.Errorf("%s, %s: counted %v, want %v", c.name, m.what, orZero(got.Counted), orZero(m.want))
			}
			if got.ZeroPeriods != m.zero || calc.ZeroPeriods != m.zero {
				t.Errorf("%s, %s: zero periods %d, want %d", c.name, m.what, got.ZeroPeriods, m.zero)
			}
			if plain := progress.PersonKPICounted(got.Achievement, false); plain != nil && *got.Counted > *plain {
				t.Errorf("%s, %s: unfilled periods raised %v to %v", c.name, m.what, *plain, *got.Counted)
			}
		}
	}
}

func TestFormerAndActivePICCountsOnce(t *testing.T) {
	t.Parallel()
	person, other := uuid.NewV7(), uuid.NewV7()
	if got := mergedPICs([]uuid.UUID{person, other}, []uuid.UUID{person}); len(got) != 2 {
		t.Errorf("merged = %v, want two people", got)
	}
}
