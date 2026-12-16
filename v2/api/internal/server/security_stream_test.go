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

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/realtime"
	"github.com/palemo/palemo/v2/api/internal/server"
)

type streamEnv struct {
	*collabEnv
	srv *httptest.Server
	hub *realtime.Hub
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
	return &streamEnv{collabEnv: e, srv: srv, hub: hub}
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
	c := &sseClient{resp: resp, events: make(chan string, 64), done: make(chan struct{})}
	t.Cleanup(func() { _ = resp.Body.Close() })
	go func() {
		defer close(c.done)
		sc := bufio.NewScanner(resp.Body)
		for sc.Scan() {
			line := sc.Text()
			switch {
			case strings.HasPrefix(line, "event: "):
				c.events <- strings.TrimPrefix(line, "event: ")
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
