// Package kpiperiod holds the pure period rules of KPI check-ins (owner
// decision 2026-12-13, package 5; coordinator adjustments R1, R4, R5, R10):
// the periods of a frequency within an objective year, the current period,
// the check-in due / overdue windows, the aggregation of check-in values into
// the KPI actual, the expected ("garis harapan") line, the default aggregation
// of a unit and the percent normalisation used by the Excel import.
//
// It is shared by internal/objectives (check-ins, KPI reads) and
// internal/kpiimport (Excel import/export) and imports nothing internal.
// Migration 000031 mirrors the date rules as SQL functions (kpi_period_*,
// progress_kpi_expected_percent); TestSQLMirrorParity checks both sides.
//
// Dates are calendar dates as time.Time at 00:00 UTC (the same convention as
// internal/progress: progress.DateOf / progress.Date). "today" is the date in
// the organization time zone; use Today.
//
// FROZEN after the contract pass: change only through a reported minimal edit
// (both implementers depend on it).
package kpiperiod

import (
	"math"
	"strconv"
	"strings"
	"time"
)

// Frequency is the contract schema KpiFrequency.
type Frequency string

const (
	Monthly   Frequency = "monthly"
	Quarterly Frequency = "quarterly"
	Yearly    Frequency = "yearly"
)

// DefaultFrequency is used when a KPI is created without a frequency.
const DefaultFrequency = Monthly

// Valid reports whether f is a known frequency.
func (f Frequency) Valid() bool { return f == Monthly || f == Quarterly || f == Yearly }

// Months is the length of one period in months (monthly 1, quarterly 3,
// yearly 12; 0 for an invalid frequency). SQL: kpi_period_months.
func (f Frequency) Months() int {
	switch f {
	case Monthly:
		return 1
	case Quarterly:
		return 3
	case Yearly:
		return 12
	}
	return 0
}

// Count is the number of periods in a year (12, 4, 1; 0 when invalid).
func (f Frequency) Count() int {
	if m := f.Months(); m > 0 {
		return 12 / m
	}
	return 0
}

// Aggregation is the contract schema KpiAggregation: how check-in values of
// the year become the KPI actual.
type Aggregation string

const (
	// Sum: total of the year's check-ins (counts, money, sessions).
	Sum Aggregation = "sum"
	// Average: mean of the year's check-ins (percentages, rates).
	Average Aggregation = "average"
	// Latest: the value of the most recent period that has a check-in.
	Latest Aggregation = "latest"
)

// Valid reports whether a is a known aggregation.
func (a Aggregation) Valid() bool { return a == Sum || a == Average || a == Latest }

// IsPercentUnit reports whether unit denotes a percentage ("%", "persen",
// "percent"; case and surrounding space ignored).
func IsPercentUnit(unit string) bool {
	switch strings.ToLower(strings.TrimSpace(unit)) {
	case "%", "persen", "percent", "pct":
		return true
	}
	return false
}

// DefaultAggregation is the aggregation of a KPI created without one (R10):
// a percentage unit → Average, anything else (including no unit) → Sum.
func DefaultAggregation(unit string) Aggregation {
	if IsPercentUnit(unit) {
		return Average
	}
	return Sum
}

// NormalizePercent converts a spreadsheet fraction to percent points for a
// percentage unit (owner file: 0.8 → 80, 1 → 100): values with |v| ≤ 1 are
// multiplied by 100; larger values are taken as already in percent points.
// The result is rounded to 4 decimals (the numeric(18,4) column). scaled
// reports whether the value was multiplied (the import reports a warning
// so the user can check it). Not used for non-percentage units.
func NormalizePercent(v float64) (out float64, scaled bool) {
	if math.IsNaN(v) || math.IsInf(v, 0) {
		return v, false
	}
	if math.Abs(v) <= 1 {
		return Round4(v * 100), true
	}
	return Round4(v), false
}

// Round4 rounds to 4 decimals, half away from zero (numeric(18,4)).
func Round4(v float64) float64 { return math.Round(v*1e4) / 1e4 }

// ---- dates ------------------------------------------------------------------

// Date builds a calendar date (00:00 UTC), like progress.Date.
func Date(year int, month time.Month, day int) time.Time {
	return time.Date(year, month, day, 0, 0, 0, 0, time.UTC)
}

// Today returns the calendar date of now in the organization time zone loc
// (UTC when nil) as 00:00 UTC of that day (progress.DateOf convention).
func Today(now time.Time, loc *time.Location) time.Time {
	if loc == nil {
		loc = time.UTC
	}
	y, m, d := now.In(loc).Date()
	return Date(y, m, d)
}

func days(a, b time.Time) int { return int(b.Sub(a).Hours() / 24) }

// ---- periods ----------------------------------------------------------------

// Period is one check-in period of a KPI year.
type Period struct {
	// Start is the first day (the check-in key `period_start`).
	Start time.Time
	// End is the last day (inclusive).
	End time.Time
	// Index is 1-based within the year (Jan = 1, Q1 = 1, the year = 1).
	Index int
	// Label is the canonical label: "2027-01", "2027-Q1", "2027".
	Label string
}

