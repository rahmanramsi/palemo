package main

import (
	"encoding/json/v2"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"

	"github.com/palemo/palemo/api/internal/loadtest/drive"
	"github.com/palemo/palemo/api/internal/loadtest/measure"
)

const operationsShown = 12

func showReport(args []string) error {
	path := strings.Join(args, "")
	switch len(args) {
	case 0:
		found, err := filepath.Glob(filepath.Join(resultsDir, "*", "report.json"))
		if err != nil || len(found) == 0 {
			return errors.New("no report yet: run a scenario first")
		}
		slices.SortFunc(found, func(a, b string) int { return strings.Compare(started(a), started(b)) })
		path = found[len(found)-1]
	case 1:
	default:
		return errors.New("usage: loadtest report [path]")
	}
	raw, err := os.ReadFile(path) //nolint:gosec
	if err != nil {
		return err
	}
	var r drive.Report
	if err := json.Unmarshal(raw, &r); err != nil {
		return fmt.Errorf("%s: %w", path, err)
	}
	fmt.Print(text(r))
	return nil
}

func started(path string) string {
	name := filepath.Base(filepath.Dir(path))
	return name[max(0, len(name)-len("20060102-150405")):]
}

func row(b *strings.Builder, s measure.Summary) {
	fmt.Fprintf(b, "| %s | %d | %.0f | %.0f | %.0f | %.0f | %d | %d | %d |\n", s.Name, s.Count, s.P50, s.P95, s.P99, s.Max, s.Errors, s.TooMany, s.Conflicts)
}

func text(r drive.Report) string {
	var b strings.Builder
	result := "PASS"
	if !r.Passed() {
		result = "FAIL"
	}
	fmt.Fprintf(&b, "\n# %s: %s\n\n%s, %.0f s, share %.2f\n\n| Check | Result | Measured |\n|---|---|---|\n", r.Scenario, result,
		r.Started.Format("2006-01-02 15:04"), r.Seconds, r.Share)
	for _, reason := range r.Invalid {
		fmt.Fprintf(&b, "| %s | INVALID | |\n", reason)
	}
	for _, c := range r.Checks {
		mark := "ok"
		if !c.Pass {
			mark = "FAIL"
		}
		fmt.Fprintf(&b, "| %s | %s | %s |\n", c.Name, mark, c.Detail)
	}
	for _, p := range r.Phases {
		fmt.Fprintf(&b, "\n## %s, %.0f requests/s\n\n| Operation | Count | p50 ms | p95 | p99 | Max | Errors | 429 | 409/412 |\n|---|---|---|---|---|---|---|---|---|\n",
			p.Name, rate(r, p))
		for _, s := range append(append([]measure.Summary{p.Read, p.Write, p.Signals}, p.Causes...), p.Operations[:min(operationsShown, len(p.Operations))]...) {
			row(&b, s)
		}
	}
	machine(&b, r)
	b.WriteString("\n## Statements\n\n| Query | Calls | Total ms | Mean ms |\n|---|---|---|---|\n")
	for _, s := range r.Statements {
		fmt.Fprintf(&b, "| %s | %d | %.0f | %.2f |\n", s.Name, s.Calls, s.TotalMS, s.MeanMS)
	}
	for _, p := range r.Problems {
		fmt.Fprintf(&b, "\n- %s", p)
	}
	return b.String()
}

func rate(r drive.Report, p measure.Phase) float64 {
	n := 0
	for _, s := range r.Samples {
		if s.Phase == p.Name {
			n++
		}
	}
	if n == 0 {
		return 0
	}
	return float64(p.All.Count) / (float64(n) * usageEvery.Seconds())
}

func machine(b *strings.Builder, r drive.Report) {
	var cores, memory, own, machine, streams, locks float64
	for _, s := range r.Samples {
		cores, memory, streams = max(cores, s.CPUCores), max(memory, s.MemoryMB), max(streams, float64(s.Streams))
		if s.Machine != nil {
			own, machine = max(own, s.Machine.Database), max(machine, s.Machine.Machine)
		}
		if s.Database != nil {
			locks = max(locks, float64(s.Database.LockWaits))
		}
	}
	goroutines, waits, waited := 0, int64(0), int64(0)
	for _, s := range r.Runtime {
		goroutines, waits, waited = max(goroutines, s.Goroutines), s.Waits, s.WaitMS
	}
	fmt.Fprintf(b, "\n## Machine\n\n| Measure | Highest |\n|---|---|\n| API CPU, cores | %.2f |\n| API memory, MB | %.0f |\n| API goroutines | %d |\n"+
		"| Open streams | %.0f |\n| Stream drops / resyncs | %d / %d |\n| Waits for a database connection | %d, %d ms in total |\n| Lock waits at once | %.0f |\n"+
		"| Load database CPU, %% of one core | %.0f |\n| Docker machine CPU, %% of all its cores | %.0f |\n| Repeated idempotency keys | %d |\n| Error lines in the API log | %d |\n",
		cores, memory, goroutines, streams, r.Counts.StreamDrops, r.Counts.Resyncs, waits, waited, locks, own, machine, r.Counts.Repeats, r.LogErrors)
}
