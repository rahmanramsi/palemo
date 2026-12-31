package server_test

import (
	"bufio"
	"context"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/api/internal/api/handlers"
	"github.com/palemo/palemo/api/internal/realtime"
	"github.com/palemo/palemo/api/internal/server"
)

type streamEnv struct {
	*collabEnv
	srv    *httptest.Server
	hub    *realtime.Hub
	stream *realtime.Stream
}

func newStreamEnv(t *testing.T) *streamEnv {
	t.Helper()
	e := newCollabEnv(t)
	hub := realtime.NewHub()
	stream := realtime.NewStream(hub, e.f.sess, slog.New(slog.DiscardHandler))
	stream.Heartbeat = 150 * time.Millisecond
	ctx, cancel := context.WithCancel(context.Background())
	t.Cleanup(cancel)
	go (&realtime.Listener{Pool: e.f.db.App, Hub: hub}).Run(ctx)
	h := e.f.handler(t, handlers.New(e.f.deps()), server.Options{Stream: stream})
	srv := httptest.NewServer(h)
	t.Cleanup(srv.Close)
	t.Cleanup(hub.CloseAll)
	waitFor(t, func() bool { return listenerUp(e.f) })
	return &streamEnv{collabEnv: e, srv: srv, hub: hub, stream: stream}
}

func listenerUp(f *fixture) bool {
	var n int
	_ = f.db.App.QueryRow(context.Background(), `SELECT count(*) FROM pg_stat_activity WHERE datname = current_database() AND query = 'LISTEN palemo_events'`).Scan(&n)
	return n > 0
}

func waitFor(t *testing.T, ok func() bool) {
	t.Helper()
	deadline := time.Now().Add(5 * time.Second)
	for !ok() {
		if time.Now().After(deadline) {
			t.Fatal("condition not reached in time")
		}
		time.Sleep(20 * time.Millisecond)
	}
}

type sseClient struct {
	resp   *http.Response
	events chan string
	tasks  chan string
	done   chan struct{}
}

func (e *streamEnv) open(t *testing.T, cookie string, lastEventID string) (*sseClient, int) {
	t.Helper()
	r, err := http.NewRequest(http.MethodGet, e.srv.URL+"/api/v1/stream", nil)
	if err != nil {
		t.Fatal(err)
	}
	r.Header.Set("Sec-Fetch-Site", "same-origin")
	if cookie != "" {
		r.Header.Set("Cookie", cookie)
	}
	if lastEventID != "" {
		r.Header.Set("Last-Event-ID", lastEventID)
	}
	resp, err := http.DefaultClient.Do(r)
	if err != nil {
		t.Fatal(err)
	}
	if resp.StatusCode != http.StatusOK {
		_ = resp.Body.Close()
		return nil, resp.StatusCode
	}
	c := &sseClient{resp: resp, events: make(chan string, 64), tasks: make(chan string, 64), done: make(chan struct{})}
	t.Cleanup(func() { _ = resp.Body.Close() })
	go func() {
		defer close(c.done)
		sc := bufio.NewScanner(resp.Body)
		event := ""
		for sc.Scan() {
			line := sc.Text()
			switch {
			case strings.HasPrefix(line, "event: "):
				event = strings.TrimPrefix(line, "event: ")
				c.events <- event
			case event == realtime.EventTaskChanged && strings.HasPrefix(line, "data: "):
				select {
				case c.tasks <- strings.TrimPrefix(line, "data: "):
				default:
				}
			case strings.HasPrefix(line, ": hb"):
				c.events <- "heartbeat"
			}
		}
	}()
	if ct := resp.Header.Get("Content-Type"); ct != "text/event-stream" {
		t.Fatalf("content type %q", ct)
	}
	return c, resp.StatusCode
}

func (c *sseClient) expect(t *testing.T, want string) {
	t.Helper()
	timeout := time.After(3 * time.Second)
	for {
		select {
		case ev := <-c.events:
			if ev == want {
				return
			}
		case <-timeout:
			t.Fatalf("event %q not received", want)
		}
	}
}

