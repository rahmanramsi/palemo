package drive

import (
	"fmt"
	"slices"
	"time"

	"github.com/palemo/palemo/api/internal/loadtest/measure"
	"github.com/palemo/palemo/api/internal/loadtest/scenario"
	"github.com/palemo/palemo/api/internal/loadtest/stack"
)

type Check struct {
	Name   string `json:"name"`
	Pass   bool   `json:"pass"`
	Detail string `json:"detail"`
}

type Report struct {
	Scenario   string               `json:"scenario"`
	Started    time.Time            `json:"started"`
	Seconds    float64              `json:"seconds"`
	Share      float64              `json:"share"`
	Checks     []Check              `json:"checks"`
	Phases     []measure.Phase      `json:"phases"`
	Counts     Counts               `json:"counts"`
	Samples    []stack.Sample       `json:"samples"`
	Runtime    []stack.RuntimeStats `json:"runtime"`
	Statements []stack.Statement    `json:"statements"`
	Problems   []string             `json:"problems"`
	Missing    int                  `json:"missing_rows"`
	LiveFails  int                  `json:"live_failures"`
	LogErrors  int                  `json:"log_errors"`
	Invalid    []string             `json:"invalid,omitzero"`
}

func (r Report) Passed() bool {
	return len(r.Invalid) == 0 && !slices.ContainsFunc(r.Checks, func(c Check) bool { return !c.Pass })
}

func atMost(name string, got, limit float64, unit string) Check {
	return Check{Name: name, Pass: got <= limit, Detail: fmt.Sprintf("%.1f of %.1f %s", got, limit, unit)}
}

func Judge(s scenario.Scenario, r *Report) {
	tooMany := 0
	for i, p := range s.Phases {
		m := r.Phases[i]
		tooMany += m.All.TooMany
		if p.FailFastMS > 0 {
			r.Checks = append(r.Checks, atMost(p.Name+": answers while the database is down, p95", m.All.P95, float64(p.FailFastMS), "ms"))
		}
		if !p.Judge {
			continue
		}
		if m.Read.Count == 0 || m.Write.Count == 0 {
			r.Invalid = append(r.Invalid, p.Name+": no reads or no writes were measured")
		}
		r.Checks = append(r.Checks,
			atMost(p.Name+": read p95", m.Read.P95, s.Limits.ReadP95, "ms"), atMost(p.Name+": write p95", m.Write.P95, s.Limits.WriteP95, "ms"),
			atMost(p.Name+": p99", m.All.P99, s.Limits.P99, "ms"), atMost(p.Name+": errors", m.All.ErrorPercent(), s.Limits.ErrorPercent, "%"),
			atMost(p.Name+": signal p95", m.Signals.P95, s.Limits.SignalP95, "ms"))
	}
	memory := 0.0
	for _, sample := range r.Samples {
		memory = max(memory, sample.MemoryMB)
	}
	r.Checks = append(r.Checks, atMost("requests answered 429", float64(tooMany), float64(s.Limits.TooMany), "requests"),
		atMost("API memory", memory, float64(s.Limits.MemoryMB), "MB"), atMost("/livez failures", float64(r.LiveFails), 0, "checks"),
		atMost("answered writes missing from the database", float64(r.Missing), 0, "rows"), atMost("driver problems", float64(len(r.Problems)), 0, "problems"))
	if s.Leaks != nil {
		r.leaks(s)
	}
}

func (r *Report) leaks(s scenario.Scenario) {
	memory, goroutines, pool := map[string][]float64{}, map[string][]float64{}, map[string][]float64{}
	phaseAt := func(at time.Time) string {
		name := ""
		for _, sample := range r.Samples {
			if sample.At.After(at) {
				break
			}
			name = sample.Phase
		}
		return name
	}
	for _, sample := range r.Samples {
		memory[sample.Phase] = append(memory[sample.Phase], sample.MemoryMB)
	}
	for _, stat := range r.Runtime {
		name := phaseAt(stat.Time)
		goroutines[name] = append(goroutines[name], float64(stat.Goroutines))
		pool[name] = append(pool[name], float64(stat.Total))
	}
	for name, series := range map[string]map[string][]float64{"memory": memory, "goroutines": goroutines, "database connections": pool} {
		from, to := mean(series[s.Leaks.From]), mean(series[s.Leaks.To])
		if from == 0 || to == 0 {
			r.Invalid = append(r.Invalid, name+": no samples to compare")
			continue
		}
		r.Checks = append(r.Checks, atMost("growth of "+name, 100*(to-from)/from, s.Limits.Growth, "%"))
	}
}

func mean(list []float64) float64 {
	if len(list) == 0 {
		return 0
	}
	total := 0.0
	for _, v := range list {
		total += v
	}
	return total / float64(len(list))
}
