package drive

import (
	"context"
	"fmt"
	"math/rand/v2"
	"net/http"
	"sync"
	"sync/atomic"
	"time"
	"uuid"

	"github.com/palemo/palemo/api/internal/loadtest/dataset"
	"github.com/palemo/palemo/api/internal/loadtest/measure"
	"github.com/palemo/palemo/api/internal/loadtest/scenario"
)

const (
	requestTimeout = 15 * time.Second
	connections    = 2048
	problemsKept   = 50
	rateCheck      = time.Second
	hotDivision    = 0
	seedStream     = 0x70616c656d6f
)

type Run struct {
	Base     string
	Scenario scenario.Scenario
	Data     *dataset.Data
	Recorder *measure.Recorder
	OnPhase  func(scenario.Phase)

	client  *http.Client
	streams *http.Client
	phase   atomic.Pointer[scenario.Phase]

	streamsOpen, streamDrops, resyncs, writes, repeats atomic.Int64

	mu       sync.Mutex
	sent     map[string]sending
	created  map[string][]uuid.UUID
	problems []string
}

type sending struct {
	started, done time.Time
}

func New(base string, s scenario.Scenario, data *dataset.Data) *Run {
	transport := &http.Transport{MaxIdleConns: connections, MaxIdleConnsPerHost: connections, IdleConnTimeout: 50 * time.Second, DisableCompression: true}
	stay := func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }
	r := &Run{Base: base, Scenario: s, Data: data, Recorder: &measure.Recorder{}, OnPhase: func(scenario.Phase) {},
		client:  &http.Client{Transport: transport, CheckRedirect: stay},
		streams: &http.Client{Transport: &http.Transport{MaxIdleConnsPerHost: connections, DisableCompression: true}, CheckRedirect: stay},
		sent:    map[string]sending{}, created: map[string][]uuid.UUID{}}
	r.phase.Store(&s.Phases[0])
	return r
}

func (run *Run) phaseName() string { return run.phase.Load().Name }

func (run *Run) StreamsOpen() int64 { return run.streamsOpen.Load() }

func (run *Run) PhaseName() string { return run.phaseName() }

type Counts struct {
	StreamDrops int64 `json:"stream_drops"`
	Resyncs     int64 `json:"resyncs"`
	Writes      int64 `json:"writes"`
	Repeats     int64 `json:"repeated_keys"`
}

func (run *Run) Counts() Counts {
	return Counts{StreamDrops: run.streamDrops.Load(), Resyncs: run.resyncs.Load(), Writes: run.writes.Load(), Repeats: run.repeats.Load()}
}

func (run *Run) Created() map[string][]uuid.UUID {
	run.mu.Lock()
	defer run.mu.Unlock()
	return run.created
}

func (run *Run) Problems() []string {
	run.mu.Lock()
	defer run.mu.Unlock()
	return run.problems
}

func (run *Run) problem(format string, args ...any) {
	run.mu.Lock()
	defer run.mu.Unlock()
	if len(run.problems) < problemsKept {
		run.problems = append(run.problems, fmt.Sprintf(format, args...))
	}
}

func (run *Run) remember(table string, id uuid.UUID) {
	run.mu.Lock()
	defer run.mu.Unlock()
	run.created[table] = append(run.created[table], id)
}

func (run *Run) writing(id string) {
	run.mu.Lock()
	defer run.mu.Unlock()
	run.sent[id] = sending{started: time.Now()}
}

func (run *Run) written(id string, stored bool) {
	run.mu.Lock()
	defer run.mu.Unlock()
	s := run.sent[id]
	s.done = time.Now()
	run.sent[id] = s
	if !stored {
		delete(run.sent, id)
	}
}

func (run *Run) arrived(event, data string) {
	if event != "task.changed" && event != "task.comments" {
		return
	}
	id := eventID(data)
	run.mu.Lock()
	s, ok := run.sent[id]
	run.mu.Unlock()
	if !ok || time.Since(s.started) > signalForgotten {
		return
	}
	took := time.Duration(0)
	if !s.done.IsZero() {
		took = time.Since(s.done)
	}
	run.Recorder.Signal(run.phaseName(), took)
}

func (run *Run) random(kind, n int) *rand.Rand {
	return rand.New(rand.NewPCG(seedStream^uint64(kind), uint64(n))) //nolint:gosec
}

const (
	randomSteps = iota
	randomPages
	randomWrites
	randomPeople
)

type person struct {
	user   int
	role   string
	active bool
}

func (run *Run) people() []person {
	var out []person
	used := map[int]bool{}
	allowed := func(u int) bool {
		d := run.Data.Users[u]
		return !run.Scenario.OneDivision || d.Division == hotDivision
	}
	for _, role := range []string{dataset.RoleStaff, dataset.RoleSupervisor, dataset.RoleManager, dataset.RoleAdmin} {
		users := run.Data.UsersWith(role)
		run.random(randomPeople, len(role)).Shuffle(len(users), func(i, j int) { users[i], users[j] = users[j], users[i] })
		left := run.Scenario.Roles[role].Active
		for _, u := range users {
			if left > 0 && allowed(u) {
				used[u] = true
				left--
				for range max(1, run.Scenario.Tabs) {
					out = append(out, person{user: u, role: role, active: true})
				}
			}
		}
	}
	var rest []int
	for u, user := range run.Data.Users {
		if !used[u] && user.Role != dataset.RoleAdmin {
			rest = append(rest, u)
		}
	}
	for n := range run.Scenario.IdleStreams {
		if len(rest) > 0 {
			u := rest[n%len(rest)]
			out = append(out, person{user: u, role: run.Data.Users[u].Role})
		}
	}
	return out
}

