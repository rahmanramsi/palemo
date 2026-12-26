package dashboard

import (
	"time"
	"uuid"

	"github.com/palemo/palemo/v2/api/internal/kpiperiod"
	"github.com/palemo/palemo/v2/api/internal/progress"
)

const monthsInYear = 12

type MonthPoint struct {
	Month       int
	Achievement *float64
	Expected    *float64
}

type yearKPI struct {
	ID               uuid.UUID
	Name             string
	ObjectiveID      uuid.UUID
	Weight           int
	Monitoring       bool
	Achievement      *float64
	Baseline, Target *float64
	Aggregation      kpiperiod.Aggregation
	Frequency        kpiperiod.Frequency
	Values           []kpiperiod.Value
	CountedFromTasks bool
}

func (k yearKPI) scoredAndMeasured() bool { return !k.Monitoring && k.Achievement != nil }

func monthReached(year int, today time.Time) int {
	switch {
	case today.Year() > year:
		return monthsInYear
	case today.Year() < year:
		return 1
	}
	return int(today.Month())
}

func (k yearKPI) knownByMonth(month, reached int) (values []kpiperiod.Value, lastPeriod int) {
	for _, v := range k.Values {
		p, ok := kpiperiod.PeriodOf(k.Frequency, v.Start)
		if !ok || min(int(p.End.Month()), reached) > month {
			continue
		}
		values = append(values, v)
		lastPeriod = max(lastPeriod, p.Index)
	}
	return values, lastPeriod
}

func lastMeasuredMonth(kpis []yearKPI, reached int) int {
	last := 0
	for _, k := range kpis {
		if !k.scoredAndMeasured() {
			continue
		}
		if k.CountedFromTasks {
			return reached
		}
		for _, v := range k.Values {
			if p, ok := kpiperiod.PeriodOf(k.Frequency, v.Start); ok {
				last = max(last, min(int(p.End.Month()), reached))
			}
		}
	}
	return last
}

func (k yearKPI) achievementIn(month, last, reached int) *float64 {
	switch {
	case !k.scoredAndMeasured() || month > last:
		return nil
	case month == last:
		return k.Achievement
	case k.CountedFromTasks:
		return nil
	}
	values, _ := k.knownByMonth(month, reached)
	return progress.KPIAchievementOf(k.Baseline, k.Target, kpiperiod.Aggregate(k.Aggregation, values))
}

func (k yearKPI) expectedAfterMonths(year, completedMonths, filledPeriod int) *float64 {
	if k.CountedFromTasks {
		share := float64(completedMonths) / monthsInYear * 100
		return &share
	}
	reachedPeriod := max(filledPeriod, completedMonths/max(1, k.Frequency.Months()))
	perPeriod := kpiperiod.Expected(k.Aggregation, k.Frequency, year, k.Baseline, k.Target)
	if reachedPeriod < 1 || reachedPeriod > len(perPeriod) {
		return nil
	}
	return progress.KPIAchievementOf(k.Baseline, k.Target, perPeriod[reachedPeriod-1])
}

func (k yearKPI) expectedNow(year int, today time.Time) *float64 {
	if !k.scoredAndMeasured() {
		return nil
	}
	_, filled := k.knownByMonth(monthsInYear, monthsInYear)
	return k.expectedAfterMonths(year, kpiperiod.Completed(kpiperiod.Monthly, year, today), filled)
}

func divisionAverage(kpis []yearKPI, of func(yearKPI) *float64) *float64 {
	var order []uuid.UUID
	weighted := map[uuid.UUID][]progress.Weighted{}
	for _, k := range kpis {
		if _, seen := weighted[k.ObjectiveID]; !seen {
			order = append(order, k.ObjectiveID)
		}
		weighted[k.ObjectiveID] = append(weighted[k.ObjectiveID],
			progress.Weighted{Weight: k.Weight, Achievement: of(k), Monitoring: k.Monitoring})
	}
	var sum float64
	n := 0
	for _, id := range order {
		if a := progress.ObjectiveAchievement(weighted[id]); a != nil {
			sum += *a
			n++
		}
	}
	if n == 0 {
		return nil
	}
	v := sum / float64(n)
	return &v
}

func monthPoints(kpis []yearKPI, year int, today time.Time) []MonthPoint {
	reached, completed := monthReached(year, today), kpiperiod.Completed(kpiperiod.Monthly, year, today)
	last := lastMeasuredMonth(kpis, reached)
	out := make([]MonthPoint, 0, monthsInYear)
	for month := 1; month <= monthsInYear; month++ {
		p := MonthPoint{Month: month}
		if month <= last {
			p.Achievement = divisionAverage(kpis, func(k yearKPI) *float64 { return k.achievementIn(month, last, reached) })
			p.Expected = divisionAverage(kpis, func(k yearKPI) *float64 {
				if k.achievementIn(month, last, reached) == nil {
					return nil
				}
				_, filled := k.knownByMonth(month, reached)
				return k.expectedAfterMonths(year, min(month, completed), filled)
			})
		} else {
			p.Expected = divisionAverage(kpis, func(k yearKPI) *float64 {
				if !k.scoredAndMeasured() {
					return nil
				}
				_, filled := k.knownByMonth(last, reached)
				return k.expectedAfterMonths(year, month, filled)
			})
		}
		out = append(out, p)
	}
	return out
}