func (c *sseClient) expectTasks(t *testing.T, want ...uuid.UUID) {
	t.Helper()
	missing := map[string]bool{}
	for _, id := range want {
		missing[`{"id":"`+id.String()+`"}`] = true
	}
	timeout := time.After(3 * time.Second)
	for len(missing) > 0 {
		select {
		case data := <-c.tasks:
			delete(missing, data)
		case <-timeout:
			t.Fatalf("no task signal for %v", missing)
		}
	}
	for len(c.tasks) > 0 {
		<-c.tasks
	}
}

func (c *sseClient) expectNone(t *testing.T, unwanted string, within time.Duration) {
	t.Helper()
	timeout := time.After(within)
	for {
		select {
		case ev := <-c.events:
			if ev == unwanted {
				t.Fatalf("unexpected event %q", unwanted)
			}
		case <-timeout:
			return
		}
	}
}

func (c *sseClient) expectClosed(t *testing.T) {
	t.Helper()
	select {
	case <-c.done:
	case <-time.After(3 * time.Second):
		t.Fatal("stream still open")
	}
}

func TestStreamRequiresSessionAndIsolatesTenants(t *testing.T) {
	t.Parallel()
	e := newStreamEnv(t)
	if _, code := e.open(t, "", ""); code != http.StatusUnauthorized {
		t.Fatalf("no session = %d", code)
	}
	if _, code := e.open(t, "__Host-palemo_session=garbage", ""); code != http.StatusUnauthorized {
		t.Fatalf("bad session = %d", code)
	}

	a, _ := e.open(t, e.aCookie, "")
	b, _ := e.open(t, e.bCookie, "")
	a.expect(t, "heartbeat")

	other := e.f.db.SeedTenant(t, "Other")
	otherAdmin := e.f.addUser(t, other, "admin@other.test", "admin")
	otherCookie := e.otherLogin(t, other, otherAdmin)
	foreign, _ := e.open(t, otherCookie, "")
	foreign.expect(t, "heartbeat")

	e.f.db.Seed(t, e.f.tenant, func(tx pgx.Tx) error {
		_, err := tx.Exec(context.Background(), `UPDATE tasks SET title = 'Moved' WHERE id = $1`, e.task)
		return err
	})
	a.expect(t, realtime.EventTaskChanged)
	b.expectNone(t, realtime.EventTaskChanged, 400*time.Millisecond)
	foreign.expectNone(t, realtime.EventTaskChanged, 100*time.Millisecond)

	mustComment(t, postComment(e.h, e.task, e.aCookie, "hi "+mention(e.staffC)))
	a.expect(t, realtime.EventTaskComments)
	c, _ := e.open(t, e.cCookie, "")
	mustComment(t, postComment(e.h, e.task, e.aCookie, "again "+mention(e.staffC)))
	c.expect(t, realtime.EventInboxChanged)
	b.expectNone(t, realtime.EventInboxChanged, 300*time.Millisecond)
}

func (e *streamEnv) otherLogin(t *testing.T, tenant, user uuid.UUID) string {
	t.Helper()
	setCookie, err := e.f.sess.Login(context.Background(), httptest.NewRequest(http.MethodPost, "/", nil), tenant, user)
	if err != nil {
		t.Fatal(err)
	}
	ck, err := http.ParseSetCookie(setCookie)
	if err != nil {
		t.Fatal(err)
	}
	return ck.Name + "=" + ck.Value
}

func TestStreamTellsRecipientsWhenATaskIsDeleted(t *testing.T) {
	t.Parallel()
	e := newStreamEnv(t)
	mustComment(t, postComment(e.h, e.task, e.aCookie, "hi "+mention(e.staffC)))
	time.Sleep(300 * time.Millisecond)
	recipient, _ := e.open(t, e.cCookie, "")
	bystander, _ := e.open(t, e.bCookie, "")
	recipient.expect(t, "heartbeat")
	bystander.expect(t, "heartbeat")
	recipient.expectNone(t, realtime.EventInboxChanged, 200*time.Millisecond)

	e.f.exec(t, e.f.tenant, `UPDATE tasks SET title = 'Renamed' WHERE id = $1`, e.task)
	recipient.expectNone(t, realtime.EventInboxChanged, 200*time.Millisecond)
	e.f.exec(t, e.f.tenant, `UPDATE tasks SET deleted_at = now() WHERE id = $1`, e.task)
	recipient.expect(t, realtime.EventInboxChanged)
	bystander.expectNone(t, realtime.EventInboxChanged, 200*time.Millisecond)
	e.f.exec(t, e.f.tenant, `UPDATE tasks SET deleted_at = NULL WHERE id = $1`, e.task)
	recipient.expect(t, realtime.EventInboxChanged)
}

