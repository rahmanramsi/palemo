package drive_test

import (
	"slices"
	"testing"
	"time"

	"github.com/palemo/palemo/api/internal/loadtest/drive"
	"github.com/palemo/palemo/api/internal/loadtest/measure"
	"github.com/palemo/palemo/api/internal/loadtest/scenario"
	"github.com/palemo/palemo/api/internal/loadtest/stack"
)

func healthy() drive.Report {
	good := measure.Summary{Count: 1000, P50: 10, P95: 100, P99: 200}
	return drive.Report{Phases: []measure.Phase{{Name: "only", Read: good, Write: good, All: good, Signals: good}},
		Samples: []stack.Sample{{Phase: "only", MemoryMB: 200}}}
}

func failed(s scenario.Scenario, change func(*drive.Report)) []string {
	r := healthy()
	change(&r)
	drive.Judge(s, &r)
	var out []string
	for _, c := range r.Checks {
		if !c.Pass {
			out = append(out, c.Name)
		}
	}
	return append(out, r.Invalid...)
}

func TestStaticVerdictTurnsRedForEachLimit(t *testing.T) {
	s := plan(1, nil)
	if got := failed(s, func(*drive.Report) {}); len(got) != 0 {
		t.Fatalf("a healthy run failed: %v", got)
	}
	for want, change := range map[string]func(*drive.Report){
		"only: read p95":        func(r *drive.Report) { r.Phases[0].Read.P95 = 301 },
		"only: write p95":       func(r *drive.Report) { r.Phases[0].Write.P95 = 501 },
		"only: p99":             func(r *drive.Report) { r.Phases[0].All.P99 = 1001 },
		"only: errors":          func(r *drive.Report) { r.Phases[0].All.Errors = 2 },
		"only: signal p95":      func(r *drive.Report) { r.Phases[0].Signals.P95 = 1001 },
		"requests answered 429": func(r *drive.Report) { r.Phases[0].All.TooMany = 1 },
		"API memory":            func(r *drive.Report) { r.Samples[0].MemoryMB = 1600 },
		"/livez failures":       func(r *drive.Report) { r.LiveFails = 1 },
		"driver problems":       func(r *drive.Report) { r.Problems = []string{"x"} },
		"only: no reads or no writes were measured": func(r *drive.Report) { r.Phases[0].Write.Count = 0 },
		"answered writes missing from the database": func(r *drive.Report) { r.Missing = 1 },
	} {
		if got := failed(s, change); !slices.Equal(got, []string{want}) {
			t.Errorf("failed checks = %v, want %q", got, want)
		}
	}
}

func TestStaticGrowthIsALeak(t *testing.T) {
	s := plan(1, nil)
	s.Leaks, s.Limits.Growth = &scenario.Leaks{From: "early", To: "late"}, 10
	start := time.Now()
	series := func(late float64, goroutines int) func(*drive.Report) {
		return func(r *drive.Report) {
			r.Samples = []stack.Sample{{At: start, Phase: "early", MemoryMB: 200}, {At: start.Add(time.Minute), Phase: "late", MemoryMB: late}}
			r.Runtime = []stack.RuntimeStats{{Time: start.Add(time.Second), Goroutines: 100, Total: 10}, {Time: start.Add(61 * time.Second), Goroutines: goroutines, Total: 10}}
		}
	}
	if got := failed(s, series(210, 105)); len(got) != 0 {
		t.Errorf("steady run failed: %v", got)
	}
	if got := failed(s, series(260, 100)); !slices.Equal(got, []string{"growth of memory"}) {
		t.Errorf("memory leak: %v", got)
	}
	if got := failed(s, series(200, 150)); !slices.Equal(got, []string{"growth of goroutines"}) {
		t.Errorf("goroutine leak: %v", got)
	}
}
