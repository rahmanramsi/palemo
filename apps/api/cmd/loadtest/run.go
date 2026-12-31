package main

import (
	"context"
	"encoding/json/v2"
	"errors"
	"flag"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/palemo/palemo/api/internal/loadtest/dataset"
	"github.com/palemo/palemo/api/internal/loadtest/drive"
	"github.com/palemo/palemo/api/internal/loadtest/scenario"
	"github.com/palemo/palemo/api/internal/loadtest/stack"
)

const (
	resultsDir      = ".load"
	runDatabase     = stack.Database + "_run"
	usageEvery      = 2 * time.Second
	liveEvery       = time.Second
	databaseEvery   = 5 * time.Second
	machineEvery    = 5 * time.Second
	statementsShown = 20
	ownerOnly       = 0o700
	ownerFile       = 0o600
)

var errFailed = errors.New("the scenario did not pass")

type world struct {
	postgres *stack.Postgres
	data     *dataset.Data
	proxy    *stack.Proxy
	objects  *stack.Objects
	identity *stack.Identity
	api      *stack.API
	dir      string
	profile  bool
}

func scenarioRun(ctx context.Context, args []string) error {
	f := flag.NewFlagSet("run", flag.ContinueOnError)
	name := f.String("scenario", "", strings.Join(scenario.Names(), ", "))
	share := f.Float64("share", 1, "share of the people and streams, 0.33 for a third")
	length := f.Float64("length", 1, "share of every phase length")
	profile := f.Bool("profile", false, "add CPU, heap, goroutine and mutex profiles of every judged phase")
	pool := f.Int("pool", 0, "DB_MAX_CONNS of the API, 0 keeps the default")
	if err := f.Parse(args); err != nil {
		return err
	}
	s, err := scenario.Load(*name)
	if err != nil {
		return err
	}
	if *share != 1 || *length != 1 {
		s = s.Scaled(*share, *length)
	}
	w, err := open(ctx, s, *pool, *profile)
	if err != nil {
		return errors.Join(err, w.close(context.WithoutCancel(ctx)))
	}
	report, err := w.measure(ctx, s)
	err = errors.Join(err, w.close(context.WithoutCancel(ctx)))
	if err != nil {
		return err
	}
	report.Share = *share
	raw, err := json.Marshal(report)
	if err != nil {
		return err
	}
	path := filepath.Join(w.dir, "report.json")
	if err := os.WriteFile(path, raw, ownerFile); err != nil {
		return err
	}
	fmt.Print(text(report))
	fmt.Println("\nreport:", path)
	if !report.Passed() {
		return errFailed
	}
	return nil
}

func open(ctx context.Context, s scenario.Scenario, pool int, profile bool) (w *world, err error) {
	w = &world{profile: profile, dir: filepath.Join(resultsDir, s.Name+"-"+time.Now().Format("20060102-150405"))}
	if err := os.MkdirAll(w.dir, ownerOnly); err != nil {
		return w, err
	}
	if err := os.WriteFile(filepath.Join(resultsDir, ".gitignore"), []byte("*\n"), ownerFile); err != nil {
		return w, err
	}
	if w.postgres, err = stack.Up(ctx, "."); err != nil {
		return w, err
	}
	if w.data, err = w.postgres.Filled(ctx); err != nil {
		return w, err
	}
	if err := w.postgres.Clone(ctx, runDatabase, w.data, 1); err != nil {
		return w, err
	}
	if w.objects, err = stack.NewObjects(); err != nil {
		return w, err
	}
	if err := w.objects.Store.EnsureBucket(ctx, true); err != nil {
		return w, err
	}
	if _, err := w.data.Upload(ctx, w.objects.Store); err != nil {
		return w, err
	}
	address := w.postgres.Address()
	if s.BreaksDatabase() {
		if w.proxy, err = stack.NewProxy(ctx, address); err != nil {
			return w, err
		}
		address = w.proxy.Address()
	}
	environment := append([]string{"APP_ENV=test", "DATABASE_URL=" + w.postgres.AppURLThrough(address, runDatabase)}, w.objects.Environment()...)
	if s.SignIn {
		if w.identity, err = stack.NewIdentity(w.data); err != nil {
			return w, err
		}
		if err := w.identity.Connect(ctx, w.postgres, runDatabase); err != nil {
			return w, err
		}
		environment[0] = "APP_ENV=development"
		environment = append(environment, w.identity.Environment()...)
	}
	if pool > 0 {
		environment = append(environment, fmt.Sprintf("DB_MAX_CONNS=%d", pool))
	}
	binary, err := stack.Build(ctx, ".", w.dir, profile)
	if err != nil {
		return w, err
	}
	listen, err := stack.FreeAddress(ctx)
	if err != nil {
		return w, err
	}
	w.api, err = stack.Start(ctx, binary, listen, filepath.Join(w.dir, "api.log"), environment)
	return w, err
}

