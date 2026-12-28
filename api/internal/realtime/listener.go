package realtime

import (
	"context"
	"errors"
	"log/slog"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	Channel          = "palemo_events"
	minBackoff       = time.Second
	maxBackoff       = 30 * time.Second
	listenSQL        = "LISTEN " + Channel
	healthyAfterTime = time.Minute
)

type Listener struct {
	Pool   *pgxpool.Pool
	Hub    *Hub
	Logger *slog.Logger
}

func (l *Listener) Run(ctx context.Context) {
	backoff := minBackoff
	first := true
	for ctx.Err() == nil {
		started := time.Now()
		err := l.listen(ctx, !first)
		first = false
		if ctx.Err() != nil {
			return
		}
		if time.Since(started) > healthyAfterTime {
			backoff = minBackoff
		}
		if l.Logger != nil {
			l.Logger.WarnContext(ctx, "realtime listener lost its database connection; reconnecting",
				slog.String("error", errText(err)), slog.Duration("backoff", backoff))
		}
		select {
		case <-ctx.Done():
			return
		case <-time.After(backoff):
		}
		backoff = min(backoff*2, maxBackoff)
	}
}

func (l *Listener) listen(ctx context.Context, reconnect bool) error {
	pc, err := l.Pool.Acquire(ctx)
	if err != nil {
		return err
	}
	conn := pc.Hijack()
	defer func() { _ = conn.Close(context.WithoutCancel(ctx)) }()
	if _, err := conn.Exec(ctx, listenSQL); err != nil {
		return err
	}
	if reconnect {
		l.Hub.ResyncAll()
	}
	for {
		n, err := conn.WaitForNotification(ctx)
		if err != nil {
			return err
		}
		l.handle(ctx, n)
	}
}

func (l *Listener) handle(ctx context.Context, n *pgconn.Notification) {
	s, err := ParseSignal(n.Payload)
	if err != nil {
		if l.Logger != nil {
			l.Logger.WarnContext(ctx, "realtime: unreadable signal", slog.String("error", err.Error()))
		}
		return
	}
	l.Hub.Dispatch(s)
}

func errText(err error) string {
	if err == nil || errors.Is(err, pgx.ErrNoRows) {
		return ""
	}
	return err.Error()
}