// StartString is Start formatted as a contract date (YYYY-MM-DD).
func (p Period) StartString() string { return p.Start.Format(time.DateOnly) }

// EndString is End formatted as a contract date (YYYY-MM-DD).
func (p Period) EndString() string { return p.End.Format(time.DateOnly) }

// Nth returns period i (1-based) of year; ok is false when i is out of range
// or f is invalid.
func Nth(f Frequency, year, i int) (Period, bool) {
	m := f.Months()
	if m == 0 || i < 1 || i > f.Count() {
		return Period{}, false
	}
	start := Date(year, time.Month((i-1)*m+1), 1)
	end := start.AddDate(0, m, -1)
	var label string
	switch f {
	case Monthly:
		label = start.Format("2006-01")
	case Quarterly:
		label = strconv.Itoa(year) + "-Q" + strconv.Itoa(i)
	default:
		label = strconv.Itoa(year)
	}
	return Period{Start: start, End: end, Index: i, Label: label}, true
}

// Periods returns all periods of year in order (nil when f is invalid).
func Periods(f Frequency, year int) []Period {
	n := f.Count()
	if n == 0 {
		return nil
	}
	out := make([]Period, 0, n)
	for i := 1; i <= n; i++ {
		p, _ := Nth(f, year, i)
		out = append(out, p)
	}
	return out
}

// PeriodOf returns the period of f that contains date d (any year). SQL:
// kpi_period_start / kpi_period_end.
func PeriodOf(f Frequency, d time.Time) (Period, bool) {
	m := f.Months()
	if m == 0 {
		return Period{}, false
	}
	return Nth(f, d.Year(), (int(d.Month())-1)/m+1)
}

// ParseStart validates a check-in `period_start` for a KPI of frequency f
// whose objective is of year: it must be the first day of one of the year's
// periods. ok is false otherwise (422 field period_start code invalid_period).
func ParseStart(f Frequency, year int, d time.Time) (Period, bool) {
	if d.Year() != year {
		return Period{}, false
	}
	p, ok := PeriodOf(f, d)
	if !ok || !p.Start.Equal(Date(d.Year(), d.Month(), d.Day())) {
		return Period{}, false
	}
	return p, true
}

// Current returns the period containing today when today is within year
// (ok false before Jan 1 or after Dec 31 of year).
func Current(f Frequency, year int, today time.Time) (Period, bool) {
	if today.Year() != year {
		return Period{}, false
	}
	return PeriodOf(f, today)
}

// Completed is the number of periods of year that have ended (End < today):
// 0 before or during the first period, Count after the year. SQL:
// kpi_periods_completed.
func Completed(f Frequency, year int, today time.Time) int {
	n := f.Count()
	switch {
	case n == 0 || today.Year() < year:
		return 0
	case today.Year() > year:
		return n
	}
	return (int(today.Month()) - 1) / f.Months()
}

// ---- check-in windows (R4, R5) ------------------------------------------------

const (
	// DueWindowDays: a check-in for the current period becomes due on the
	// 7th-last day of the period (End − 6 … End, inclusive).
	DueWindowDays = 7
	// OverdueAfterDays: a period without a check-in is overdue from End + 7.
	OverdueAfterDays = 7
	// OverdueGraceDays: overdue (and due) flags are only evaluated until
	// Dec 31 of the objective year + 31 days; afterwards an old year never
	// shows as "needs a check-in" (its missing periods stay visible in
	// MissingCount / the period table).
	OverdueGraceDays = 31
)

// DuePeriod returns the period of year whose check-in window contains
// today: End − 6 … End + 6, i.e. the current period during its last
// DueWindowDays days (End − today ≤ 6), or the previous period during the
// OverdueAfterDays − 1 days after it ended (today − End ≤ 6; from End + 7 it
// is overdue). Periods are at least a month long, so at most one period
// matches. SQL: kpi_checkin_due_period.
func DuePeriod(f Frequency, year int, today time.Time) (Period, bool) {
	cur, ok := PeriodOf(f, today)
	if !ok {
		return Period{}, false
	}
	if days(today, cur.End) < DueWindowDays {
		if cur.Start.Year() != year {
			return Period{}, false
		}
		return cur, true
	}
	prevEnd := cur.Start.AddDate(0, 0, -1)
	if days(prevEnd, today) >= OverdueAfterDays {
		return Period{}, false
	}
	prev, ok := PeriodOf(f, prevEnd)
	if !ok || prev.Start.Year() != year {
		return Period{}, false
	}
	return prev, true
}

// OverdueCount is the number of leading periods of year that are overdue
// when they have no check-in: periods with End + OverdueAfterDays ≤ today;
// 0 once today is past Dec 31 of year + OverdueGraceDays. Periods are
// consecutive from the first, so "some overdue period lacks a check-in" ⇔
// (number of check-ins among the first OverdueCount periods) < OverdueCount.
// SQL: kpi_periods_overdue.
func OverdueCount(f Frequency, year int, today time.Time) int {
	if f.Count() == 0 || today.After(Date(year, time.December, 31).AddDate(0, 0, OverdueGraceDays)) {
		return 0
	}
	n := 0
	for _, p := range Periods(f, year) {
		if days(p.End, today) >= OverdueAfterDays {
			n++
		}
	}
	return n
}

