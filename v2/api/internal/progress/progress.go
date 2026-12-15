package progress

import (
	"time"

	"github.com/palemo/palemo/v2/api/internal/kpiperiod"
)

type Risk string

const (
	OnTrack     Risk = "on_track"
	AtRisk      Risk = "at_risk"
	Late        Risk = "late"
	NotMeasured Risk = "not_measured"
)

func (r Risk) Valid() bool { return r == OnTrack || r == AtRisk || r == Late || r == NotMeasured }

const Tolerance = 10.0

var Location = time.FixedZone("Asia/Jakarta", 7*60*60)

func DateOf(t time.Time, loc *time.Location) time.Time {
	if loc == nil {
		loc = Location
	}
	y, m, d := t.In(loc).Date()
	return time.Date(y, m, d, 0, 0, 0, 0, time.UTC)
}

func Date(year int, month time.Month, day int) time.Time {
	return time.Date(year, month, day, 0, 0, 0, 0, time.UTC)
}

func Days(a, b time.Time) int {
	return int(b.Sub(a).Hours() / 24)
}

func Rule(progress *float64, elapsed float64, pastEnd bool) Risk {
	p := 0.0
	if progress != nil {
		p = *progress
	}
	switch {
	case pastEnd && p < 100:
		return Late
	case p < elapsed-Tolerance:
		return AtRisk
	default:
		return OnTrack
	}
}

func YearElapsed(year int, today time.Time) float64 {
	first, last := Date(year, time.January, 1), Date(year, time.December, 31)
	switch {
	case today.Before(first):
		return 0
	case today.After(last):
		return 100
	}
	return float64(Days(first, today)+1) / float64(Days(first, last)+1) * 100
}

func YearPastEnd(year int, today time.Time) bool {
	return today.After(Date(year, time.December, 31))
}

func IsPastYear(year int, today time.Time) bool { return year < today.Year() }

func SpanElapsed(start, finish, today time.Time) float64 {
	switch {
	case !today.After(start):
		return 0
	case !today.Before(finish):
		return 100
	}
	return float64(Days(start, today)) / float64(Days(start, finish)) * 100
}

func SpanPastEnd(finish, today time.Time) bool { return today.After(finish) }

type Direction string

const (
	HigherIsBetter Direction = "higher_is_better"
	LowerIsBetter  Direction = "lower_is_better"
)

type Source string

const (
	SourceManual           Source = "manual"
	SourceTasksDone        Source = "tasks_done"
	SourceTasksDonePercent Source = "tasks_done_percent"
	SourceCheckins         Source = "checkins"
)

func (s Source) Valid() bool {
	return s == SourceManual || s == SourceTasksDone || s == SourceTasksDonePercent || s == SourceCheckins
}

func Actual(src Source, stored *float64, done, total int) *float64 {
	switch src {
	case SourceTasksDone:
		v := float64(done)
		return &v
	case SourceTasksDonePercent:
		if total <= 0 {
			return nil
		}
		v := float64(done) / float64(total) * 100
		return &v
	default:
		return stored
	}
}

func KPIAchievement(baseline, target float64, actual *float64) *float64 {
	if actual == nil || target == baseline {
		return nil
	}
	v := (*actual - baseline) / (target - baseline) * 100
	v = max(-MaxAchievement, min(MaxAchievement, v))
	return &v
}

const MaxAchievement = 1e12

const AchievementCapPercent = 120.0

func CappedKPIAchievement(achievement *float64) *float64 {
	if achievement == nil || *achievement <= AchievementCapPercent {
		return achievement
	}
	v := AchievementCapPercent
	return &v
}

func YearRisk(achievement *float64, year int, today time.Time) Risk {
	return RiskAt(achievement, YearElapsed(year, today), year, today)
}

func KPIRisk(achievement *float64, year int, today time.Time) Risk {
	return YearRisk(achievement, year, today)
}

type Weighted struct {
	Weight      int
	Achievement *float64
	Monitoring  bool
}

type Coverage struct {
	Scored, Measured, MeasuredWeight int
}

func ObjectiveAchievement(kpis []Weighted) *float64 {
	a, _ := ObjectiveAchievementCoverage(kpis)
	return a
}

func ObjectiveAchievementCoverage(kpis []Weighted) (*float64, Coverage) {
	var sum, weights float64
	var c Coverage
	for _, k := range kpis {
		if k.Monitoring {
			continue
		}
		c.Scored++
		if k.Achievement == nil {
			continue
		}
		c.Measured++
		c.MeasuredWeight += k.Weight
		weights += float64(k.Weight)
		sum += float64(k.Weight) * *CappedKPIAchievement(k.Achievement)
	}
	if c.Measured == 0 || weights <= 0 {
		return nil, c
	}
	v := sum / weights
	return &v, c
}

func Monitoring(trackingOnly bool, target *float64) bool { return trackingOnly || target == nil }

func ActualOf(src Source, stored *float64, done, total int, checkinActual *float64) *float64 {
	if src == SourceCheckins {
		return checkinActual
	}
	return Actual(src, stored, done, total)
}

func KPIAchievementOf(baseline, target, actual *float64) *float64 {
	if target == nil {
		return nil
	}
	b := 0.0
	if baseline != nil {
		b = *baseline
	}
	return KPIAchievement(b, *target, actual)
}

func RiskAt(achievement *float64, expected float64, year int, today time.Time) Risk {
	pastEnd := YearPastEnd(year, today)
	if achievement == nil && !pastEnd {
		return NotMeasured
	}
	return Rule(achievement, expected, pastEnd)
}

func KPIRiskOf(achievement *float64, year int, today time.Time, monitoring bool, src Source,
	agg kpiperiod.Aggregation, freq kpiperiod.Frequency) Risk {
	switch {
	case monitoring:
		return NotMeasured
	case src != SourceCheckins:
		return YearRisk(achievement, year, today)
	}
	return RiskAt(achievement, kpiperiod.ExpectedPercent(agg, freq, year, today), year, today)
}

func ObjectiveRisk(achievement *float64, year int, today time.Time) Risk {
	return KPIRisk(achievement, year, today)
}

func ProjectProgress(done, total int) float64 {
	if total <= 0 {
		return 0
	}
	return float64(done) / float64(total) * 100
}

func ProjectRisk(done, total int, start, finish, today time.Time) Risk {
	p := ProjectProgress(done, total)
	return Rule(&p, SpanElapsed(start, finish, today), SpanPastEnd(finish, today))
}