func TestStreamSignalsTheParentOfAChangedSubtask(t *testing.T) {
	t.Parallel()
	e := newStreamEnv(t)
	child, next := uuid.NewV7(), uuid.NewV7()
	add := func(id uuid.UUID, parent *uuid.UUID, number int) {
		e.f.exec(t, e.f.tenant, `INSERT INTO tasks (id, tenant_id, division_id, title, created_by, number, parent_task_id) VALUES ($1, $2, $3, 'T', $4, $5, $6)`,
			id, e.f.tenant, e.divA, e.staffA, number, parent)
	}
	add(next, nil, 9001)
	a, _ := e.open(t, e.aCookie, "")
	b, _ := e.open(t, e.bCookie, "")
	a.expect(t, "heartbeat")
	b.expect(t, "heartbeat")

	add(child, &e.task, 9002)
	a.expectTasks(t, child, e.task)
	e.f.exec(t, e.f.tenant, `UPDATE tasks SET title = 'Renamed' WHERE id = $1`, child)
	a.expectTasks(t, child, e.task)
	e.f.exec(t, e.f.tenant, `UPDATE tasks SET parent_task_id = $2 WHERE id = $1`, child, next)
	a.expectTasks(t, child, next, e.task)
	b.expectNone(t, realtime.EventTaskChanged, 300*time.Millisecond)
}

func TestStreamResyncsAMemberRemovedFromADivision(t *testing.T) {
	t.Parallel()
	e := newStreamEnv(t)
	removed, _ := e.open(t, e.aCookie, "")
	colleague, _ := e.open(t, e.cCookie, "")
	removed.expect(t, "heartbeat")
	colleague.expect(t, "heartbeat")
	e.f.exec(t, e.f.tenant, `DELETE FROM division_members WHERE division_id = $1 AND user_id = $2`, e.divA, e.staffA)
	removed.expect(t, realtime.EventResync)
	colleague.expectNone(t, realtime.EventResync, 300*time.Millisecond)
}

func TestStreamResyncAndClose(t *testing.T) {
	t.Parallel()
	e := newStreamEnv(t)
	a, _ := e.open(t, e.aCookie, "abc-1")
	a.expect(t, realtime.EventResync)

	if _, err := e.f.db.App.Exec(context.Background(),
		`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = current_database() AND query = 'LISTEN palemo_events'`); err != nil {
		t.Fatal(err)
	}
	a.expect(t, realtime.EventResync)

	logout := req(http.MethodPost, "/api/v1/auth/logout", e.aCookie, "")
	if w := do(e.h, logout); w.Code != http.StatusNoContent {
		t.Fatalf("logout = %d", w.Code)
	}
	a.expectClosed(t)

	c, _ := e.open(t, e.cCookie, "")
	c.expect(t, "heartbeat")
	e.f.db.Seed(t, e.f.tenant, func(tx pgx.Tx) error {
		_, err := tx.Exec(context.Background(), `UPDATE users SET deactivated_at = now() WHERE id = $1`, e.staffC)
		return err
	})
	c.expectClosed(t)
}

func TestStreamConnectionLimitPerUser(t *testing.T) {
	t.Parallel()
	e := newStreamEnv(t)
	for range realtime.DefaultMaxPerUser {
		if _, code := e.open(t, e.aCookie, ""); code != http.StatusOK {
			t.Fatalf("stream = %d", code)
		}
	}
	if _, code := e.open(t, e.aCookie, ""); code != http.StatusTooManyRequests {
		t.Fatalf("stream over the per-user limit = %d", code)
	}
	if _, code := e.open(t, e.bCookie, ""); code != http.StatusOK {
		t.Fatalf("another user = %d", code)
	}
}
