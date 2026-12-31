package stack

import (
	"testing"
	"time"
)

func TestStaticCPUUseComesFromCounters(t *testing.T) {
	start := time.Now()
	before, err := parseCPU("usage_usec 1000000\ncpu 100 0 50 800 50 0 0 0 0 0\n", start)
	if err != nil {
		t.Fatal(err)
	}
	after, err := parseCPU("usage_usec 4000000\ncpu 400 0 150 900 50 0 0 0 0 0\n", start.Add(5*time.Second))
	if err != nil {
		t.Fatal(err)
	}
	if use := after.Since(before); use.Database != 60 || use.Machine != 80 {
		t.Errorf("use = %+v, want 60 and 80", use)
	}
	if _, err := parseCPU("nonsense", start); err == nil {
		t.Error("unreadable counters were accepted")
	}
}
