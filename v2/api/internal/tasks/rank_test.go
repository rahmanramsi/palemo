package tasks

import (
	"math/rand/v2"
	"slices"
	"strings"
	"testing"
)

func TestRankBetweenStaysOrdered(t *testing.T) {
	t.Parallel()
	cases := [][2]string{
		{"", ""}, {"", "0000000000001V"}, {"0000000000001V", "0000000000002V"},
		{"0000000000001V", ""}, {"1abcV", "1abcW"}, {"V", "W"}, {"z", ""}, {"", "1"},
	}
	for _, c := range cases {
		got, err := RankBetween(c[0], c[1])
		if err != nil {
			t.Fatalf("RankBetween(%q, %q): %v", c[0], c[1], err)
		}
		if got <= c[0] || (c[1] != "" && got >= c[1]) || strings.HasSuffix(got, "0") {
			t.Errorf("RankBetween(%q, %q) = %q", c[0], c[1], got)
		}
	}
	if _, err := RankBetween("b", "a"); err == nil {
		t.Error("reversed bounds accepted")
	}
	if _, err := RankBetween("a", "a"); err == nil {
		t.Error("equal bounds accepted")
	}
}

func TestRankBetweenRepeatedInsertsStayShort(t *testing.T) {
	t.Parallel()
	keys := []string{"0000000000001V", "0000000000002V"}
	r := rand.New(rand.NewPCG(1, 2))
	for range 2000 {
		i := r.IntN(len(keys) + 1)
		lo, hi := "", ""
		if i > 0 {
			lo = keys[i-1]
		}
		if i < len(keys) {
			hi = keys[i]
		}
		k, err := RankBetween(lo, hi)
		if err != nil {
			t.Fatal(err)
		}
		keys = slices.Insert(keys, i, k)
	}
	if !slices.IsSorted(keys) {
		t.Fatal("keys out of order")
	}
	for _, k := range keys {
		if len(k) > MaxRankLength {
			t.Fatalf("key too long: %d", len(k))
		}
	}
	lo := "0000000000002V"
	for range 300 {
		k, err := RankBetween(lo, "0000000000003V")
		if err != nil {
			t.Fatal(err)
		}
		lo = k
	}
	if len(lo) > 80 {
		t.Errorf("appending between two keys grew to %d", len(lo))
	}
}
