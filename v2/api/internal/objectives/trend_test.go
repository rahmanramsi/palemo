package objectives

import (
	"testing"
	"time"

	"github.com/palemo/palemo/v2/api/internal/kpiperiod"
	"github.com/palemo/palemo/v2/api/internal/progress"
)

func TestTrendOf(t *testing.T) {
	t.Parallel()
	d := func(m time.Month) time.Time { return time.Date(2026, m, 1, 0, 0, 0, 0, time.UTC) }
	v := func(m time.Month, x float64) kpiperiod.Value { return kpiperiod.Value{Start: d(m), Value: x} }
	tr, fa := true, false
	cases := []struct {
		name      string
		f         kpiperiod.Frequency
		dir       progress.Direction
		vals      []kpiperiod.Value
		nilTrend  bool
		last      string
		prev      string // "" = none
		delta     *float64
		improving *bool
	}{
		{name: "none", f: kpiperiod.Monthly, dir: progress.HigherIsBetter, nilTrend: true},
		{name: "single", f: kpiperiod.Monthly, dir: progress.HigherIsBetter, vals: []kpiperiod.Value{v(3, 5)}, last: "2026-03"},
		{name: "up higher better", f: kpiperiod.Monthly, dir: progress.HigherIsBetter,
			vals: []kpiperiod.Value{v(1, 70), v(2, 72.5)}, last: "2026-02", prev: "2026-01", delta: ptr(2.5), improving: &tr},
		{name: "down lower better", f: kpiperiod.Monthly, dir: progress.LowerIsBetter,
			vals: []kpiperiod.Value{v(1, 9), v(2, 7)}, last: "2026-02", prev: "2026-01", delta: ptr(-2), improving: &tr},
		{name: "up lower better", f: kpiperiod.Monthly, dir: progress.LowerIsBetter,
			vals: []kpiperiod.Value{v(1, 7), v(2, 9)}, last: "2026-02", prev: "2026-01", delta: ptr(2), improving: &fa},
		{name: "unchanged", f: kpiperiod.Monthly, dir: progress.HigherIsBetter,
			vals: []kpiperiod.Value{v(1, 4), v(2, 4)}, last: "2026-02", prev: "2026-01", delta: ptr(0)},
		{name: "gap and unordered", f: kpiperiod.Monthly, dir: progress.HigherIsBetter,
			vals: []kpiperiod.Value{v(5, 3), v(1, 1), v(3, 4)}, last: "2026-05", prev: "2026-03", delta: ptr(-1), improving: &fa},
		{name: "misaligned start ignored", f: kpiperiod.Quarterly, dir: progress.HigherIsBetter,
			vals: []kpiperiod.Value{v(1, 1), v(2, 9), v(4, 3)}, last: "2026-Q2", prev: "2026-Q1", delta: ptr(2), improving: &tr},
		{name: "quarterly float noise", f: kpiperiod.Quarterly, dir: progress.HigherIsBetter,
			vals: []kpiperiod.Value{v(4, 4.0), v(7, 3.7)}, last: "2026-Q3", prev: "2026-Q2", delta: ptr(-0.3), improving: &fa},
	}
	for _, c := range cases {
		got := TrendOf(c.f, c.dir, c.vals)
		if c.nilTrend {
			if got != nil {
				t.Errorf("%s: trend = %+v, want nil", c.name, got)
			}
			continue
		}
		if got == nil || got.Last.Label != c.last {
			t.Fatalf("%s: trend = %+v, want last %s", c.name, got, c.last)
		}
		if (got.Previous == nil) != (c.prev == "") || (got.Previous != nil && got.Previous.Label != c.prev) {
			t.Errorf("%s: previous = %+v, want %q", c.name, got.Previous, c.prev)
		}
		if !eqPtr(got.Delta, c.delta) {
			t.Errorf("%s: delta = %v, want %v", c.name, deref(got.Delta), deref(c.delta))
		}
		if !eqPtr(got.Improving, c.improving) {
			t.Errorf("%s: improving = %v, want %v", c.name, deref(got.Improving), deref(c.improving))
		}
	}
}

func ptr(f float64) *float64 { return &f }

func deref[T any](p *T) any {
	if p == nil {
		return nil
	}
	return *p
}
