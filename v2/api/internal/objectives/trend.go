package objectives

import (
	"github.com/palemo/palemo/v2/api/internal/kpiperiod"
	"github.com/palemo/palemo/v2/api/internal/progress"
)

// Trend is the change between the latest check-in of a check-in KPI and the
// check-in before it (contract KpiTrend). It is derived from the check-in
// values every KPI read already loads (one lateral aggregate per statement),
// never from an extra query per KPI.
type Trend struct {
	// Last is the period of the latest check-in, LastValue its value.
	Last      kpiperiod.Period
	LastValue float64
	// Previous is the period of the latest check-in before Last (not
	// necessarily the adjacent period); nil with a single check-in.
	Previous      *kpiperiod.Period
	PreviousValue *float64
	// Delta is LastValue − PreviousValue rounded to 4 decimals (the
	// numeric(18,4) scale); nil without a previous check-in.
	Delta *float64
	// Improving is direction-aware: higher_is_better → Delta > 0;
	// lower_is_better → Delta < 0. nil without a previous check-in or when
	// the value did not change.
	Improving *bool
}

// TrendOf returns the trend of a check-in KPI of frequency f and direction
// dir from its check-in values (any order; values whose start is not a
// period start of f are ignored); nil without such values or when f is
// invalid. Monitoring KPIs get a trend too (their direction still says
// which way is better).
func TrendOf(f kpiperiod.Frequency, dir progress.Direction, vals []kpiperiod.Value) *Trend {
	var last, prev *kpiperiod.Value
	for i := range vals {
		v := &vals[i]
		if p, ok := kpiperiod.PeriodOf(f, v.Start); !ok || !p.Start.Equal(v.Start) {
			continue // not a period start of f (cannot happen: ParseStart validates writes)
		}
		switch {
		case last == nil || v.Start.After(last.Start):
			last, prev = v, last
		case !v.Start.Equal(last.Start) && (prev == nil || v.Start.After(prev.Start)):
			prev = v
		}
	}
	if last == nil {
		return nil
	}
	lp, _ := kpiperiod.PeriodOf(f, last.Start)
	t := &Trend{Last: lp, LastValue: last.Value}
	if prev == nil {
		return t
	}
	pp, _ := kpiperiod.PeriodOf(f, prev.Start)
	pv := prev.Value
	d := Round4(last.Value - prev.Value)
	t.Previous, t.PreviousValue, t.Delta = &pp, &pv, &d
	if d != 0 {
		up := d > 0
		if dir == progress.LowerIsBetter {
			up = !up
		}
		t.Improving = &up
	}
	return t
}
