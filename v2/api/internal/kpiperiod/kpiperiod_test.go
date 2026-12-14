package kpiperiod_test

import (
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
	// Feb 21: 7 days left (Feb 22..28 window) → not yet due; January ended
	// Jan 31, overdue from Feb 7.
	s := kpiperiod.CheckinStatus(M, 2027, d(2027, 2, 21), nil)
	if s.Due || !s.Overdue || s.MissingCount != 1 || s.DuePeriod == nil || s.DuePeriod.Label != "2027-01" {
		t.Fatalf("Feb 21 = %+v", s)
	}
	// Feb 22 with January filled: February due.
	s = kpiperiod.CheckinStatus(M, 2027, d(2027, 2, 22), []time.Time{d(2027, 1, 1)})
	if !s.Due || s.Overdue || s.MissingCount != 0 || s.DuePeriod.Label != "2027-02" || !s.Needs() {
		t.Fatalf("Feb 22 = %+v", s)
	}
	// Feb 1..6: January just ended, missing and not overdue yet (Jan 31 +
	// 7 = Feb 7) → due (window end − 6 … end + 6).
	for day := 1; day <= 6; day++ {
		s = kpiperiod.CheckinStatus(M, 2027, d(2027, 2, day), nil)
		if !s.Due || s.Overdue || s.MissingCount != 1 || s.DuePeriod == nil || s.DuePeriod.Label != "2027-01" {
			t.Fatalf("Feb %d = %+v", day, s)
		}
	}
	// Feb 6 with January filled: nothing due (February not in its last week).
	s = kpiperiod.CheckinStatus(M, 2027, d(2027, 2, 6), []time.Time{d(2027, 1, 1)})
	if s.Needs() || s.DuePeriod != nil {
		t.Fatalf("Feb 6 filled = %+v", s)
	}
	// Year boundary: December of the objective year is due Jan 1..6 of the
	// next year; a KPI of the next year is not due for it.
	for day := 1; day <= 6; day++ {
		s = kpiperiod.CheckinStatus(M, 2027, d(2028, 1, day), nil)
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
	// Quarterly in May: Q1 missing → overdue; Q2 not in its last week.
	s = kpiperiod.CheckinStatus(kpiperiod.Quarterly, 2027, d(2027, 5, 15), nil)
	if s.Due || !s.Overdue || s.Current == nil || s.Current.Label != "2027-Q2" {
		t.Fatalf("Q May = %+v", s)
	}
	// After the grace window an old year is never flagged.
	s = kpiperiod.CheckinStatus(M, 2027, d(2028, 2, 1), nil)
	if s.Needs() || s.MissingCount != 12 || s.Current != nil {
		t.Fatalf("2028-02-01 = %+v", s)
	}
	// Within the grace window December is overdue from Jan 7.
	s = kpiperiod.CheckinStatus(M, 2027, d(2028, 1, 7), nil)
	if !s.Overdue || s.DuePeriod.Label != "2027-01" {
		t.Fatalf("2028-01-07 = %+v", s)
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
