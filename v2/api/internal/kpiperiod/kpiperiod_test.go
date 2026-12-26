package kpiperiod_test

import (
	"slices"
	"testing"
	"time"

	"github.com/palemo/palemo/v2/api/internal/kpiperiod"
)

var d = kpiperiod.Date

func TestPeriods(t *testing.T) {
	q := kpiperiod.Periods(kpiperiod.Quarterly, 2027)
	if len(q) != 4 || q[1].Label != "2027-Q2" || !q[1].Start.Equal(d(2027, 4, 1)) || !q[1].End.Equal(d(2027, 6, 30)) {
		t.Fatalf("quarterly = %+v", q)
	}
	m := kpiperiod.Periods(kpiperiod.Monthly, 2028)
	if len(m) != 12 || m[1].Label != "2028-02" || !m[1].End.Equal(d(2028, 2, 29)) {
		t.Fatalf("monthly = %+v", m[1])
	}
	y := kpiperiod.Periods(kpiperiod.Yearly, 2027)
	if len(y) != 1 || y[0].Label != "2027" || !y[0].End.Equal(d(2027, 12, 31)) {
		t.Fatalf("yearly = %+v", y)
	}
	if _, ok := kpiperiod.ParseStart(kpiperiod.Quarterly, 2027, d(2027, 5, 1)); ok {
		t.Error("May 1 is not a quarter start")
	}
	if _, ok := kpiperiod.ParseStart(kpiperiod.Monthly, 2027, d(2028, 1, 1)); ok {
		t.Error("period outside the objective year accepted")
	}
	if p, ok := kpiperiod.ParseStart(kpiperiod.Quarterly, 2027, d(2027, 7, 1)); !ok || p.Index != 3 {
		t.Errorf("Q3 = %+v %v", p, ok)
	}
	if kpiperiod.Frequency("weekly").Valid() || kpiperiod.Periods("weekly", 2027) != nil {
		t.Error("invalid frequency accepted")
	}
}

func TestDefaultsAndPercent(t *testing.T) {
	if kpiperiod.DefaultAggregation(" % ") != kpiperiod.Average || kpiperiod.DefaultAggregation("kali") != kpiperiod.Sum ||
		kpiperiod.DefaultAggregation("") != kpiperiod.Sum {
		t.Error("R10 default aggregation")
	}
	for _, c := range []struct {
		in, want float64
		scaled   bool
	}{{0.8, 80, true}, {1, 100, true}, {0.123456, 12.3456, true}, {85, 85, false}, {-0.5, -50, true}} {
		if got, s := kpiperiod.NormalizePercent(c.in); got != c.want || s != c.scaled {
			t.Errorf("NormalizePercent(%v) = %v,%v want %v,%v", c.in, got, s, c.want, c.scaled)
		}
	}
}

