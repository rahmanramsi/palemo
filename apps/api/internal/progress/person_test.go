package progress

import (
	"math"
	"testing"
)

func TestPersonScoreByHand(t *testing.T) {
	t.Parallel()
	v := func(x float64) *float64 { return &x }
	for _, c := range []struct {
		name         string
		achievements []*float64
		onTime       int
		unfilledZero bool
		average      *float64
		score        *float64
	}{
		{"two KPIs and one project", []*float64{v(90), v(70)}, 1, false, v(80), v(85)},
		{"every KPI capped at 100", []*float64{v(140), v(60)}, 0, false, v(80), v(80)},
		{"a result below the baseline counts as 0", []*float64{v(-50), v(100)}, 0, false, v(50), v(50)},
		{"five projects still give 20", []*float64{v(100)}, 5, false, v(100), v(120)},
		{"an unfilled KPI waits during the year", []*float64{v(80), nil}, 0, false, v(80), v(80)},
		{"an unfilled KPI is 0 once the year is closed", []*float64{v(80), nil}, 0, true, v(40), v(40)},
		{"nothing measured yet", []*float64{nil}, 2, false, nil, nil},
		{"nothing filled at all in a closed year", []*float64{nil, nil}, 2, true, v(0), v(10)},
		{"no scored KPI", nil, 4, true, nil, nil},
		{"three KPIs that do not divide evenly", []*float64{v(100), v(50), v(50)}, 0, false, v(66.7), v(66.7)},
	} {
		counted := make([]*float64, 0, len(c.achievements))
		for _, a := range c.achievements {
			counted = append(counted, PersonKPICounted(a, c.unfilledZero))
		}
		average := PersonKPIAverage(counted)
		same := func(what string, got, want *float64) {
			if (got == nil) != (want == nil) || got != nil && Round1(*got) != *want {
				t.Errorf("%s: %s = %v, want %v", c.name, what, got, want)
			}
		}
		same("average", average, c.average)
		same("score", PersonScore(average, c.onTime), c.score)
	}
}

func TestRound1(t *testing.T) {
	t.Parallel()
	for _, c := range []struct{ in, want float64 }{
		{61.45378787878788, 61.5}, {61.45, 61.5}, {61.4499999999, 61.5}, {61.44, 61.4},
		{-61.45, -61.5}, {120, 120}, {1e12, 1e12},
	} {
		if got := Round1(c.in); got != c.want {
			t.Errorf("Round1(%v) = %v, want %v", c.in, got, c.want)
		}
	}
	if got := Round1(-0.04); got != 0 || math.Signbit(got) {
		t.Errorf("Round1(-0.04) = %v (signbit %v), want +0", got, math.Signbit(got))
	}
}
