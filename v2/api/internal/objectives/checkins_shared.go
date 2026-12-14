package objectives

import (
	"context"
	"math"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/kpiperiod"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/progress"
)

// Package 5 (KPI check-ins) entry points shared with internal/kpiimport.
// Signatures fixed by the contract pass (contract-plan5.md); worker A
// implements the bodies and owns this file. Worker B calls them inside the
// import transaction, after authorizing the import at division level.

// Problem codes (documented in openapi.yaml upsertKpiCheckin / KpiUpdate).
const (
	// CodeKpiNotCheckinSource: check-ins on a KPI whose actual source is
	// not "checkins" (422).
	CodeKpiNotCheckinSource = "kpi_not_checkin_source"
	// CodeKpiHasCheckins: changing a KPI's frequency (or its objective's
	// year) while it has check-ins (409).
	CodeKpiHasCheckins = "kpi_has_checkins"
)

// SourceCheckins is the KpiActualSourceInput/V2 value "checkins" (the
// progress.Source of a check-in KPI; actual = kpiperiod.Aggregate).
const SourceCheckins = progress.SourceCheckins

// CheckinInput is one validated check-in upsert (value in the KPI unit,
// percent points for "%"; note trimmed, nil when empty).
type CheckinInput struct {
	KpiID       uuid.UUID
	PeriodStart time.Time // calendar date, 00:00 UTC
	Value       float64
	Note        *string
}

// Checkin is one stored check-in (contract KpiCheckin).
type Checkin struct {
	ID            uuid.UUID
	KpiID         uuid.UUID
	Period        kpiperiod.Period
	Value         float64
	Note          *string
	CreatedBy     uuid.UUID
	CreatedByName string // "" when the user no longer exists
	UpdatedBy     uuid.UUID
	CreatedAt     time.Time
	UpdatedAt     time.Time
	Version       int32
}

// UpsertCheckinTx records the value of one period of a KPI inside tx (the
// tenant transaction; the tenant and actor come from the principal in ctx).
// It does NOT authorize (callers do: the checkin endpoints with
// ActionKpiUpdateActual on the KPI, the importer at division level). It
// share-locks the objective (year) and locks the KPI row, checks the KPI is
// live with actual source "checkins" (CodeKpiNotCheckinSource), validates
// PeriodStart with kpiperiod.ParseStart against the KPI frequency and
// objective year (field period_start invalid_period) and today (out_of_range
// for a future period), inserts or replaces the value/note (version+1 on
// replace), bumps the KPI version (objective activity), and audits
// kpi.checkin_upsert with before/after {checkin: {period_start, value,
// frequency, note_bytes, note_sha256}} on the KPI entity. created reports an insert.
// Errors are apperr errors with field codes the importer maps to issues.
func UpsertCheckinTx(ctx context.Context, tx pgx.Tx, in CheckinInput, today time.Time) (c Checkin, created bool, err error) {
	return upsertCheckin(ctx, tx, in, today, nil)
}

// KPIRules are the KPI fields whose cross-field rules the single-record
// endpoints and the importer share.
type KPIRules struct {
	Unit         string
	Baseline     *float64
	Target       *float64
	Direction    progress.Direction
	Source       progress.Source // includes SourceCheckins
	Frequency    kpiperiod.Frequency
	Aggregation  kpiperiod.Aggregation
	TrackingOnly bool
	Actual       *float64 // a manual actual, nil when absent
}

// MaxNumber is the bound of KPI numbers (baseline, target, actual, check-in
// values): |x| ≤ 1e12 (contract, numeric(18,4) CHECKs).
const MaxNumber = 1e12

// ValidateKPIRules returns the field errors of createKpi/updateKpi for r
// (codes as in the contract): enum values not_allowed; numbers out_of_range
// beyond ±1e12; actual with a non-manual source → kpi_actual_read_only on
// actual; tasks_done_percent baseline/target 0..100 out_of_range; a target
// equal to the baseline (nil baseline = 0) → kpi_target_equals_baseline on
// target; a target on the wrong side of the baseline for the direction →
// out_of_range on target; a scored check-in sum KPI with a non-zero baseline
// → kpi_sum_baseline_not_zero on baseline. Empty when valid. A nil target (monitoring KPI)
// skips the target rules.
func ValidateKPIRules(r KPIRules) []apperr.FieldError {
	var out []apperr.FieldError
	add := func(field, code, msg string) {
		out = append(out, apperr.FieldError{Field: field, Code: code, Message: msg})
	}
	if !r.Source.Valid() {
		add("actual_source", "not_allowed", "Unknown actual source.")
	}
	if r.Direction != progress.HigherIsBetter && r.Direction != progress.LowerIsBetter {
		add("direction", "not_allowed", "Unknown direction.")
	}
	if !r.Frequency.Valid() {
		add("frequency", "not_allowed", "Unknown frequency.")
	}
	if !r.Aggregation.Valid() {
		add("aggregation", "not_allowed", "Unknown aggregation.")
	}
	bad := func(p *float64) bool {
		return p != nil && (math.IsNaN(*p) || math.IsInf(*p, 0) || math.Abs(*p) > MaxNumber)
	}
	for _, f := range []struct {
		name string
		v    *float64
	}{{"baseline", r.Baseline}, {"target", r.Target}, {"actual", r.Actual}} {
		if bad(f.v) {
			add(f.name, "out_of_range", "Must be between -1e12 and 1e12.")
		}
	}
	if len(out) > 0 {
		return out
	}
	if r.Source != progress.SourceManual && r.Actual != nil {
		add("actual", CodeKpiActualReadOnly, "The actual value is computed for this KPI (tasks or check-ins).")
	}
	if r.Source == progress.SourceTasksDonePercent {
		if r.Baseline != nil && (*r.Baseline < 0 || *r.Baseline > 100) {
			add("baseline", "out_of_range", "Must be 0 to 100 for tasks_done_percent.")
		}
		if r.Target != nil && (*r.Target < 0 || *r.Target > 100) {
			add("target", "out_of_range", "Must be 0 to 100 for tasks_done_percent.")
		}
	}
	if r.Target == nil || len(out) > 0 {
		return out
	}
	if r.Source == progress.SourceCheckins && r.Aggregation == kpiperiod.Sum && !r.TrackingOnly &&
		r.Baseline != nil && *r.Baseline != 0 {
		// The actual of a sum KPI is the year-to-date total of its
		// check-ins (it starts at 0 every year); achievement
		// (actual − baseline) ÷ (target − baseline) and the expected line
		// baseline + (target − baseline) × i ÷ N are only consistent with it
		// when the baseline is 0.
		add("baseline", CodeKpiSumBaselineNotZero, "A KPI that sums its check-ins starts every year at 0: leave the baseline empty or 0.")
		return out
	}
	b, t := 0.0, *r.Target
	if r.Baseline != nil {
		b = *r.Baseline
	}
	switch {
	case t == b:
		add("target", CodeKpiTargetEqualsBaseline, "The target must differ from the baseline.")
	case (r.Direction == progress.HigherIsBetter && t < b) || (r.Direction == progress.LowerIsBetter && t > b):
		// The achievement formula is direction-independent (the sign of
		// target − baseline inverts it), so the direction must agree with it.
		add("target", "out_of_range", "The target must be above the baseline for higher_is_better and below it for lower_is_better.")
	}
	return out
}
