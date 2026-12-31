package intconv

import (
	"math"
	"testing"
)

func TestSaturateInt32KeepsInRangeValuesAndClampsOverflow(t *testing.T) {
	for _, tc := range []struct {
		in   int
		want int32
	}{
		{0, 0}, {2100, 2100}, {-7, -7},
		{math.MaxInt32, math.MaxInt32}, {math.MaxInt32 + 1, math.MaxInt32},
		{math.MinInt32 - 1, math.MinInt32},
	} {
		if got := SaturateInt32(tc.in); got != tc.want {
			t.Errorf("SaturateInt32(%d) = %d, want %d", tc.in, got, tc.want)
		}
	}
}

func TestSaturateInt16KeepsInRangeValuesAndClampsOverflow(t *testing.T) {
	for _, tc := range []struct {
		in   int
		want int16
	}{
		{0, 0}, {2100, 2100}, {-7, -7},
		{math.MaxInt16 + 1, math.MaxInt16}, {math.MinInt16 - 1, math.MinInt16},
	} {
		if got := SaturateInt16(tc.in); got != tc.want {
			t.Errorf("SaturateInt16(%d) = %d, want %d", tc.in, got, tc.want)
		}
	}
}
