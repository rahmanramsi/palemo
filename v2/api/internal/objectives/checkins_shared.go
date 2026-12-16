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

const (
	CodeKpiNotCheckinSource = "kpi_not_checkin_source"
	CodeKpiHasCheckins      = "kpi_has_checkins"
)

const SourceCheckins = progress.SourceCheckins

type CheckinInput struct {
	KpiID       uuid.UUID
	PeriodStart time.Time
	Value       float64
	Note        *string
	Evidence    []EvidenceDraft
}

type Checkin struct {
	ID            uuid.UUID
	KpiID         uuid.UUID
	Period        kpiperiod.Period
	Value         float64
	Note          *string
	CreatedBy     uuid.UUID
	CreatedByName string
	UpdatedBy     uuid.UUID
	CreatedAt     time.Time
	UpdatedAt     time.Time
	Version       int32
	EvidenceCount int32
	FeedbackCount int32
}

func UpsertCheckinTx(ctx context.Context, tx pgx.Tx, in CheckinInput, today time.Time) (c Checkin, created bool, err error) {
	return upsertCheckin(ctx, tx, in, today, nil)
}

type KPIRules struct {
	Unit         string
	Baseline     *float64
	Target       *float64
	Direction    progress.Direction
	Source       progress.Source
	Frequency    kpiperiod.Frequency
	Aggregation  kpiperiod.Aggregation
	TrackingOnly bool
	Actual       *float64
}

const MaxNumber = 1e12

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
	outsideNumberBounds := func(p *float64) bool {
		return p != nil && (math.IsNaN(*p) || math.IsInf(*p, 0) || math.Abs(*p) > MaxNumber)
	}
	for _, f := range []struct {
		name string
		v    *float64
	}{{"baseline", r.Baseline}, {"target", r.Target}, {"actual", r.Actual}} {
		if outsideNumberBounds(f.v) {
			add(f.name, "out_of_range", "Must be between -1e12 and 1e12.")
		}
	}
	if len(out) > 0 {
		return out
	}
	if r.Source != progress.SourceManual && r.Actual != nil {
		add("actual", CodeKpiActualReadOnly, "The actual value is computed for this KPI (tasks or period actuals).")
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
	if scoredCheckinSumWithNonZeroBaseline(r) {
		add("baseline", CodeKpiSumBaselineNotZero, "A KPI that sums its period actuals starts every year at 0: leave the baseline empty or 0.")
		return out
	}
	b, t := 0.0, *r.Target
	if r.Baseline != nil {
		b = *r.Baseline
	}
	switch {
	case t == b:
		add("target", CodeKpiTargetEqualsBaseline, "The target must differ from the baseline.")
	case targetOnWrongSideOfBaselineForDirection(r.Direction, t, b):
		add("target", "out_of_range", "The target must be above the baseline for higher_is_better and below it for lower_is_better.")
	}
	return out
}

func scoredCheckinSumWithNonZeroBaseline(r KPIRules) bool {
	return r.Source == progress.SourceCheckins && r.Aggregation == kpiperiod.Sum && !r.TrackingOnly &&
		r.Baseline != nil && *r.Baseline != 0
}

func targetOnWrongSideOfBaselineForDirection(dir progress.Direction, t, b float64) bool {
	return (dir == progress.HigherIsBetter && t < b) || (dir == progress.LowerIsBetter && t > b)
}