func (run *Run) Do(ctx context.Context) {
	ctx, stop := context.WithCancel(ctx)
	defer stop()
	people := run.people()
	tabs := make([]*tab, len(people))
	for i, p := range people {
		tabs[i] = &tab{run: run, view: newView(run.Data, run.random(randomPages, i), p.user), seen: map[string]cached{}, cards: map[string][]card{}, visible: p.active, token: run.Data.SessionToken(p.user, 0)}
	}
	var wg sync.WaitGroup
	arrival := run.random(randomPeople, 0)
	over := min(run.Scenario.Phases[0].Duration()*9/10, 5*time.Minute)
	if !run.Scenario.SignIn {
		over = min(over, 10*time.Second)
	}
	slow := run.Scenario.SlowStreams
	for i, p := range people {
		wait := time.Duration(arrival.Float64() * float64(over))
		slowReader := !p.active && slow > 0
		if slowReader {
			slow--
		}
		wg.Go(func() { run.live(ctx, tabs[i], p, i, wait, slowReader) })
	}
	run.phases(ctx, tabs)
	stop()
	wg.Wait()
	run.client.CloseIdleConnections()
	run.streams.CloseIdleConnections()
}

func (run *Run) live(ctx context.Context, t *tab, p person, n int, wait time.Duration, slowReader bool) {
	sleep(ctx, wait)
	if ctx.Err() != nil {
		return
	}
	if slowReader {
		t.readSlowly(ctx)
		return
	}
	if run.Scenario.SignIn && p.active {
		if err := t.signIn(ctx); err != nil {
			if ctx.Err() == nil {
				run.problem("sign-in: %v", err)
			}
			return
		}
	}
	steps := run.Scenario.Roles[p.role].Steps
	if len(steps) == 0 {
		steps = map[string]int{"board": 1}
	}
	var wg sync.WaitGroup
	wg.Go(func() { t.watch(ctx) })
	random := run.random(randomSteps, n)
	t.open(ctx, scenario.Pick(steps, random.IntN(1<<20)), time.Now())
	if p.active {
		wg.Go(func() {
			run.every(ctx, random, run.Scenario.Pause, func(at time.Time) { t.open(ctx, scenario.Pick(steps, t.number()), at) })
		})
		if p.role != dataset.RoleAdmin {
			writes := run.random(randomWrites, n)
			wg.Go(func() {
				run.every(ctx, writes, run.Scenario.WriteEvery, func(at time.Time) { t.write(ctx, scenario.Pick(run.Scenario.Writes, t.number()), at) })
			})
		}
	}
	wg.Wait()
}

func (t *tab) number() int {
	t.mu.Lock()
	defer t.mu.Unlock()
	return t.view.rng.IntN(1 << 20)
}

func pace(work, rate float64) (step time.Duration, rest float64) {
	if work <= rate*rateCheck.Seconds() {
		return time.Duration(work / rate * float64(time.Second)), 0
	}
	return rateCheck, work - rate*rateCheck.Seconds()
}

func (run *Run) every(ctx context.Context, random *rand.Rand, seconds float64, act func(scheduled time.Time)) {
	var wg sync.WaitGroup
	defer wg.Wait()
	next := time.Now()
	for {
		for work := random.ExpFloat64() * seconds; work > 0; {
			var step time.Duration
			step, work = pace(work, run.phase.Load().Rate)
			next = next.Add(step)
			sleep(ctx, time.Until(next))
			if ctx.Err() != nil {
				return
			}
		}
		at := next
		wg.Go(func() { act(at) })
	}
}

func (run *Run) phases(ctx context.Context, tabs []*tab) {
	for i := range run.Scenario.Phases {
		p := run.Scenario.Phases[i]
		if ctx.Err() != nil {
			return
		}
		run.phase.Store(&p)
		run.OnPhase(p)
		phase, stop := context.WithTimeout(ctx, p.Duration())
		var wg sync.WaitGroup
		run.heavy(phase, &wg, p, tabs)
		<-phase.Done()
		stop()
		wg.Wait()
	}
}

func (run *Run) heavy(ctx context.Context, wg *sync.WaitGroup, p scenario.Phase, tabs []*tab) {
	var staff, supervisors []*tab
	for _, t := range tabs {
		switch {
		case t.view.role == dataset.RoleStaff && t.view.division == hotDivision:
			staff = append(staff, t)
		case t.view.role == dataset.RoleSupervisor:
			supervisors = append(supervisors, t)
		}
	}
	for n := range min(p.Uploads, len(staff)) {
		wg.Go(func() { run.upload(ctx, staff[n], n) })
	}
	for n := range min(p.Exports, len(supervisors)) {
		t := supervisors[n]
		wg.Go(func() {
			run.repeat(ctx, t, func() request {
				return t.view.get(0, "exportObjectives", map[string]string{"division_id": t.view.divisionID()}, "year", fmt.Sprint(run.Data.ScoreYear))
			})
		})
	}
	large := 0
	for _, d := range run.Data.Documents {
		if large >= p.LargeDocuments || !d.Large || d.Draft {
			continue
		}
		for _, t := range tabs {
			if t.view.role != dataset.RoleStaff || run.Data.Users[t.view.user].Division != d.Division {
				continue
			}
			id := map[string]string{"knowledge_id": d.ID.String()}
			wg.Go(func() {
				run.repeat(ctx, t, func() request { return t.view.get(0, "getKnowledgeDocumentContent", id) })
			})
			large++
			break
		}
	}
}
