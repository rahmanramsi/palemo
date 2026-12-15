package objectives

import (
	"time"

	"github.com/palemo/palemo/v2/api/internal/kpiperiod"
	"github.com/palemo/palemo/v2/api/internal/progress"
)

type Trend struct {
	Last          kpiperiod.Period
	LastValue     float64
	Previous      *kpiperiod.Period
	PreviousValue *float64
	Delta         *float64
	Improving     *bool
}

func TrendOf(f kpiperiod.Frequency, dir progress.Direction, vals []kpiperiod.Value) *Trend {
	var last, prev *kpiperiod.Value
	for i := range vals {
		v := &vals[i]
		if !isPeriodStartOf(f, v.Start) {
			continue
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

func isPeriodStartOf(f kpiperiod.Frequency, d time.Time) bool {
	p, ok := kpiperiod.PeriodOf(f, d)
	return ok && p.Start.Equal(d)
}
