package drive

import (
	"bufio"
	"context"
	"fmt"
	"io"
	"math/rand/v2"
	"net/http"
	"strings"
	"time"

	"github.com/palemo/palemo/api/internal/loadtest/calls"
	"github.com/palemo/palemo/api/internal/loadtest/dataset"
	"github.com/palemo/palemo/api/internal/loadtest/measure"
)

const (
	reconnectAfter   = 2 * time.Second
	reconnectSpread  = 4 * time.Second
	failuresAllowed  = 3
	fallbackPoll     = time.Minute
	fallbackRetry    = 2 * time.Minute
	slowReadPause    = 5 * time.Second
	slowReadSize     = 512
	signalQueue      = 1024
	streamOperation  = "openEventStream"
	signalForgotten  = 30 * time.Second
	eventPrefix      = "event: "
	eventDataPrefix  = "data: "
	streamStatusGone = 0
)

type signal struct{ event, data string }

func (t *tab) watch(ctx context.Context) {
	signals := make(chan signal, signalQueue)
	go t.live(ctx, signals)
	failures, interrupted := 0, false
	for ctx.Err() == nil {
		status := t.listen(ctx, func(s signal) { signals <- s }, func() {
			failures = 0
			if interrupted {
				signals <- signal{event: "resync"}
			}
			interrupted = false
		})
		if ctx.Err() != nil {
			return
		}
		t.run.streamDrops.Add(1)
		interrupted = true
		failures++
		if status != streamStatusGone {
			failures = failuresAllowed
			go t.checkSession(ctx)
		}
		if failures < failuresAllowed {
			sleep(ctx, reconnectAfter+spread(reconnectSpread, rand.Float64())) //nolint:gosec
			continue
		}
		t.poll(ctx, signals)
	}
}

func (t *tab) poll(ctx context.Context, signals chan<- signal) {
	ctx, stop := context.WithTimeout(ctx, aroundMean(fallbackRetry, rand.Float64())) //nolint:gosec
	defer stop()
	for ctx.Err() == nil {
		sleep(ctx, aroundMean(fallbackPoll, rand.Float64())) //nolint:gosec
		if ctx.Err() == nil && t.visible {
			signals <- signal{event: "poll"}
		}
	}
}

func (t *tab) checkSession(ctx context.Context) {
	sleep(ctx, spread(signalSpread, rand.Float64())) //nolint:gosec
	if ctx.Err() == nil {
		t.refetch(ctx, func(full string) bool { return full == "/me" }, false)
	}
}

func sleep(ctx context.Context, d time.Duration) {
	timer := time.NewTimer(d)
	defer timer.Stop()
	select {
	case <-ctx.Done():
	case <-timer.C:
	}
}

func (t *tab) connect(ctx context.Context) (io.ReadCloser, int, error) {
	r, err := http.NewRequestWithContext(ctx, http.MethodGet, t.run.Base+calls.BasePath+"/stream", nil)
	if err != nil {
		return nil, 0, err
	}
	r.Header.Set("Cookie", calls.Cookie(t.session()))
	r.Header.Set("Sec-Fetch-Site", "same-origin")
	started := time.Now()
	response, err := t.run.streams.Do(r)
	if err != nil {
		if ctx.Err() == nil {
			t.run.Recorder.Add(measure.Sample{Phase: t.run.phaseName(), Operation: streamOperation, Kind: measure.Read, Failed: true, Took: time.Since(started)})
		}
		return nil, 0, err
	}
	t.run.Recorder.Add(measure.Sample{Phase: t.run.phaseName(), Operation: streamOperation, Kind: measure.Read, Status: response.StatusCode, Took: time.Since(started)})
	if response.StatusCode != http.StatusOK {
		_ = response.Body.Close()
		return nil, response.StatusCode, fmt.Errorf("stream status %d", response.StatusCode)
	}
	return response.Body, http.StatusOK, nil
}

