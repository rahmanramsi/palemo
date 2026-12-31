package measure

import (
	"cmp"
	"maps"
	"math"
	"slices"
	"sync"
	"time"
)

const (
	Read  = "read"
	Write = "write"

	FromPage   = "opened by a person"
	FromSignal = "reloaded by a signal"

	statusConflict     = 409
	statusPrecondition = 412
	statusTooMany      = 429
)

type Sample struct {
	Phase     string
	Operation string
	Kind      string
	Cause     string
	Status    int
	Failed    bool
	Took      time.Duration
	at        time.Time
}

type Recorder struct {
	mu      sync.Mutex
	samples []Sample
	signals map[string][]time.Duration
}

func (r *Recorder) Add(s Sample) {
	s.at = time.Now()
	r.mu.Lock()
	defer r.mu.Unlock()
	r.samples = append(r.samples, s)
}

func (r *Recorder) Signal(phase string, took time.Duration) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.signals == nil {
		r.signals = map[string][]time.Duration{}
	}
	r.signals[phase] = append(r.signals[phase], took)
}

type Summary struct {
	Name      string  `json:"name"`
	Count     int     `json:"count"`
	P50       float64 `json:"p50_ms"`
	P95       float64 `json:"p95_ms"`
	P99       float64 `json:"p99_ms"`
	Max       float64 `json:"max_ms"`
	Errors    int     `json:"errors"`
	TooMany   int     `json:"too_many"`
	Conflicts int     `json:"conflicts"`
}

func (s Summary) ErrorPercent() float64 {
	if s.Count == 0 {
		return 0
	}
	return 100 * float64(s.Errors) / float64(s.Count)
}

func Percentile(sorted []time.Duration, p float64) time.Duration {
	if len(sorted) == 0 {
		return 0
	}
	return sorted[max(0, int(math.Ceil(p/100*float64(len(sorted))))-1)]
}

func milliseconds(d time.Duration) float64 {
	return math.Round(float64(d.Microseconds())/100) / 10
}

func Times(name string, took []time.Duration) Summary {
	sorted := slices.Sorted(slices.Values(took))
	s := Summary{Name: name, Count: len(sorted), P50: milliseconds(Percentile(sorted, 50)), P95: milliseconds(Percentile(sorted, 95)),
		P99: milliseconds(Percentile(sorted, 99))}
	if len(sorted) > 0 {
		s.Max = milliseconds(sorted[len(sorted)-1])
	}
	return s
}

func summarize(name string, samples []Sample) Summary {
	took := make([]time.Duration, 0, len(samples))
	var errors, tooMany, conflicts int
	for _, s := range samples {
		switch {
		case s.Status == statusTooMany:
			tooMany++
			continue
		case s.Status == statusConflict || s.Status == statusPrecondition:
			conflicts++
		case s.Failed || s.Status == 0 || s.Status >= 400:
			errors++
		}
		took = append(took, s.Took)
	}
	out := Times(name, took)
	out.Count, out.Errors, out.TooMany, out.Conflicts = len(samples), errors, tooMany, conflicts
	return out
}

type Phase struct {
	Name       string    `json:"name"`
	Read       Summary   `json:"read"`
	Write      Summary   `json:"write"`
	All        Summary   `json:"all"`
	Signals    Summary   `json:"signals"`
	Operations []Summary `json:"operations"`
	Causes     []Summary `json:"causes"`
}

func (r *Recorder) Phase(name string) Phase {
	r.mu.Lock()
	var all, reads, writes []Sample
	groups, causes := map[string][]Sample{}, map[string][]Sample{}
	for _, s := range r.samples {
		if s.Phase != name {
			continue
		}
		all = append(all, s)
		groups[s.Operation] = append(groups[s.Operation], s)
		if s.Cause != "" {
			causes[s.Cause] = append(causes[s.Cause], s)
		}
		if s.Kind == Write {
			writes = append(writes, s)
		} else {
			reads = append(reads, s)
		}
	}
	signals := slices.Clone(r.signals[name])
	r.mu.Unlock()
	p := Phase{Name: name, Read: summarize(Read, reads), Write: summarize(Write, writes), All: summarize("all", all), Signals: Times("signal", signals)}
	for operation, samples := range groups {
		p.Operations = append(p.Operations, summarize(operation, samples))
	}
	for _, cause := range slices.Sorted(maps.Keys(causes)) {
		p.Causes = append(p.Causes, summarize(cause, causes[cause]))
	}
	slices.SortFunc(p.Operations, func(a, b Summary) int {
		return cmp.Or(cmp.Compare(b.P95, a.P95), cmp.Compare(a.Name, b.Name))
	})
	return p
}