func TestCheckinStatus(t *testing.T) {
	M := kpiperiod.Monthly
	s := kpiperiod.CheckinStatus(M, 2027, d(2027, 2, 21), kpiperiod.YearStart(2027), nil)
	if s.Due || !s.Overdue || s.MissingCount != 1 || s.DuePeriod == nil || s.DuePeriod.Label != "2027-01" {
		t.Fatalf("Feb 21 = %+v", s)
	}
	s = kpiperiod.CheckinStatus(M, 2027, d(2027, 2, 22), kpiperiod.YearStart(2027), []time.Time{d(2027, 1, 1)})
	if !s.Due || s.Overdue || s.MissingCount != 0 || s.DuePeriod.Label != "2027-02" || !s.Needs() {
		t.Fatalf("Feb 22 = %+v", s)
	}
	for day := 1; day <= 6; day++ {
		s = kpiperiod.CheckinStatus(M, 2027, d(2027, 2, day), kpiperiod.YearStart(2027), nil)
		if !s.Due || s.Overdue || s.MissingCount != 1 || s.DuePeriod == nil || s.DuePeriod.Label != "2027-01" {
			t.Fatalf("Feb %d = %+v", day, s)
		}
	}
	s = kpiperiod.CheckinStatus(M, 2027, d(2027, 2, 6), kpiperiod.YearStart(2027), []time.Time{d(2027, 1, 1)})
	if s.Needs() || s.DuePeriod != nil {
		t.Fatalf("Feb 6 filled = %+v", s)
	}
	for day := 1; day <= 6; day++ {
		s = kpiperiod.CheckinStatus(M, 2027, d(2028, 1, day), kpiperiod.YearStart(2027), nil)
		if !s.Due || s.DuePeriod.Label == "" {
			t.Fatalf("2028-01-%02d = %+v", day, s)
		}
		if p, ok := kpiperiod.DuePeriod(M, 2027, d(2028, 1, day)); !ok || p.Label != "2027-12" {
			t.Fatalf("DuePeriod 2028-01-%02d = %+v %v", day, p, ok)
		}
		if _, ok := kpiperiod.DuePeriod(M, 2028, d(2028, 1, day)); ok {
			t.Fatalf("DuePeriod(2028) 2028-01-%02d", day)
		}
	}
	if p, ok := kpiperiod.DuePeriod(kpiperiod.Quarterly, 2026, d(2026, 4, 3)); !ok || p.Label != "2026-Q1" {
		t.Fatalf("Q1 due on Apr 3 = %+v %v", p, ok)
	}
	if _, ok := kpiperiod.DuePeriod(kpiperiod.Quarterly, 2026, d(2026, 4, 7)); ok {
		t.Fatal("Q1 overdue (not due) on Apr 7")
	}
	s = kpiperiod.CheckinStatus(kpiperiod.Quarterly, 2027, d(2027, 5, 15), kpiperiod.YearStart(2027), nil)
	if s.Due || !s.Overdue || s.Current == nil || s.Current.Label != "2027-Q2" {
		t.Fatalf("Q May = %+v", s)
	}
	s = kpiperiod.CheckinStatus(M, 2027, d(2028, 2, 1), kpiperiod.YearStart(2027), nil)
	if s.Needs() || s.MissingCount != 12 || s.Current != nil {
		t.Fatalf("2028-02-01 = %+v", s)
	}
	s = kpiperiod.CheckinStatus(M, 2027, d(2028, 1, 7), kpiperiod.YearStart(2027), nil)
	if !s.Overdue || s.DuePeriod.Label != "2027-01" {
		t.Fatalf("2028-01-07 = %+v", s)
	}
}

func TestPeriodsEndingBeforeKPICreationAreNeverDueOrOverdue(t *testing.T) {
	M := kpiperiod.Monthly
	createdMidDecember := d(2026, 12, 14)
	from := kpiperiod.TrackedFrom(M, 2026, createdMidDecember)
	if !from.Equal(d(2026, 12, 1)) {
		t.Fatalf("tracked from = %s", from)
	}
	s := kpiperiod.CheckinStatus(M, 2026, d(2026, 12, 14), from, nil)
	if s.Needs() || s.MissingCount != 0 || s.DuePeriod != nil {
		t.Fatalf("created Dec 14, viewed Dec 14 = %+v", s)
	}
	s = kpiperiod.CheckinStatus(M, 2026, d(2026, 12, 26), from, nil)
	if !s.Due || s.Overdue || s.MissingCount != 0 || s.DuePeriod == nil || s.DuePeriod.Label != "2026-12" {
		t.Fatalf("created Dec 14, Dec window = %+v", s)
	}
	s = kpiperiod.CheckinStatus(M, 2026, d(2027, 1, 8), from, nil)
	if !s.Overdue || s.MissingCount != 1 || s.DuePeriod.Label != "2026-12" {
		t.Fatalf("created Dec 14, Jan 8 = %+v", s)
	}
	filledBeforeCreation := []time.Time{d(2026, 3, 1), d(2026, 11, 1)}
	s = kpiperiod.CheckinStatus(M, 2026, d(2027, 1, 8), from, filledBeforeCreation)
	if !s.Overdue || s.MissingCount != 1 {
		t.Fatalf("manual values before creation must not count as the December value: %+v", s)
	}
	if got := kpiperiod.TrackedFrom(kpiperiod.Quarterly, 2027, d(2027, 5, 20)); !got.Equal(d(2027, 4, 1)) {
		t.Fatalf("quarterly tracked from = %s", got)
	}
	if got := kpiperiod.TrackedFrom(M, 2027, d(2026, 11, 3)); !got.Equal(d(2027, 1, 1)) {
		t.Fatalf("created before the objective year = %s", got)
	}
	createdAfterYear := kpiperiod.TrackedFrom(M, 2026, d(2027, 1, 3))
	s = kpiperiod.CheckinStatus(M, 2026, d(2027, 1, 3), createdAfterYear, nil)
	if s.Needs() || s.MissingCount != 0 {
		t.Fatalf("KPI added after its objective year ended = %+v", s)
	}
}