// Status is the check-in state of a KPI (contract Kpi.current_period,
// checkin_due, checkin_overdue, needs_checkin, missing_checkin_count,
// due_period_start).
type Status struct {
	// Current is the period containing today (nil outside the year).
	Current *Period
	// Due: the period in its check-in window (DuePeriod: the current
	// period's last 7 days or the previous period's 6 days after its end)
	// has no check-in.
	Due bool
	// Overdue: some period with End + OverdueAfterDays ≤ today has no
	// check-in (within the grace window).
	Overdue bool
	// MissingCount: completed periods (End < today) without a check-in.
	MissingCount int
	// DuePeriod: the period to fill now: the earliest overdue period without
	// a check-in when Overdue, else the DuePeriod when Due, else nil.
	DuePeriod *Period
}

// Needs is Due || Overdue (contract needs_checkin; filter needs_checkin=true).
func (s Status) Needs() bool { return s.Due || s.Overdue }

// CheckinStatus computes Status for a KPI of frequency f and objective year
// from the period starts that have a check-in (any order; starts not on a
// period of the year are ignored). Only meaningful for KPIs whose actual
// source is check-ins; callers report the zero Status otherwise.
func CheckinStatus(f Frequency, year int, today time.Time, have []time.Time) Status {
	var s Status
	got := make(map[string]bool, len(have))
	for _, d := range have {
		got[d.Format(time.DateOnly)] = true
	}
	if cur, ok := Current(f, year, today); ok {
		s.Current = &cur
	}
	completed := Completed(f, year, today)
	overdue := OverdueCount(f, year, today)
	for _, p := range Periods(f, year) {
		if p.Index > completed {
			break
		}
		if got[p.StartString()] {
			continue
		}
		s.MissingCount++
		if p.Index <= overdue && !s.Overdue {
			s.Overdue = true
			dp := p
			s.DuePeriod = &dp
		}
	}
	if dp, ok := DuePeriod(f, year, today); ok && !got[dp.StartString()] {
		s.Due = true
		if s.DuePeriod == nil {
			s.DuePeriod = &dp
		}
	}
	return s
}

// ---- values (R1) ----------------------------------------------------------------

// Value is one check-in value of a period (Start = period start).
type Value struct {
	Start time.Time
	Value float64
}

// Aggregate is the KPI actual derived from check-ins (actual source
// "checkins"): Sum → total, Average → mean, Latest → value of the latest
// period start. nil without values. Callers pass only the values of the
// objective year's periods.
func Aggregate(a Aggregation, vs []Value) *float64 {
	if len(vs) == 0 {
		return nil
	}
	var v float64
	switch a {
	case Average:
		for _, x := range vs {
			v += x.Value
		}
		v /= float64(len(vs))
	case Latest:
		last := vs[0]
		for _, x := range vs[1:] {
			if x.Start.After(last.Start) {
				last = x
			}
		}
		v = last.Value
	default: // Sum
		for _, x := range vs {
			v += x.Value
		}
	}
	return &v
}

// ToDate returns, for each period of the year in order, the aggregate of
// the values of that period and all earlier ones (the "actual to date" line
// of the KPI chart); nil while no value exists yet.
func ToDate(a Aggregation, f Frequency, year int, vs []Value) []*float64 {
	ps := Periods(f, year)
	out := make([]*float64, len(ps))
	for i, p := range ps {
		var upto []Value
		for _, x := range vs {
			if !x.Start.After(p.Start) {
				upto = append(upto, x)
			}
		}
		out[i] = Aggregate(a, upto)
	}
	return out
}

// Expected returns the expected KPI value at the end of each period of the
// year (R1 "garis harapan"): Sum → stepped cumulative baseline + (target −
// baseline) × i ÷ N; Average / Latest → target for every period. nil entries
// when the KPI has no target (monitoring). A nil baseline counts as 0.
func Expected(a Aggregation, f Frequency, year int, baseline, target *float64) []*float64 {
	ps := Periods(f, year)
	out := make([]*float64, len(ps))
	if target == nil {
		return out
	}
	b := 0.0
	if baseline != nil {
		b = *baseline
	}
	n := float64(len(ps))
	for i := range ps {
		v := *target
		if a == Sum {
			v = b + (*target-b)*float64(i+1)/n
		}
		out[i] = &v
	}
	return out
}

// ExpectedPercent is the expected achievement percent of a check-in KPI at
// today (R1), the value the risk rule compares the achievement with instead
// of the year-elapsed percent: Sum → completed periods ÷ periods × 100
// (stepped; 0 during the first period); Average / Latest → 100 (compared
// with the target directly). SQL: progress_kpi_expected_percent.
func ExpectedPercent(a Aggregation, f Frequency, year int, today time.Time) float64 {
	if a != Sum {
		return 100
	}
	n := f.Count()
	if n == 0 {
		return 0
	}
	return float64(Completed(f, year, today)) / float64(n) * 100
}
