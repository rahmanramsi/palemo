package health

import (
	"context"
	"log/slog"
	"net/http"
	"sync/atomic"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
)

type Pinger interface {
	Ping(ctx context.Context) error
}

type SaturationReporter interface {
	Saturated() (saturated bool, acquires int64)
}

type PoolPinger struct{ Pool *pgxpool.Pool }

func (p PoolPinger) Ping(ctx context.Context) error { return p.Pool.Ping(ctx) }

func (p PoolPinger) Saturated() (bool, int64) {
	st := p.Pool.Stat()
	return st.AcquiredConns() >= st.MaxConns(), st.AcquireCount()
}

const PingTimeout = 2 * time.Second

const RecentPingWindow = 30 * time.Second

const (
	CodeDatabaseUnavailable = "database_unavailable"
	CodeShuttingDown        = "shutting_down"
)

type Readiness struct {
	shuttingDown atomic.Bool
}

func (r *Readiness) SetShuttingDown() { r.shuttingDown.Store(true) }

func (r *Readiness) ShuttingDown() bool { return r != nil && r.shuttingDown.Load() }

func Livez() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		httpx.WriteJSON(w, r, http.StatusOK, map[string]string{"status": "ok"})
	}
}

func Readyz(db Pinger, ready *Readiness, logger *slog.Logger) http.HandlerFunc {
	return readyz(db, ready, logger, time.Now)
}

func readyz(db Pinger, ready *Readiness, logger *slog.Logger, now func() time.Time) http.HandlerFunc {
	var (
		lastSuccessfulPingUnixNano  atomic.Int64
		acquiresSeenByPreviousProbe atomic.Int64
	)
	sat, _ := db.(SaturationReporter)
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		if ready.ShuttingDown() {
			httpx.WriteProblem(w, r, httpx.NewProblem(http.StatusServiceUnavailable, CodeShuttingDown, "Instance is shutting down."))
			return
		}
		if db != nil {
			saturated, acquires := saturation(sat)
			prev := acquiresSeenByPreviousProbe.Swap(acquires)
			if saturated {
				requestsStillCompleting := prev != 0 && prev < acquires
				lastPing := lastSuccessfulPingUnixNano.Load()
				if requestsStillCompleting || (lastPing != 0 && now().Sub(time.Unix(0, lastPing)) < RecentPingWindow) {
					httpx.WriteJSON(w, r, http.StatusOK, map[string]string{"status": "ok"})
					return
				}
			}
			ctx, cancel := context.WithTimeout(r.Context(), PingTimeout)
			defer cancel()
			if err := db.Ping(ctx); err != nil {
				if logger != nil {
					logger.WarnContext(r.Context(), "readyz: database ping failed", slog.String("error", err.Error()))
				}
				httpx.WriteProblem(w, r, httpx.NewProblem(http.StatusServiceUnavailable, CodeDatabaseUnavailable, "Database is unavailable."))
				return
			}
			lastSuccessfulPingUnixNano.Store(now().UnixNano())
		}
		httpx.WriteJSON(w, r, http.StatusOK, map[string]string{"status": "ok"})
	}
}

func saturation(s SaturationReporter) (bool, int64) {
	if s == nil {
		return false, 0
	}
	return s.Saturated()
}
