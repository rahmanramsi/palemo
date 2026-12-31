package drive_test

import (
	"encoding/json/v2"
	"fmt"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
	"uuid"

	"github.com/palemo/palemo/api/internal/loadtest/dataset"
	"github.com/palemo/palemo/api/internal/loadtest/drive"
	"github.com/palemo/palemo/api/internal/loadtest/measure"
	"github.com/palemo/palemo/api/internal/loadtest/scenario"
)

const delay = 40 * time.Millisecond

type slowServer struct {
	refuse   atomic.Bool
	limited  atomic.Bool
	requests atomic.Int64
	changed  chan string
}

func (s *slowServer) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if strings.HasSuffix(r.URL.Path, "/stream") {
		s.stream(w, r)
		return
	}
	s.requests.Add(1)
	time.Sleep(delay)
	switch {
	case s.refuse.Load():
		w.WriteHeader(http.StatusServiceUnavailable)
	case s.limited.Load():
		w.WriteHeader(http.StatusTooManyRequests)
	case r.Method == http.MethodPost:
		w.WriteHeader(http.StatusCreated)
		_ = json.MarshalWrite(w, map[string]string{"id": uuid.NewV7().String(), "key": r.Header.Get("Idempotency-Key")})
	default:
		w.Header().Set("ETag", `"1"`)
		_, _ = w.Write([]byte("{}"))
	}
}

func (s *slowServer) stream(w http.ResponseWriter, r *http.Request) {
	w.WriteHeader(http.StatusOK)
	_ = http.NewResponseController(w).Flush()
	for {
		select {
		case <-r.Context().Done():
			return
		case id := <-s.changed:
			_, _ = fmt.Fprintf(w, "event: task.changed\ndata: {\"id\":%q}\n\n", id)
			_ = http.NewResponseController(w).Flush()
		}
	}
}

func small() *dataset.Data {
	return dataset.Plan(dataset.Spec{Seed: "drive", Now: time.Now(), Shape: dataset.Rows(6)})
}

func plan(seconds int, steps map[string]int) scenario.Scenario {
	return scenario.Scenario{Name: "test", Roles: map[string]scenario.Role{dataset.RoleStaff: {Active: 4, Steps: steps}}, Pause: 0.3, WriteEvery: 0.5,
		Writes: map[string]int{"move": 1, "create": 1}, Phases: []scenario.Phase{{Name: "only", Seconds: seconds, Rate: 1, Judge: true}},
		Limits: scenario.Limits{ReadP95: 300, WriteP95: 500, P99: 1000, ErrorPercent: 0.1, SignalP95: 1000, MemoryMB: 1536}}
}

func run(t *testing.T, server *slowServer, s scenario.Scenario) measure.Phase {
	t.Helper()
	h := httptest.NewServer(server)
	t.Cleanup(h.Close)
	r := drive.New(h.URL, s, small())
	r.Do(t.Context())
	if problems := r.Problems(); len(problems) > 0 && !server.refuse.Load() {
		t.Errorf("problems: %v", problems)
	}
	return r.Recorder.Phase("only")
}

func TestStaticMeasuresTheKnownDelay(t *testing.T) {
	t.Parallel()
	p := run(t, &slowServer{}, plan(3, map[string]int{"inbox": 1, "task": 1}))
	if p.Read.Count == 0 || p.Write.Count == 0 {
		t.Fatalf("reads %d, writes %d", p.Read.Count, p.Write.Count)
	}
	low, high := float64(delay.Milliseconds()), float64(4*delay.Milliseconds())
	if p.All.P50 < low || p.All.P50 > high {
		t.Errorf("p50 = %.1f ms, want %.0f to %.0f", p.All.P50, low, high)
	}
	if p.All.Errors != 0 || p.All.TooMany != 0 {
		t.Errorf("errors %d, 429 %d", p.All.Errors, p.All.TooMany)
	}
}

