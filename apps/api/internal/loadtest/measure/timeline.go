package measure

import (
	"maps"
	"slices"
	"time"
)

type Second struct {
	At         time.Time
	Phase      string
	Read       Summary
	Write      Summary
	FromSignal int
}

func (r *Recorder) Timeline() []Second {
	r.mu.Lock()
	samples := slices.Clone(r.samples)
	r.mu.Unlock()
	groups := map[int64][]Sample{}
	for _, s := range samples {
		groups[s.at.Unix()] = append(groups[s.at.Unix()], s)
	}
	var out []Second
	for _, at := range slices.Sorted(maps.Keys(groups)) {
		second := Second{At: time.Unix(at, 0), Phase: groups[at][0].Phase}
		var reads, writes []Sample
		for _, s := range groups[at] {
			if s.Cause == FromSignal {
				second.FromSignal++
			}
			if s.Kind == Write {
				writes = append(writes, s)
			} else {
				reads = append(reads, s)
			}
		}
		second.Read, second.Write = summarize(Read, reads), summarize(Write, writes)
		out = append(out, second)
	}
	return out
}