func TestValues(t *testing.T) {
	f := func(v float64) *float64 { return &v }
	vs := []kpiperiod.Value{{Start: d(2027, 2, 1), Value: 3}, {Start: d(2027, 1, 1), Value: 1}}
	if got := kpiperiod.Aggregate(kpiperiod.Sum, vs); *got != 4 {
		t.Errorf("sum = %v", *got)
	}
	if got := kpiperiod.Aggregate(kpiperiod.Average, vs); *got != 2 {
		t.Errorf("avg = %v", *got)
	}
	if got := kpiperiod.Aggregate(kpiperiod.Latest, vs); *got != 3 {
		t.Errorf("latest = %v", *got)
	}
	if kpiperiod.Aggregate(kpiperiod.Sum, nil) != nil {
		t.Error("no values → nil")
	}
	td := kpiperiod.ToDate(kpiperiod.Sum, kpiperiod.Monthly, 2027, vs)
	if *td[0] != 1 || *td[1] != 4 || *td[11] != 4 {
		t.Errorf("to date = %v %v %v", *td[0], *td[1], *td[11])
	}
	ex := kpiperiod.Expected(kpiperiod.Sum, kpiperiod.Quarterly, 2027, nil, f(12))
	if *ex[0] != 3 || *ex[3] != 12 {
		t.Errorf("expected sum = %v %v", *ex[0], *ex[3])
	}
	ex = kpiperiod.Expected(kpiperiod.Average, kpiperiod.Monthly, 2027, f(10), f(80))
	if *ex[0] != 80 || *ex[11] != 80 {
		t.Errorf("expected avg = %v", *ex[0])
	}
	if kpiperiod.Expected(kpiperiod.Sum, kpiperiod.Monthly, 2027, nil, nil)[5] != nil {
		t.Error("no target → nil expected")
	}
	if got := kpiperiod.ExpectedPercent(kpiperiod.Sum, kpiperiod.Quarterly, 2027, d(2027, 7, 1)); got != 50 {
		t.Errorf("expected percent = %v", got)
	}
	if got := kpiperiod.ExpectedPercent(kpiperiod.Latest, kpiperiod.Quarterly, 2027, d(2027, 1, 1)); got != 100 {
		t.Errorf("expected percent latest = %v", got)
	}
}

func TestOnlyTheLastPeriodStaysOpenUntilSixJanuary(t *testing.T) {
	for _, f := range []kpiperiod.Frequency{kpiperiod.Monthly, kpiperiod.Quarterly, kpiperiod.Yearly} {
		for _, c := range []struct {
			today       time.Time
			last, other bool
		}{
			{d(2026, 12, 31), true, true},
			{d(2027, 1, 1), true, false},
			{d(2027, 1, 6), true, false},
			{d(2027, 1, 7), false, false},
		} {
			for _, p := range kpiperiod.Periods(f, 2026) {
				want := c.other
				if p.Index == f.Count() {
					want = c.last
				}
				if got := kpiperiod.OpenForActuals(f, 2026, p, c.today); got != want {
					t.Errorf("%s %s on %s: open = %v, want %v", f, p.Label, c.today.Format(time.DateOnly), got, want)
				}
			}
			if got := kpiperiod.AnyOpenForActuals(f, 2026, c.today); got != c.last {
				t.Errorf("%s any open on %s = %v, want %v", f, c.today.Format(time.DateOnly), got, c.last)
			}
		}
	}
}

func TestPeriodsToFill(t *testing.T) {
	from := d(2026, 1, 1)
	filledThrough := func(last int) []time.Time {
		var have []time.Time
		for m := 1; m <= last; m++ {
			have = append(have, d(2026, time.Month(m), 1))
		}
		return have
	}
	for _, c := range []struct {
		name  string
		today time.Time
		have  []time.Time
		want  []string
	}{
		{"nothing before the window", d(2026, 12, 10), filledThrough(11), nil},
		{"the current period in its window", d(2026, 12, 27), filledThrough(11), []string{"2026-12"}},
		{"a missed period before the current one", d(2026, 12, 27), filledThrough(10), []string{"2026-11 overdue", "2026-12"}},
		{"nothing once filled", d(2026, 12, 27), filledThrough(12), nil},
	} {
		s := kpiperiod.CheckinStatus(kpiperiod.Monthly, 2026, c.today, from, c.have)
		var got []string
		for _, p := range s.ToFill {
			label := p.Period.Label
			if p.Overdue {
				label += " overdue"
			}
			got = append(got, label)
		}
		if !slices.Equal(got, c.want) {
			t.Errorf("%s: %v, want %v", c.name, got, c.want)
		}
	}
}
