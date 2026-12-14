package handlers

import (
	"math"
	"testing"
)

func TestRound1(t *testing.T) {
	t.Parallel()
	for _, c := range []struct{ in, want float64 }{
		{61.45378787878788, 61.5}, {61.45, 61.5}, {61.4499999999, 61.5}, {61.44, 61.4},
		{-61.45, -61.5}, {120, 120}, {1e12, 1e12},
	} {
		if got := round1(c.in); got != c.want {
			t.Errorf("round1(%v) = %v, want %v", c.in, got, c.want)
		}
	}
	if got := round1(-0.04); got != 0 || math.Signbit(got) {
		t.Errorf("round1(-0.04) = %v (signbit %v), want +0", got, math.Signbit(got))
	}
}
