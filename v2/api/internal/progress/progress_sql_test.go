package progress_test

import (
	"math"
	"testing"
	"time"

	"github.com/palemo/palemo/v2/api/internal/kpiperiod"
	"github.com/palemo/palemo/v2/api/internal/platform/testdb"
	"github.com/palemo/palemo/v2/api/internal/progress"
)

func TestSQLMirrorAgreesWithGoReferenceIncludingAchievementClampAndCap(t *testing.T) {
	t.Parallel()
	d := testdb.New(t)
	ctx := t.Context()
	f := func(v float64) *float64 { return &v }
	same := func(a, b *float64) bool {
		if a == nil || b == nil {
			return a == nil && b == nil
		}
		return math.Abs(*a-*b) <= 1e-9*math.Max(1, math.Abs(*a))
	}
	str := func(v *float64) any {
		if v == nil {
			return nil
		}
		return *v
	}

	actuals := []struct {
		src         progress.Source
		checkin     *float64
		done, total int
	}{
		{progress.SourceCheckins, f(42.5), 3, 4},
		{progress.SourceCheckins, nil, 3, 4},
		{progress.Source("manual"), f(42.5), 3, 4},
		{progress.SourceTasksDone, nil, 0, 0},
		{progress.SourceTasksDone, nil, 7, 9},
		{progress.SourceTasksDonePercent, nil, 0, 0},
		{progress.SourceTasksDonePercent, nil, 0, 5},
		{progress.SourceTasksDonePercent, nil, 1, 3},
		{progress.SourceTasksDonePercent, nil, 5, 5},
	}
	for _, c := range actuals {
		var got *float64
		if err := d.App.QueryRow(ctx, `SELECT progress_kpi_value($1, $2, $3, $4)`,
			string(c.src), int64(c.done), int64(c.total), c.checkin).Scan(&got); err != nil {
			t.Fatal(err)
		}
		if want := progress.ActualOf(c.src, c.done, c.total, c.checkin); !same(got, want) {
			t.Errorf("actual(%s, %v, %d, %d): sql %v, go %v", c.src, str(c.checkin), c.done, c.total, str(got), str(want))
		}
	}

	achievements := []struct {
		baseline, target float64
		actual           *float64
	}{
		{0, 100, f(55)},
		{0, 100, nil},
		{100, 20, f(60)},
		{0, 0.0001, f(1e12)},
		{1, 0.9999, f(2e6)},
		{0, 0.0001, f(-1e12)},
		{0, 100, f(1e12)},
	}
	for _, c := range achievements {
		var got *float64
		if err := d.App.QueryRow(ctx, `SELECT progress_kpi_achievement($1, $2, $3)`,
			c.baseline, c.target, c.actual).Scan(&got); err != nil {
			t.Fatal(err)
		}
		if want := progress.KPIAchievement(c.baseline, c.target, c.actual); !same(got, want) {
			t.Errorf("achievement(%v, %v, %v): sql %v, go %v", c.baseline, c.target, str(c.actual), str(got), str(want))
		}
	}

	risks := []struct {
		ach   *float64
		year  int
		today time.Time
	}{
		{nil, 2026, progress.Date(2026, time.June, 1)},
		{nil, 2026, progress.Date(2026, time.December, 31)},
		{nil, 2025, progress.Date(2026, time.January, 1)},
		{nil, 2027, progress.Date(2026, time.June, 1)},
		{f(0), 2026, progress.Date(2026, time.June, 1)},
		{f(30), 2026, progress.Date(2026, time.June, 1)},
		{f(99.9), 2025, progress.Date(2026, time.January, 1)},
		{f(100), 2025, progress.Date(2026, time.January, 1)},
		{f(-5), 2026, progress.Date(2026, time.January, 2)},
	}
	for _, c := range risks {
		var got string
		if err := d.App.QueryRow(ctx, `SELECT progress_year_risk($1, $2, $3)`,
			c.ach, c.year, c.today).Scan(&got); err != nil {
			t.Fatal(err)
		}
		if want := progress.YearRisk(c.ach, c.year, c.today); got != string(want) {
			t.Errorf("year risk(%v, %d, %s): sql %s, go %s", str(c.ach), c.year, c.today.Format(time.DateOnly), got, want)
		}
	}

	for _, c := range []struct {
		tracking bool
		target   *float64
	}{{false, f(1)}, {true, f(1)}, {false, nil}, {true, nil}} {
		var got bool
		if err := d.App.QueryRow(ctx, `SELECT progress_kpi_monitoring($1, $2)`, c.tracking, c.target).Scan(&got); err != nil {
			t.Fatal(err)
		}
		if want := progress.Monitoring(c.tracking, c.target); got != want {
			t.Errorf("monitoring(%v, %v): sql %v, go %v", c.tracking, str(c.target), got, want)
		}
	}
	vals := []kpiperiod.Value{
		{Start: progress.Date(2027, time.March, 1), Value: 30},
		{Start: progress.Date(2027, time.January, 1), Value: 10},
		{Start: progress.Date(2027, time.February, 1), Value: -2.5},
	}
	for _, agg := range []kpiperiod.Aggregation{kpiperiod.Sum, kpiperiod.Average, kpiperiod.Latest} {
		for _, vs := range [][]kpiperiod.Value{nil, vals[:1], vals} {
			var got *float64
			if err := d.App.QueryRow(ctx, `
				SELECT progress_kpi_value('checkins', 0, 0,
				           progress_kpi_checkin_actual($1, sum(v)::float8, avg(v)::float8,
				                                       (array_agg(v ORDER BY s DESC))[1]::float8))
				FROM unnest($2::date[], $3::float8[]) AS x(s, v)`,
				string(agg), starts(vs), values(vs)).Scan(&got); err != nil {
				t.Fatal(err)
			}
			want := progress.ActualOf(progress.SourceCheckins, 0, 0, kpiperiod.Aggregate(agg, vs))
			if !same(got, want) {
				t.Errorf("checkin actual(%s, %d values): sql %v, go %v", agg, len(vs), str(got), str(want))
			}
		}
	}
	type kr struct {
		ach   *float64
		year  int
		today time.Time
		mon   bool
		src   progress.Source
		agg   kpiperiod.Aggregation
		freq  kpiperiod.Frequency
	}
	var kpiRisks []kr
	for _, today := range []time.Time{progress.Date(2027, time.January, 10), progress.Date(2027, time.April, 2),
		progress.Date(2027, time.July, 15), progress.Date(2027, time.December, 31), progress.Date(2028, time.January, 1)} {
		for _, ach := range []*float64{nil, f(0), f(20), f(41), f(70), f(95), f(100), f(130)} {
			for _, src := range []progress.Source{progress.SourceCheckins, progress.SourceTasksDone, progress.SourceTasksDonePercent} {
				for _, agg := range []kpiperiod.Aggregation{kpiperiod.Sum, kpiperiod.Average, kpiperiod.Latest} {
					for _, fr := range []kpiperiod.Frequency{kpiperiod.Monthly, kpiperiod.Quarterly, kpiperiod.Yearly} {
						kpiRisks = append(kpiRisks, kr{ach, 2027, today, false, src, agg, fr})
					}
				}
			}
			kpiRisks = append(kpiRisks, kr{ach, 2027, today, true, progress.SourceCheckins, kpiperiod.Sum, kpiperiod.Monthly})
		}
	}
	for _, c := range kpiRisks {
		var got string
		if err := d.App.QueryRow(ctx, `SELECT progress_kpi_risk($1, $2, $3, $4, $5, $6, $7)`,
			c.ach, c.year, c.today, c.mon, string(c.src), string(c.agg), string(c.freq)).Scan(&got); err != nil {
			t.Fatal(err)
		}
		if want := progress.KPIRiskOf(c.ach, c.year, c.today, c.mon, c.src, c.agg, c.freq); got != string(want) {
			t.Errorf("kpi risk(%v, %s, mon=%v, %s/%s/%s): sql %s, go %s", str(c.ach), c.today.Format(time.DateOnly),
				c.mon, c.src, c.agg, c.freq, got, want)
		}
	}

	createdOnDates := []time.Time{progress.Date(2026, time.June, 3), progress.Date(2027, time.January, 1),
		progress.Date(2027, time.March, 14), progress.Date(2027, time.July, 1), progress.Date(2027, time.December, 14),
		progress.Date(2028, time.January, 2)}
	for _, fr := range []kpiperiod.Frequency{kpiperiod.Monthly, kpiperiod.Quarterly, kpiperiod.Yearly} {
		ps := kpiperiod.Periods(fr, 2027)
		patterns := [][]time.Time{nil, {ps[0].Start}, {ps[len(ps)-1].Start}}
		if len(ps) > 2 {
			patterns = append(patterns, []time.Time{ps[0].Start, ps[2].Start}, []time.Time{ps[0].Start, ps[1].Start})
		}
		for _, createdOn := range createdOnDates {
			trackedFrom := kpiperiod.TrackedFrom(fr, 2027, createdOn)
			var sqlTrackedFrom time.Time
			if err := d.App.QueryRow(ctx, `SELECT kpi_checkin_tracked_from($1, $2, $3)`, string(fr), 2027, createdOn).Scan(&sqlTrackedFrom); err != nil {
				t.Fatal(err)
			}
			if !sqlTrackedFrom.UTC().Equal(trackedFrom) {
				t.Fatalf("tracked from(%s, created %s): sql %s, go %s", fr, createdOn.Format(time.DateOnly), sqlTrackedFrom, trackedFrom)
			}
			for day := progress.Date(2026, time.December, 20); day.Before(progress.Date(2028, time.February, 10)); day = day.AddDate(0, 0, 2) {
				for _, have := range patterns {
					var due, overdue, needs bool
					if err := d.App.QueryRow(ctx, `
						SELECT kpi_checkin_due_from('checkins', $1, $2, $3, $5,
						                            bool_or(s = kpi_checkin_due_period_from($1, $2, $3, $5))),
						       kpi_checkin_overdue_from('checkins', $1, $2, $3, $5,
						                                count(*) FILTER (WHERE s >= $5 AND s < kpi_overdue_before($1, $2, $3))),
						       kpi_checkin_needs_from('checkins', $1, $2, $3, $5,
						                              bool_or(s = kpi_checkin_due_period_from($1, $2, $3, $5)),
						                              count(*) FILTER (WHERE s >= $5 AND s < kpi_overdue_before($1, $2, $3)))
						FROM unnest($4::date[]) AS s`, string(fr), 2027, day, have, trackedFrom).Scan(&due, &overdue, &needs); err != nil {
						t.Fatal(err)
					}
					st := kpiperiod.CheckinStatus(fr, 2027, day, trackedFrom, have)
					if due != st.Due || overdue != st.Overdue || needs != st.Needs() {
						t.Fatalf("checkin flags(%s, created %s, %s, %d have): sql due=%v overdue=%v needs=%v, go %+v",
							fr, createdOn.Format(time.DateOnly), day.Format(time.DateOnly), len(have), due, overdue, needs, st)
					}
				}
			}
		}
		for day := progress.Date(2026, time.December, 20); day.Before(progress.Date(2028, time.February, 10)); day = day.AddDate(0, 0, 2) {
			for _, have := range patterns {
				var due, overdue, needs bool
				if err := d.App.QueryRow(ctx, `
					SELECT kpi_checkin_due('checkins', $1, $2, $3, bool_or(s = kpi_checkin_due_period($1, $2, $3))),
					       kpi_checkin_overdue('checkins', $1, $2, $3, count(*) FILTER (WHERE s < kpi_overdue_before($1, $2, $3))),
					       kpi_checkin_needs('checkins', $1, $2, $3, bool_or(s = kpi_checkin_due_period($1, $2, $3)),
					                         count(*) FILTER (WHERE s < kpi_overdue_before($1, $2, $3)))
					FROM unnest($4::date[]) AS s`, string(fr), 2027, day, have).Scan(&due, &overdue, &needs); err != nil {
					t.Fatal(err)
				}
				st := kpiperiod.CheckinStatus(fr, 2027, day, kpiperiod.YearStart(2027), have)
				if due != st.Due || overdue != st.Overdue || needs != st.Needs() {
					t.Fatalf("legacy checkin flags(%s, %s, %d have): sql due=%v overdue=%v needs=%v, go %+v",
						fr, day.Format(time.DateOnly), len(have), due, overdue, needs, st)
				}
			}
		}
	}

	var got *float64
	if err := d.App.QueryRow(ctx, `
		SELECT sum(m.weight * CASE WHEN m.ach > $1 THEN $1 ELSE m.ach END) / sum(m.weight) FILTER (WHERE m.ach IS NOT NULL)
		FROM (SELECT 50::float8 AS weight, progress_kpi_achievement(b, tg, progress_kpi_value('checkins', 0, 0, a)) AS ach
		      FROM (VALUES (0::float8, 0.0001::float8, 1e12::float8), (1, 0.9999, 2e6)) v(b, tg, a)) m`,
		progress.AchievementCapPercent).Scan(&got); err != nil {
		t.Fatal(err)
	}
	want := progress.ObjectiveAchievement([]progress.Weighted{
		{Weight: 50, Achievement: progress.KPIAchievement(0, 0.0001, f(1e12))},
		{Weight: 50, Achievement: progress.KPIAchievement(1, 0.9999, f(2e6))},
	})
	if !same(got, want) {
		t.Errorf("objective average: sql %v, go %v", str(got), str(want))
	}
}

func starts(vs []kpiperiod.Value) []time.Time {
	out := make([]time.Time, 0, len(vs))
	for _, v := range vs {
		out = append(out, v.Start)
	}
	return out
}

func values(vs []kpiperiod.Value) []float64 {
	out := make([]float64, 0, len(vs))
	for _, v := range vs {
		out = append(out, v.Value)
	}
	return out
}
