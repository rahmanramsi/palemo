package plans

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"time"

	"github.com/palemo/palemo/api/internal/loadtest/budget"
	"github.com/palemo/palemo/api/internal/loadtest/calls"
	"github.com/palemo/palemo/api/internal/loadtest/dataset"
	"github.com/palemo/palemo/api/internal/loadtest/harness"
)

const (
	timedRuns        = 3
	genericPlanAfter = 6
)

type Result struct {
	Key      string
	Queries  int
	Blocks   int64
	Bytes    int
	Took     time.Duration
	Problems []string
	Plans    []Plan
}

type Target struct {
	URL    string
	Data   *dataset.Data
	Limits *budget.Budgets
	Only   string
}

func (t Target) each(ctx context.Context, collector *Collector, visit func(http.Handler, calls.Call) error) error {
	pool, err := harness.Pool(ctx, t.URL, &budget.Tracer{}, collector.Notice)
	if err != nil {
		return err
	}
	defer pool.Close()
	store := harness.NewMemoryStore()
	if _, err := t.Data.Upload(ctx, store); err != nil {
		return err
	}
	handler, err := harness.Handler(ctx, pool, store)
	if err != nil {
		return err
	}
	for _, c := range calls.Reads(t.Data) {
		if t.Only != "" && c.Key() != t.Only {
			continue
		}
		if err := visit(handler, c); err != nil {
			return fmt.Errorf("%s: %w", c.Key(), err)
		}
	}
	return nil
}

func (t Target) Times(ctx context.Context) (map[string]time.Duration, error) {
	out := map[string]time.Duration{}
	err := t.each(ctx, &Collector{}, func(handler http.Handler, c calls.Call) error {
		var took []time.Duration
		for range timedRuns {
			request, err := c.Request("http://palemo.test", t.Data.SessionToken(c.User, 0))
			if err != nil {
				return err
			}
			started := time.Now()
			handler.ServeHTTP(httptest.NewRecorder(), request.WithContext(ctx))
			took = append(took, time.Since(started))
		}
		slices.Sort(took)
		out[c.Key()] = took[timedRuns/2]
		return nil
	})
	return out, err
}

func (t Target) Check(ctx context.Context) ([]Result, error) {
	var out []Result
	collector := &Collector{}
	err := t.each(ctx, collector, func(handler http.Handler, c calls.Call) error {
		r, err := measure(ctx, handler, collector, t.Data, c, t.Limits)
		out = append(out, r)
		return err
	})
	return out, err
}

func measure(ctx context.Context, handler http.Handler, collector *Collector, data *dataset.Data, c calls.Call, limits *budget.Budgets) (Result, error) {
	request, err := c.Request("http://palemo.test", data.SessionToken(c.User, 0))
	if err != nil {
		return Result{}, err
	}
	for range genericPlanAfter {
		handler.ServeHTTP(httptest.NewRecorder(), request.Clone(ctx))
	}
	if _, err := collector.Take(); err != nil {
		return Result{}, err
	}
	ctx, statements := budget.WithStatements(ctx)
	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, request.WithContext(ctx))
	r := Result{Key: c.Key(), Bytes: recorder.Body.Len()}
	if recorder.Code >= http.StatusMultipleChoices {
		r.Problems = append(r.Problems, fmt.Sprintf("status %d: %.200s", recorder.Code, recorder.Body.String()))
		return r, nil
	}
	plans, err := collector.Take()
	if err != nil {
		return Result{}, err
	}
	r.Plans = plans
	sent := statements.List()
	r.Queries = len(sent)
	if len(plans) == 0 && len(sent) > 0 {
		return Result{}, fmt.Errorf("%d queries ran but auto_explain reported no plan", len(sent))
	}
	limit, _ := limits.Limit(c.Key())
	for _, p := range plans {
		if slices.Contains(sent, p.Query) {
			r.Blocks += p.Blocks()
		}
		for _, s := range p.Scans(limits.ScanRows, limits.ScanExceptOf) {
			if limits.ScanException[c.Key()] == "" {
				r.Problems = append(r.Problems, fmt.Sprintf("reads %d rows of %s without an index in %s", s.Rows, s.Table, title(p.Query)))
			}
		}
	}
	if r.Blocks > limit.Blocks {
		r.Problems = append(r.Problems, fmt.Sprintf("%d blocks, budget %d", r.Blocks, limit.Blocks))
	}
	if int64(r.Bytes) > limit.ResponseKB<<10 {
		r.Problems = append(r.Problems, fmt.Sprintf("response of %d kB, budget %d kB", r.Bytes>>10, limit.ResponseKB))
	}
	return r, nil
}

func title(query string) string {
	first, _, _ := strings.Cut(strings.TrimSpace(query), "\n")
	return strings.TrimPrefix(first, "-- name: ")
}
