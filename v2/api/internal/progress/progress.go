// Package progress holds the pure achievement, progress and risk rules of
// PLAN §2b and Q3 (KPI, objective, project). Every function takes "today"
// explicitly (a calendar date, see DateOf) so callers and tests control the
// clock. Migration 000008 mirrors the same rules as SQL functions
// (progress_kpi_achievement, progress_year_elapsed, progress_span_elapsed,
// progress_risk; migration 000026: progress_year_risk) for ?risk= filters in
// list queries; keep both in sync.
//
// Dates are time.Time values at 00:00 UTC of the calendar day (DateOf,
// Date); compare and subtract them only with the helpers here.
package progress

import (
	"time"

	"github.com/palemo/palemo/v2/api/internal/kpiperiod"
)

// Risk is the contract schema Risk.
type Risk string

const (
	OnTrack Risk = "on_track"
	AtRisk  Risk = "at_risk"
	Late    Risk = "late"
	// NotMeasured: an objective or KPI without an achievement (no KPI, or
	// no KPI with an actual) that is not late (YearRisk). Never a project risk.
	NotMeasured Risk = "not_measured"
)

// Valid reports whether r is a known risk value (for ?risk= filters).
func (r Risk) Valid() bool { return r == OnTrack || r == AtRisk || r == Late || r == NotMeasured }

// Tolerance is the Q3 margin in percentage points (initial proposal, to be
// re-evaluated with real data).
const Tolerance = 10.0

// Location is the organization time zone used for "today" (v1: one zone for
// every tenant; Asia/Jakarta has no DST, so a fixed zone needs no tzdata).
var Location = time.FixedZone("Asia/Jakarta", 7*60*60)

// DateOf returns the calendar date of t in loc (Location when nil) as
// 00:00 UTC of that day.
func DateOf(t time.Time, loc *time.Location) time.Time {
	if loc == nil {
		loc = Location
	}
	y, m, d := t.In(loc).Date()
	return time.Date(y, m, d, 0, 0, 0, 0, time.UTC)
}

// Date builds a calendar date (00:00 UTC).
func Date(year int, month time.Month, day int) time.Time {
	return time.Date(year, month, day, 0, 0, 0, 0, time.UTC)
}

// Days returns b − a in whole days for dates from DateOf/Date.
func Days(a, b time.Time) int {
	return int(b.Sub(a).Hours() / 24)
}

// Rule is the Q3 risk rule: past the end with progress < 100 → late;
// progress < elapsed − Tolerance → at_risk; otherwise on_track. A nil
// progress (nothing measured yet) counts as 0. SQL: progress_risk.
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

// YearElapsed is day-of-year ÷ days-in-year × 100 for today within year,
// 0 before the year and 100 after it. SQL: progress_year_elapsed.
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

// YearPastEnd reports whether today is after December 31 of year.
func YearPastEnd(year int, today time.Time) bool {
	return today.After(Date(year, time.December, 31))
}

// IsPastYear reports whether year is before today's year (objectives of a
// past year are read-only except for admins; authz.Resource.PastYear).
func IsPastYear(year int, today time.Time) bool { return year < today.Year() }

// SpanElapsed is (today − start) ÷ (finish − start) × 100 clamped to
// 0..100: 0 on or before start, 100 on or after finish (a one-day span is
// 0 on its day). SQL: progress_span_elapsed.
func SpanElapsed(start, finish, today time.Time) float64 {
	switch {
	case !today.After(start):
		return 0
	case !today.Before(finish):
		return 100
	}
	return float64(Days(start, today)) / float64(Days(start, finish)) * 100
}

// SpanPastEnd reports whether today is after finish.
func SpanPastEnd(finish, today time.Time) bool { return today.After(finish) }

// Direction is the direction of a KPI (contract KpiDirection).
type Direction string

const (
	HigherIsBetter Direction = "higher_is_better"
	LowerIsBetter  Direction = "lower_is_better"
)

// Source is the actual source of a KPI (contract KpiActualSource).
type Source string

const (
	SourceManual           Source = "manual"
	SourceTasksDone        Source = "tasks_done"
	SourceTasksDonePercent Source = "tasks_done_percent"
	// SourceCheckins (package 5): the actual is derived from the KPI's
	// periodic check-ins with its aggregation (kpiperiod.Aggregate).
	SourceCheckins Source = "checkins"
)

// Valid reports whether s is a known source (contract KpiActualSourceInput).
func (s Source) Valid() bool {
	return s == SourceManual || s == SourceTasksDone || s == SourceTasksDonePercent || s == SourceCheckins
}

// Actual returns the KPI actual value (Q12): the stored value for manual;
// the number of done tasks for tasks_done; done ÷ total × 100 for
// tasks_done_percent (nil when the KPI has no tasks). It is the reference of
// the single SQL definition progress_kpi_actual (migration 000021), used by
// every list/dashboard query; keep both in sync (TestSQLMirrorParity).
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

// KPIAchievement is (actual − baseline) ÷ (target − baseline) × 100, not
// clamped to 0..100 (only to the contract bound ±MaxAchievement); nil when
// actual is nil or target == baseline. The formula is
// direction-independent: for lower_is_better the target is below the
// baseline, so the negative denominator already inverts it (the contract's
// "inverted for lower_is_better"). SQL: progress_kpi_achievement (same
// clamp since migration 000021; TestSQLMirrorParity).
func KPIAchievement(baseline, target float64, actual *float64) *float64 {
	if actual == nil || target == baseline {
		return nil
	}
	v := (*actual - baseline) / (target - baseline) * 100
	// Contract bound of achievement (±1e12), applied per KPI on both sides so
	// weighted objective averages over mixed-sign extremes agree with SQL.
	v = max(-MaxAchievement, min(MaxAchievement, v))
	return &v
}

