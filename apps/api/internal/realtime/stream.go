package realtime

import (
	"context"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"strconv"
	"sync/atomic"
	"time"
	"uuid"

	"github.com/palemo/palemo/api/internal/auth"
	"github.com/palemo/palemo/api/internal/authz"
	"github.com/palemo/palemo/api/internal/platform/httpx"
)

const (
	DefaultHeartbeat   = 15 * time.Second
	DefaultWriteWindow = 30 * time.Second
	retryMillis        = 3000
	lastEventIDHeader  = "Last-Event-ID"
)

type SessionChecker interface {
	Recheck(ctx context.Context, tenantID, userID, sessionID uuid.UUID) (authz.Principal, error)
}

type Stream struct {
	Hub         *Hub
	Sessions    SessionChecker
	Logger      *slog.Logger
	Heartbeat   time.Duration
	WriteWindow time.Duration
	seq         atomic.Uint64
	instance    string
}

func NewStream(hub *Hub, sessions SessionChecker, logger *slog.Logger) *Stream {
	return &Stream{Hub: hub, Sessions: sessions, Logger: logger, Heartbeat: DefaultHeartbeat, WriteWindow: DefaultWriteWindow,
		instance: uuid.NewV7().String()[:8]}
}

const streamRetryAfterSeconds = 30

func writeTooMany(w http.ResponseWriter, r *http.Request) {
	prob := httpx.NewProblem(http.StatusTooManyRequests, httpx.CodeRateLimited, "Too many open live connections. Close a tab and retry.")
	prob.RetryAfter = streamRetryAfterSeconds
	httpx.WriteProblem(w, r, prob)
}

func (s *Stream) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	id, ok := auth.IdentityFrom(r.Context())
	if !ok {
		httpx.WriteError(w, r, s.Logger, auth.ErrNoSession)
		return
	}
	c, err := s.Hub.Register(id.Principal, id.SessionID)
	if err != nil {
		writeTooMany(w, r)
		return
	}
	defer s.Hub.Unregister(c)
	rc := http.NewResponseController(w)
	_ = rc.SetReadDeadline(time.Time{})
	h := w.Header()
	h.Set("Content-Type", "text/event-stream")
	h.Set("Cache-Control", "no-store")
	h.Set("X-Accel-Buffering", "no")
	w.WriteHeader(http.StatusOK)
	write := func(chunk string) bool {
		if err := rc.SetWriteDeadline(time.Now().Add(s.WriteWindow)); err != nil && !errors.Is(err, http.ErrNotSupported) {
			return false
		}
		if _, err := io.WriteString(w, chunk); err != nil {
			return false
		}
		return rc.Flush() == nil
	}
	send := func(ev Event) bool {
		n := s.seq.Add(1)
		return write("id: " + s.instance + "-" + strconv.FormatUint(n, 10) + "\nevent: " + ev.Name + "\ndata: " + ev.Data + "\n\n")
	}
	if !write("retry: " + strconv.Itoa(retryMillis) + "\n\n") {
		return
	}
	if r.Header.Get(lastEventIDHeader) != "" && !send(Event{Name: EventResync, Data: resyncDataEmptyObj}) {
		return
	}
	beat := time.NewTicker(s.Heartbeat)
	defer beat.Stop()
	ctx := r.Context()
	recheck := func() bool {
		p, err := s.Sessions.Recheck(ctx, c.TenantID, c.UserID, c.SessionID)
		if err != nil {
			return false
		}
		c.SetPrincipal(p)
		return true
	}
	for {
		select {
		case <-ctx.Done():
			return
		case <-c.Closed():
			return
		case ev := <-c.Events():
			if !send(ev) {
				return
			}
		case <-c.AccessChanged():
			if !recheck() || !send(Event{Name: EventResync, Data: resyncDataEmptyObj}) {
				return
			}
		case <-beat.C:
			if !recheck() || !write(": hb\n\n") {
				return
			}
		}
		if c.TakeResync() && !send(Event{Name: EventResync, Data: resyncDataEmptyObj}) {
			return
		}
	}
}
