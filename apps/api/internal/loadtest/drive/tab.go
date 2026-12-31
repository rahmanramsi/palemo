package drive

import (
	"context"
	"errors"
	"io"
	"net/http"
	"sync"
	"time"

	"github.com/palemo/palemo/api/internal/loadtest/measure"
)

type cached struct {
	at    time.Time
	stale bool
}

type tab struct {
	run   *Run
	view  *view
	mu    sync.Mutex
	token string
	page  []request
	seen  map[string]cached
	cards map[string][]card

	visible bool
	writing int
	wroteAt time.Time
}

type answer struct {
	status int
	header http.Header
	body   []byte
}

func (t *tab) session() string {
	t.mu.Lock()
	defer t.mu.Unlock()
	return t.token
}

func (t *tab) send(ctx context.Context, r request, cause string, scheduled time.Time, keep bool) answer {
	a, err := t.run.exchange(ctx, r, t.session(), keep)
	if ctx.Err() != nil && errors.Is(err, context.Canceled) {
		return answer{}
	}
	kind := measure.Read
	if r.Method() != http.MethodGet {
		kind = measure.Write
	}
	t.run.Recorder.Add(measure.Sample{Phase: t.run.phaseName(), Operation: r.Operation, Kind: kind, Cause: cause, Status: a.status, Failed: err != nil,
		Took: time.Since(scheduled)})
	return a
}

func (run *Run) exchange(ctx context.Context, r request, token string, keep bool) (answer, error) {
	h, err := r.Request(run.Base, token)
	if err != nil {
		return answer{}, err
	}
	ctx, cancel := context.WithTimeout(ctx, requestTimeout)
	defer cancel()
	response, err := run.client.Do(h.WithContext(ctx))
	if err != nil {
		return answer{}, err
	}
	defer func() { _ = response.Body.Close() }()
	a := answer{status: response.StatusCode, header: response.Header}
	if keep {
		a.body, err = io.ReadAll(response.Body)
	} else {
		_, err = io.Copy(io.Discard, response.Body)
	}
	return a, err
}

func (t *tab) fetchAll(ctx context.Context, list []request, cause string, scheduled time.Time) {
	var wg sync.WaitGroup
	var lanes []request
	for _, r := range list {
		t.mu.Lock()
		t.seen[r.Path] = cached{at: time.Now()}
		t.mu.Unlock()
		if r.lane != nil {
			lanes = append(lanes, r)
			continue
		}
		wg.Go(func() { t.send(ctx, r, cause, scheduled, false) })
	}
	if len(lanes) > 0 {
		wg.Go(func() { t.readLanes(ctx, lanes, cause, scheduled) })
	}
	wg.Wait()
}

func (t *tab) open(ctx context.Context, step string, scheduled time.Time) {
	t.mu.Lock()
	t.page = t.view.page(step)
	var due []request
	asked := map[string]bool{}
	for _, r := range t.page {
		c, known := t.seen[r.Path]
		if !asked[r.Path] && (!known || c.stale || time.Since(c.at) >= r.fresh) {
			due = append(due, r)
			asked[r.Path] = true
		}
	}
	t.mu.Unlock()
	t.fetchAll(ctx, due, measure.FromPage, scheduled)
}

func (t *tab) refetch(ctx context.Context, needs func(string) bool, onlyStale bool) {
	t.mu.Lock()
	onPage := map[string]bool{}
	var due []request
	for _, r := range t.page {
		c := t.seen[r.Path]
		if onPage[r.Path] || !needs(r.Path) || onlyStale && !c.stale && time.Since(c.at) < r.fresh {
			continue
		}
		onPage[r.Path] = true
		due = append(due, r)
	}
	if !onlyStale {
		for path, c := range t.seen {
			if !onPage[path] && needs(path) {
				c.stale = true
				t.seen[path] = c
			}
		}
	}
	t.mu.Unlock()
	t.fetchAll(ctx, due, measure.FromSignal, time.Now())
}

func (t *tab) markStale(needs func(string) bool) {
	t.mu.Lock()
	defer t.mu.Unlock()
	for path, c := range t.seen {
		if needs(path) {
			c.stale = true
			t.seen[path] = c
		}
	}
}

func (t *tab) searching() bool {
	t.mu.Lock()
	defer t.mu.Unlock()
	for _, r := range t.page {
		if searchesTasks(r.Path) {
			return true
		}
	}
	return false
}
