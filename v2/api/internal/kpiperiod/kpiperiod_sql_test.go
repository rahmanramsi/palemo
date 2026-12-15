package kpiperiod_test

import (
	"testing"
	"time"

	"github.com/palemo/palemo/v2/api/internal/kpiperiod"
	"github.com/palemo/palemo/v2/api/internal/platform/testdb"
)

func TestSQLMirrorParity(t *testing.T) {
	t.Parallel()
	db := testdb.New(t)
	ctx := t.Context()
	const year = 2027
	type row struct {
		Freq                               string
		Today                              time.Time
		Start, End                         time.Time
		Completed, Overdue                 int32
		Due                                *time.Time
		ExpectedSum, ExpectedAvg, Expected float64
	}
	for _, f := range []kpiperiod.Frequency{kpiperiod.Monthly, kpiperiod.Quarterly, kpiperiod.Yearly} {
		rows, err := db.App.Query(ctx, `
			SELECT g::date, kpi_period_start($1, g::date), kpi_period_end($1, kpi_period_start($1, g::date)),
			       kpi_periods_completed($1, $2, g::date), kpi_periods_overdue($1, $2, g::date),
			       kpi_checkin_due_period($1, $2, g::date),
			       progress_kpi_expected_percent('sum', $1, $2, g::date),
			       progress_kpi_expected_percent('average', $1, $2, g::date),
			       progress_kpi_expected_percent('latest', $1, $2, g::date)
			  FROM generate_series('2026-01-01'::date, '2028-12-31'::date, interval '1 day') AS g`, string(f), year)
		if err != nil {
			t.Fatal(err)
		}
		n := 0
		for rows.Next() {
			var r row
			if err := rows.Scan(&r.Today, &r.Start, &r.End, &r.Completed, &r.Overdue, &r.Due, &r.ExpectedSum, &r.ExpectedAvg, &r.Expected); err != nil {
				t.Fatal(err)
			}
			n++
			today := r.Today.UTC()
			p, _ := kpiperiod.PeriodOf(f, today)
			if !p.Start.Equal(r.Start.UTC()) || !p.End.Equal(r.End.UTC()) {
				t.Errorf("%s %s: period sql %s..%s go %s..%s", f, today.Format(time.DateOnly), r.Start, r.End, p.Start, p.End)
			}
			if got := kpiperiod.Completed(f, year, today); int32(got) != r.Completed {
				t.Errorf("%s %s: completed sql %d go %d", f, today.Format(time.DateOnly), r.Completed, got)
			}
			if got := kpiperiod.OverdueCount(f, year, today); int32(got) != r.Overdue {
				t.Errorf("%s %s: overdue sql %d go %d", f, today.Format(time.DateOnly), r.Overdue, got)
			}
			dp, ok := kpiperiod.DuePeriod(f, year, today)
			if ok != (r.Due != nil) || (ok && !dp.Start.Equal(r.Due.UTC())) {
				t.Errorf("%s %s: due sql %v go %v/%v", f, today.Format(time.DateOnly), r.Due, ok, dp.Start)
			}
			if got := kpiperiod.ExpectedPercent(kpiperiod.Sum, f, year, today); got != r.ExpectedSum {
				t.Errorf("%s %s: expected sum sql %v go %v", f, today.Format(time.DateOnly), r.ExpectedSum, got)
			}
			if r.ExpectedAvg != 100 || r.Expected != 100 {
				t.Errorf("%s: expected average/latest = %v/%v", f, r.ExpectedAvg, r.Expected)
			}
		}
		if err := rows.Err(); err != nil {
			t.Fatal(err)
		}
		if n != 1096 {
			t.Fatalf("%s: %d days", f, n)
		}
	}
	for _, f := range []kpiperiod.Frequency{kpiperiod.Monthly, kpiperiod.Quarterly, kpiperiod.Yearly} {
		rows, err := db.App.Query(ctx, `
			SELECT g::date, kpi_checkin_tracked_from($1, $2, g::date)
			  FROM generate_series('2026-01-01'::date, '2028-12-31'::date, interval '1 day') AS g`, string(f), year)
		if err != nil {
			t.Fatal(err)
		}
		for rows.Next() {
			var createdOn, trackedFrom time.Time
			if err := rows.Scan(&createdOn, &trackedFrom); err != nil {
				t.Fatal(err)
			}
			if want := kpiperiod.TrackedFrom(f, year, createdOn.UTC()); !want.Equal(trackedFrom.UTC()) {
				t.Errorf("%s created %s: tracked from sql %s go %s", f, createdOn.Format(time.DateOnly), trackedFrom, want)
			}
		}
		if err := rows.Err(); err != nil {
			t.Fatal(err)
		}
	}
	var ach *float64
	if err := db.App.QueryRow(ctx, `SELECT progress_kpi_achievement(NULL, 10, 5)`).Scan(&ach); err != nil || ach == nil || *ach != 50 {
		t.Errorf("NULL baseline counts as 0: %v %v", ach, err)
	}
	if err := db.App.QueryRow(ctx, `SELECT progress_kpi_achievement(0, NULL, 5)`).Scan(&ach); err != nil || ach != nil {
		t.Errorf("NULL target → NULL: %v %v", ach, err)
	}
}