func TestStaticCountsFailuresAndLimitsApart(t *testing.T) {
	t.Parallel()
	refusing, limiting := &slowServer{}, &slowServer{}
	refusing.refuse.Store(true)
	limiting.limited.Store(true)
	if p := run(t, refusing, plan(2, map[string]int{"inbox": 1})); p.All.Errors == 0 || p.All.TooMany != 0 {
		t.Errorf("503: errors %d, 429 %d", p.All.Errors, p.All.TooMany)
	}
	if p := run(t, limiting, plan(2, map[string]int{"inbox": 1})); p.All.Errors != 0 || p.All.TooMany == 0 {
		t.Errorf("429: errors %d, 429 %d", p.All.Errors, p.All.TooMany)
	}
}

type boardServer struct {
	division string
	mu       sync.Mutex
	statuses map[string]string
	asked    []string
	changed  chan string
}

func (s *boardServer) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	path := strings.TrimPrefix(r.URL.Path, "/api/v1")
	if path == "/stream" {
		(&slowServer{changed: s.changed}).stream(w, r)
		return
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	cards := func(status string) []map[string]string {
		out := []map[string]string{}
		for id, at := range s.statuses {
			if at == status {
				out = append(out, map[string]string{"id": id, "status": at})
			}
		}
		return out
	}
	id, detail := strings.CutPrefix(path, "/tasks/")
	switch {
	case path == "/tasks/board":
		s.asked = append(s.asked, "board")
		s.division = r.URL.Query().Get("division_id")
		lanes := []map[string]any{}
		for _, status := range r.URL.Query()["status"] {
			lanes = append(lanes, map[string]any{"status": status, "items": cards(status)})
		}
		_ = json.MarshalWrite(w, map[string]any{"lanes": lanes})
	case path == "/tasks":
		status := r.URL.Query().Get("status")
		s.asked = append(s.asked, "lane "+status)
		_ = json.MarshalWrite(w, map[string]any{"items": cards(status)})
	case detail:
		s.asked = append(s.asked, "detail")
		_ = json.MarshalWrite(w, map[string]string{"id": id, "status": s.statuses[id], "division_id": s.division})
	default:
		if path == "/me" {
			s.asked = append(s.asked, "me")
		}
		_, _ = w.Write([]byte("{}"))
	}
}

func (s *boardServer) opened() bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	return slices.Contains(s.asked, "board")
}

func TestStaticSignalReloadsOnlyTheLanesThatChanged(t *testing.T) {
	t.Parallel()
	data := small()
	for name, c := range map[string]struct {
		before, after string
		want          []string
	}{
		"edited in place": {"todo", "todo", []string{"me", "board", "lane todo"}},
		"moved":           {"todo", "review", []string{"me", "board", "lane todo", "detail", "lane review"}},
		"created":         {"", "backlog", []string{"me", "board", "detail", "lane backlog"}},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			task := uuid.NewV7().String()
			s := plan(10, nil)
			s.Roles = map[string]scenario.Role{dataset.RoleStaff: {Active: 1, Steps: map[string]int{"board": 1}}}
			s.Pause, s.WriteEvery, s.IdleStreams = 1000, 1000, 0
			server := &boardServer{statuses: map[string]string{task: c.before}, changed: make(chan string)}
			h := httptest.NewServer(server)
			t.Cleanup(h.Close)
			go func() {
				for !server.opened() {
					time.Sleep(20 * time.Millisecond)
				}
				server.mu.Lock()
				server.statuses[task] = c.after
				server.mu.Unlock()
				select {
				case server.changed <- task:
				case <-t.Context().Done():
				}
			}()
			drive.New(h.URL, s, data).Do(t.Context())
			server.mu.Lock()
			defer server.mu.Unlock()
			got := slices.Clone(server.asked)
			slices.Sort(got)
			want := slices.Clone(c.want)
			slices.Sort(want)
			if !slices.Equal(got, want) {
				t.Fatalf("asked %v, want %v", server.asked, c.want)
			}
		})
	}
}

func TestStaticEveryScenarioLoadsAndEveryStepHasAPage(t *testing.T) {
	known := map[string]bool{}
	for _, step := range drive.Steps() {
		known[step] = true
	}
	for _, name := range scenario.Names() {
		s, err := scenario.Load(name)
		if err != nil {
			t.Fatal(err)
		}
		for role, r := range s.Roles {
			for step := range r.Steps {
				if !known[step] {
					t.Errorf("%s: %s uses the unknown step %q", name, role, step)
				}
			}
		}
	}
}
