package main

import (
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/palemo/palemo/api/internal/loadtest/drive"
	"github.com/palemo/palemo/api/internal/loadtest/measure"
	"github.com/palemo/palemo/api/internal/loadtest/stack"
)

const (
	profileSeconds = 30
	phasePoll      = 200 * time.Millisecond
)

func writeTimeline(path string, seconds []measure.Second) error {
	var b strings.Builder
	b.WriteString("time,phase,reads,read_p50_ms,read_p95_ms,read_max_ms,writes,write_p95_ms,errors,too_many,reloads_from_signals\n")
	for _, s := range seconds {
		fmt.Fprintf(&b, "%s,%s,%d,%.1f,%.1f,%.1f,%d,%.1f,%d,%d,%d\n", s.At.Format(time.TimeOnly), s.Phase, s.Read.Count, s.Read.P50, s.Read.P95, s.Read.Max,
			s.Write.Count, s.Write.P95, s.Read.Errors+s.Write.Errors, s.Read.TooMany+s.Write.TooMany, s.FromSignal)
	}
	return os.WriteFile(path, []byte(b.String()), ownerFile)
}

func (w *world) profiles(ctx context.Context, run *drive.Run) (wait func() error) {
	if !w.profile {
		return func() error { return nil }
	}
	ctx, stop := context.WithCancel(ctx)
	var wg sync.WaitGroup
	var problem error
	wg.Go(func() {
		seen := ""
		for ctx.Err() == nil {
			name := run.PhaseName()
			if name == seen {
				time.Sleep(phasePoll)
				continue
			}
			seen = name
			save := func(query, kind string) error {
				return stack.SaveProfile(ctx, query, filepath.Join(w.dir, name+"-"+kind+".pprof"))
			}
			err := errors.Join(save(fmt.Sprintf("profile?seconds=%d", profileSeconds), "cpu"), save("heap", "heap"), save("mutex", "mutex"),
				save("goroutine?debug=1", "goroutines"))
			if ctx.Err() == nil {
				problem = errors.Join(problem, err)
			}
		}
	})
	return func() error {
		stop()
		wg.Wait()
		return problem
	}
}