func (t *tab) listen(ctx context.Context, receive func(signal), opened func()) int {
	body, status, err := t.connect(ctx)
	if err != nil {
		return status
	}
	defer func() { _ = body.Close() }()
	t.run.streamsOpen.Add(1)
	defer t.run.streamsOpen.Add(-1)
	opened()
	lines := bufio.NewScanner(body)
	event := ""
	for lines.Scan() {
		if name, ok := strings.CutPrefix(lines.Text(), eventPrefix); ok {
			event = name
		} else if data, ok := strings.CutPrefix(lines.Text(), eventDataPrefix); ok && event != "" {
			t.run.arrived(event, data)
			receive(signal{event: event, data: data})
			event = ""
		}
	}
	return streamStatusGone
}

func (t *tab) readSlowly(ctx context.Context) {
	for ctx.Err() == nil {
		body, _, err := t.connect(ctx)
		if err == nil {
			t.run.streamsOpen.Add(1)
			buffer := make([]byte, slowReadSize)
			for err == nil {
				sleep(ctx, slowReadPause)
				_, err = body.Read(buffer)
			}
			t.run.streamsOpen.Add(-1)
			_ = body.Close()
		}
		sleep(ctx, reconnectAfter)
	}
}

func (t *tab) live(ctx context.Context, signals <-chan signal) {
	pending, last := newBatch(), time.Time{}
	var flush <-chan time.Time
	var due time.Time
	projects := slowLane{gap: projectsGap, shows: showsProjectCounts}
	reviews := slowLane{gap: reviewsGap, shows: showsReviewCounts}
	lists := slowLane{gap: knowledgeGap, shows: showsKnowledgeLists}
	flushIn := func(delay time.Duration) { flush, due = time.After(delay), time.Now().Add(delay) }
	for {
		select {
		case <-ctx.Done():
			return
		case s := <-signals:
			resyncing := pending.all
			if s.event == "resync" {
				t.run.resyncs.Add(1)
			}
			if !pending.add(s.event, s.data) || resyncing {
				continue
			}
			if pending.all {
				flushIn(resyncDelay(t.visible, rand.Float64())) //nolint:gosec
				continue
			}
			prompt := s.event == "poll" || t.changedHere()
			if flush != nil && !prompt {
				continue
			}
			share := rand.Float64() //nolint:gosec
			if prompt {
				share = 0
			}
			if delay := flushDelay(time.Since(last), t.searching(), share); flush == nil || time.Now().Add(delay).Before(due) {
				flushIn(delay)
			}
		case <-flush:
			b := pending
			pending, last, flush = newBatch(), time.Now(), nil
			if !b.all && (b.live || len(b.tasks) > 0) {
				t.markStale(func(p string) bool { return showsOpenCounts(p) || showsProjectCounts(p) || p == "/me/pins" })
				projects.schedule()
			}
			if !b.all && len(b.items)+len(b.itemComments) > 0 {
				t.markStale(showsKnowledgeLists)
				lists.schedule()
			}
			go t.refetch(ctx, b.matches, false)
			if !b.all && !b.live && len(b.tasks) > 0 {
				if t.view.role != dataset.RoleStaff {
					t.markStale(showsReviewCounts)
					reviews.schedule()
				}
				go t.reloadTaskLists(ctx, b.tasks)
			}
		case <-projects.due:
			projects.run(ctx, t)
		case <-reviews.due:
			reviews.run(ctx, t)
		case <-lists.due:
			lists.run(ctx, t)
		}
	}
}

type slowLane struct {
	gap   time.Duration
	shows func(string) bool
	due   <-chan time.Time
	last  time.Time
}

func (l *slowLane) schedule() {
	if l.due == nil {
		l.due = time.After(max(0, l.gap-time.Since(l.last)))
	}
}

func (l *slowLane) run(ctx context.Context, t *tab) {
	l.due, l.last = nil, time.Now()
	go t.refetch(ctx, l.shows, true)
}