// MaxAchievement is the contract bound of KPI/objective achievement.
const MaxAchievement = 1e12

// AchievementCapPercent is the per-KPI cap applied before any aggregate
// (owner decision 2026-12-13 #2): objective achievement and risk, mission
// summary and dashboard averages use min(KPI achievement, 120); there is no
// lower bound. The KPI's own achievement and risk stay raw. This is the
// single definition: SQL aggregates receive it as the @achievement_cap
// parameter (never a second literal).
const AchievementCapPercent = 120.0

// CappedKPIAchievement is min(achievement, AchievementCapPercent); nil stays
// nil (a KPI without an achievement is not measured). SQL mirror: the
// `CASE WHEN ach > @achievement_cap THEN @achievement_cap ELSE ach END`
// expression of the aggregate queries.
func CappedKPIAchievement(achievement *float64) *float64 {
	if achievement == nil || *achievement <= AchievementCapPercent {
		return achievement
	}
	v := AchievementCapPercent
	return &v
}

// YearRisk is the risk of an objective or KPI of year: past the end of the
// year and not achieved → late (also when nothing is measured); otherwise a
// nil achievement → not_measured; otherwise Rule. SQL: progress_year_risk
// (migration 000026), used by every objective/KPI list and dashboard query.
func YearRisk(achievement *float64, year int, today time.Time) Risk {
	return RiskAt(achievement, YearElapsed(year, today), year, today)
}

// KPIRisk is YearRisk of a KPI of an objective year.
func KPIRisk(achievement *float64, year int, today time.Time) Risk {
	return YearRisk(achievement, year, today)
}

// Weighted is one KPI's weight (1..100), achievement (nil = no actual) and
// monitoring flag (R3: monitoring KPIs take no part in the objective).
type Weighted struct {
	Weight      int
	Achievement *float64
	Monitoring  bool
}

// Coverage is the measured share of an objective (R2): Scored = KPIs that
// are not monitoring; Measured = scored KPIs with an achievement;
// MeasuredWeight = Σ weights of the measured scored KPIs.
type Coverage struct {
	Scored, Measured, MeasuredWeight int
}

// ObjectiveAchievement is the weighted average of capped KPI achievements
// over the MEASURED SCORED KPIs only (R2, coordinator 2026-12-13; each KPI
// contributes CappedKPIAchievement, owner decision 2026-12-13):
// Σ(weight × capped) ÷ Σ(weight) over KPIs that are not monitoring and have
// an achievement — the weights are renormalised over what was measured,
// Coverage tells how much that is. nil when no scored KPI is measured. SQL:
// the aggregate queries (sum(weight × cach) / sum(weight) FILTER (cach IS
// NOT NULL), cach NULL for monitoring KPIs).
func ObjectiveAchievement(kpis []Weighted) *float64 {
	a, _ := ObjectiveAchievementCoverage(kpis)
	return a
}

// ObjectiveAchievementCoverage is ObjectiveAchievement plus its Coverage.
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

// ---- package 5: monitoring KPIs, check-in actuals, expected line ---------

// Monitoring reports whether a KPI is monitored only (R3, "Dipantau"):
// tracking_only or no target. SQL: progress_kpi_monitoring.
func Monitoring(trackingOnly bool, target *float64) bool { return trackingOnly || target == nil }

// ActualOf is the KPI actual for every source: the check-in aggregate
// (checkinActual, kpiperiod.Aggregate) for SourceCheckins, Actual
// otherwise. SQL: progress_kpi_value.
func ActualOf(src Source, stored *float64, done, total int, checkinActual *float64) *float64 {
	if src == SourceCheckins {
		return checkinActual
	}
	return Actual(src, stored, done, total)
}

// KPIAchievementOf is KPIAchievement with an optional baseline (nil = 0)
// and an optional target (nil → nil: a monitoring KPI without target has
// no achievement). SQL: progress_kpi_achievement (migration 000031).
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

// RiskAt is YearRisk with an explicit expected percent instead of the
// year-elapsed percent: late past Dec 31 when not achieved; nil →
// not_measured; otherwise Rule(achievement, expected).
func RiskAt(achievement *float64, expected float64, year int, today time.Time) Risk {
	pastEnd := YearPastEnd(year, today)
	if achievement == nil && !pastEnd {
		return NotMeasured
	}
	return Rule(achievement, expected, pastEnd)
}

// KPIRiskOf is the risk of a KPI (R1, R3): monitoring → not_measured (never
// late); check-in KPIs compare with kpiperiod.ExpectedPercent of their
// aggregation and frequency (sum: stepped completed periods; average /
// latest: 100); every other KPI is YearRisk. SQL: progress_kpi_risk.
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

// ObjectiveRisk is YearRisk of an objective of year.
func ObjectiveRisk(achievement *float64, year int, today time.Time) Risk {
	return KPIRisk(achievement, year, today)
}

// ProjectProgress is done ÷ total × 100 (0 when there are no tasks).
func ProjectProgress(done, total int) float64 {
	if total <= 0 {
		return 0
	}
	return float64(done) / float64(total) * 100
}

// ProjectRisk applies Rule to a project: progress = done ÷ total tasks,
// elapsed = SpanElapsed(start, finish), late after finish.
func ProjectRisk(done, total int, start, finish, today time.Time) Risk {
	p := ProjectProgress(done, total)
	return Rule(&p, SpanElapsed(start, finish, today), SpanPastEnd(finish, today))
}