func (w *world) close(ctx context.Context) error {
	var err error
	if w.api != nil {
		err = w.api.Stop()
	}
	if w.proxy != nil {
		_ = w.proxy.Close()
	}
	if w.objects != nil {
		w.objects.Close()
	}
	if w.identity != nil {
		w.identity.Close()
	}
	if w.postgres != nil {
		err = errors.Join(err, w.postgres.Drop(ctx, runDatabase))
	}
	return errors.Join(err, os.RemoveAll(filepath.Join(w.dir, "palemo-api")), os.RemoveAll(filepath.Join(w.dir, "loadprofile.go")), os.RemoveAll(filepath.Join(w.dir, "overlay.json")))
}

func (w *world) measure(ctx context.Context, s scenario.Scenario) (drive.Report, error) {
	run := drive.New(w.api.Base, s, w.data)
	run.OnPhase = func(p scenario.Phase) {
		fmt.Printf("%s %s, %d s at %gx\n", time.Now().Format(time.TimeOnly), p.Name, p.Seconds, p.Rate)
		if w.proxy != nil {
			w.proxy.SetDelay(time.Duration(p.DatabaseDelay) * time.Millisecond)
			w.proxy.SetDown(p.DatabaseDown)
		}
	}
	if err := w.postgres.ResetStatements(ctx, runDatabase); err != nil {
		return drive.Report{}, err
	}
	sampler, err := w.sample(ctx, run)
	if err != nil {
		return drive.Report{}, err
	}
	started := time.Now()
	profiles := w.profiles(ctx, run)
	run.Do(ctx)
	if err := profiles(); err != nil {
		return drive.Report{}, err
	}
	if err := writeTimeline(filepath.Join(w.dir, "timeline.csv"), run.Recorder.Timeline()); err != nil {
		return drive.Report{}, err
	}
	seconds := time.Since(started).Seconds()
	samples, failures, err := sampler()
	if err = errors.Join(err, ctx.Err()); err != nil {
		return drive.Report{}, err
	}
	r := drive.Report{Scenario: s.Name, Started: started, Seconds: seconds, Counts: run.Counts(), Problems: run.Problems(), Samples: samples, LiveFails: failures}
	for _, p := range s.Phases {
		r.Phases = append(r.Phases, run.Recorder.Phase(p.Name))
	}
	for table, ids := range run.Created() {
		missing, err := w.postgres.Missing(ctx, runDatabase, table, ids)
		if err != nil {
			return r, err
		}
		r.Missing += missing
	}
	if r.Statements, err = w.postgres.TopStatements(ctx, runDatabase, statementsShown); err != nil {
		return r, err
	}
	if r.Runtime, r.LogErrors, err = w.api.RuntimeStats(); err != nil {
		return r, err
	}
	drive.Judge(s, &r)
	return r, nil
}

func (w *world) sample(ctx context.Context, run *drive.Run) (stop func() ([]stack.Sample, int, error), err error) {
	monitor, err := w.postgres.Monitor(ctx)
	if err != nil {
		return nil, err
	}
	previous, err := w.api.Usage(ctx)
	if err != nil {
		return nil, err
	}
	clock, err := stack.ReadCPU(ctx)
	if err != nil {
		return nil, err
	}
	var mu sync.Mutex
	var wg sync.WaitGroup
	var samples []stack.Sample
	var problem error
	failures := 0
	closing := context.WithoutCancel(ctx)
	ctx, cancel := context.WithCancel(ctx)
	each := func(every time.Duration, act func()) {
		wg.Go(func() {
			ticker := time.NewTicker(every)
			defer ticker.Stop()
			for {
				select {
				case <-ctx.Done():
					return
				case <-ticker.C:
					act()
				}
			}
		})
	}
	var latest stack.Sample
	each(liveEvery, func() {
		if !w.api.Answers(ctx, "/livez") && ctx.Err() == nil {
			mu.Lock()
			failures++
			mu.Unlock()
		}
	})
	each(databaseEvery, func() {
		stats, err := stack.ReadStats(ctx, monitor, runDatabase)
		mu.Lock()
		defer mu.Unlock()
		if err == nil {
			latest.Database = &stats
		} else if ctx.Err() == nil {
			problem = err
		}
	})
	each(machineEvery, func() {
		now, err := stack.ReadCPU(ctx)
		mu.Lock()
		defer mu.Unlock()
		if err != nil {
			if ctx.Err() == nil {
				problem = err
			}
			return
		}
		use := now.Since(clock)
		clock = now
		latest.Machine = &use
	})
	each(usageEvery, func() {
		use, err := w.api.Usage(ctx)
		mu.Lock()
		defer mu.Unlock()
		if err != nil {
			if ctx.Err() == nil {
				problem = err
			}
			return
		}
		next := latest
		latest.Database, latest.Machine = nil, nil
		next.At, next.Phase, next.MemoryMB, next.Streams = time.Now(), run.PhaseName(), use.MemoryMB, run.StreamsOpen()
		next.CPUCores = (use.CPUSeconds - previous.CPUSeconds) / usageEvery.Seconds()
		previous = use
		samples = append(samples, next)
	})
	return func() ([]stack.Sample, int, error) {
		cancel()
		wg.Wait()
		return samples, failures, errors.Join(problem, monitor.Close(closing))
	}, nil
}
