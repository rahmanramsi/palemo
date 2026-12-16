package tasks

import (
	"slices"
	"time"
)

const (
	FrequencyDaily   = "daily"
	FrequencyWeekly  = "weekly"
	FrequencyMonthly = "monthly"

	NonWorkingDayNone = "none"
	NonWorkingDayNext = "next_working_day"

	recurrenceLookbackDays  = 62
	recurrenceLookaheadDays = 400
)

type Rule struct {
	Frequency     string
	Weekdays      []int
	MonthDay      int
	NonWorkingDay string
	Start         time.Time
	End           *time.Time
}

func civil(t time.Time) time.Time {
	return time.Date(t.Year(), t.Month(), t.Day(), 0, 0, 0, 0, time.UTC)
}

func LocalDate(now time.Time, loc *time.Location) time.Time { return civil(now.In(loc)) }

func isoWeekday(d time.Time) int {
	if d.Weekday() == time.Sunday {
		return 7
	}
	return int(d.Weekday())
}

func lastDayOfMonth(d time.Time) int {
	return time.Date(d.Year(), d.Month()+1, 0, 0, 0, 0, 0, time.UTC).Day()
}

func (r Rule) matches(d time.Time) bool {
	switch r.Frequency {
	case FrequencyDaily:
		return true
	case FrequencyWeekly:
		return slices.Contains(r.Weekdays, isoWeekday(d))
	case FrequencyMonthly:
		return d.Day() == min(r.MonthDay, lastDayOfMonth(d))
	}
	return false
}

func (r Rule) shift(d time.Time) time.Time {
	if r.NonWorkingDay != NonWorkingDayNext {
		return d
	}
	switch d.Weekday() {
	case time.Saturday:
		return d.AddDate(0, 0, 2)
	case time.Sunday:
		return d.AddDate(0, 0, 1)
	}
	return d
}

func (r Rule) occurrenceOn(raw time.Time) (time.Time, bool) {
	raw = civil(raw)
	start := civil(r.Start)
	if raw.Before(start) || !r.matches(raw) {
		return time.Time{}, false
	}
	d := r.shift(raw)
	if r.End != nil && d.After(civil(*r.End)) {
		return time.Time{}, false
	}
	return d, true
}

func (r Rule) Due(today time.Time, last *time.Time) (time.Time, bool) {
	today = civil(today)
	var best time.Time
	found := false
	for i := 0; i <= recurrenceLookbackDays; i++ {
		d, ok := r.occurrenceOn(today.AddDate(0, 0, -i))
		if !ok || d.After(today) || (last != nil && !d.After(civil(*last))) {
			continue
		}
		if !found || d.After(best) {
			best, found = d, true
		}
	}
	return best, found
}

func (r Rule) Next(from time.Time) (time.Time, bool) {
	from = civil(from)
	var best time.Time
	found := false
	for i := -2; i <= recurrenceLookaheadDays; i++ {
		raw := from.AddDate(0, 0, i)
		if found && raw.After(best) {
			break
		}
		d, ok := r.occurrenceOn(raw)
		if !ok || d.Before(from) {
			continue
		}
		if !found || d.Before(best) {
			best, found = d, true
		}
	}
	return best, found
}
