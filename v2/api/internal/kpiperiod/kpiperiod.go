package kpiperiod

import (
	"math"
	"strconv"
	"strings"
	"time"
)

type Frequency string

const (
	Monthly   Frequency = "monthly"
	Quarterly Frequency = "quarterly"
	Yearly    Frequency = "yearly"
)

const DefaultFrequency = Monthly

func (f Frequency) Valid() bool { return f == Monthly || f == Quarterly || f == Yearly }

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

func (f Frequency) Count() int {
	if m := f.Months(); m > 0 {
		return 12 / m
	}
	return 0
}

type Aggregation string

const (
	Sum     Aggregation = "sum"
	Average Aggregation = "average"
	Latest  Aggregation = "latest"
)

func (a Aggregation) Valid() bool { return a == Sum || a == Average || a == Latest }

func IsPercentUnit(unit string) bool {
	switch strings.ToLower(strings.TrimSpace(unit)) {
	case "%", "persen", "percent", "pct":
		return true
	}
	return false
}

func DefaultAggregation(unit string) Aggregation {
	if IsPercentUnit(unit) {
		return Average
	}
	return Sum
}

func NormalizePercent(v float64) (out float64, scaled bool) {
	if math.IsNaN(v) || math.IsInf(v, 0) {
		return v, false
	}
	if math.Abs(v) <= 1 {
		return Round4(v * 100), true
	}
	return Round4(v), false
}

func Round4(v float64) float64 { return math.Round(v*1e4) / 1e4 }

func Date(year int, month time.Month, day int) time.Time {
	return time.Date(year, month, day, 0, 0, 0, 0, time.UTC)
}

func Today(now time.Time, loc *time.Location) time.Time {
	if loc == nil {
		loc = time.UTC
	}
	y, m, d := now.In(loc).Date()
	return Date(y, m, d)
}

func wholeDaysFromTo(a, b time.Time) int { return int(b.Sub(a).Hours() / 24) }

type Period struct {
	Start time.Time
	End   time.Time
	Index int
	Label string
}

func (p Period) StartString() string { return p.Start.Format(time.DateOnly) }

func (p Period) EndString() string { return p.End.Format(time.DateOnly) }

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

func PeriodOf(f Frequency, d time.Time) (Period, bool) {
	m := f.Months()
	if m == 0 {
		return Period{}, false
	}
	return Nth(f, d.Year(), (int(d.Month())-1)/m+1)
}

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

func Current(f Frequency, year int, today time.Time) (Period, bool) {
	if today.Year() != year {
		return Period{}, false
	}
	return PeriodOf(f, today)
}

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

const (
	DueWindowDays    = 7
	OverdueAfterDays = 7
	OverdueGraceDays = 31
)

func DuePeriod(f Frequency, year int, today time.Time) (Period, bool) {
	cur, ok := PeriodOf(f, today)
	if !ok {
		return Period{}, false
	}
	if wholeDaysFromTo(today, cur.End) < DueWindowDays {
		if cur.Start.Year() != year {
			return Period{}, false
		}
		return cur, true
	}
	prevEnd := cur.Start.AddDate(0, 0, -1)
	if wholeDaysFromTo(prevEnd, today) >= OverdueAfterDays {
		return Period{}, false
	}
	prev, ok := PeriodOf(f, prevEnd)
	if !ok || prev.Start.Year() != year {
		return Period{}, false
	}
	return prev, true
}

func OverdueCount(f Frequency, year int, today time.Time) int {
	if f.Count() == 0 || today.After(Date(year, time.December, 31).AddDate(0, 0, OverdueGraceDays)) {
		return 0
	}
	n := 0
	for _, p := range Periods(f, year) {
		if wholeDaysFromTo(p.End, today) >= OverdueAfterDays {
			n++
		}
	}
	return n
}

const LastPeriodGraceDays = 6

func OpenForActuals(f Frequency, year int, p Period, today time.Time) bool {
	if year >= today.Year() {
		return true
	}
	return p.Index == f.Count() && !today.After(p.End.AddDate(0, 0, LastPeriodGraceDays))
}

func AnyOpenForActuals(f Frequency, year int, today time.Time) bool {
	last, ok := Nth(f, year, f.Count())
	return ok && OpenForActuals(f, year, last, today)
}

type Status struct {
	Current      *Period
	Due          bool
	Overdue      bool
	MissingCount int
	DuePeriod    *Period
	TrackedFrom  time.Time
	ToFill       []PeriodToFill
}

type PeriodToFill struct {
	Period  Period
	Overdue bool
	Closed  bool
}

func (s Status) Needs() bool { return s.Due || s.Overdue }

func (s Status) FillableBy(admin bool) []PeriodToFill {
	out := make([]PeriodToFill, 0, len(s.ToFill))
	for _, p := range s.ToFill {
		if admin || !p.Closed {
			out = append(out, p)
		}
	}
	return out
}

func YearStart(year int) time.Time { return Date(year, time.January, 1) }

func TrackedFrom(f Frequency, year int, createdOn time.Time) time.Time {
	yearStart := YearStart(year)
	if !createdOn.After(yearStart) {
		return yearStart
	}
	p, ok := PeriodOf(f, createdOn)
	if !ok {
		return yearStart
	}
	return p.Start
}

func CheckinStatus(f Frequency, year int, today, trackedFrom time.Time, have []time.Time) Status {
	s := Status{TrackedFrom: trackedFrom}
	hasCheckin := make(map[string]bool, len(have))
	for _, d := range have {
		hasCheckin[d.Format(time.DateOnly)] = true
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
		if p.Start.Before(trackedFrom) || hasCheckin[p.StartString()] {
			continue
		}
		s.MissingCount++
		s.ToFill = append(s.ToFill, PeriodToFill{Period: p, Overdue: p.Index <= overdue, Closed: !OpenForActuals(f, year, p, today)})
		if p.Index <= overdue && !s.Overdue {
			s.Overdue = true
			dp := p
			s.DuePeriod = &dp
		}
	}
	if dp, ok := DuePeriod(f, year, today); ok && !dp.Start.Before(trackedFrom) && !hasCheckin[dp.StartString()] {
		s.Due = true
		if s.DuePeriod == nil {
			s.DuePeriod = &dp
		}
		if dp.Index > completed {
			s.ToFill = append(s.ToFill, PeriodToFill{Period: dp})
		}
	}
	if !s.Needs() {
		s.ToFill = nil
	}
	return s
}

type Value struct {
	Start time.Time
	Value float64
}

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
	default:
		for _, x := range vs {
			v += x.Value
		}
	}
	return &v
}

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
