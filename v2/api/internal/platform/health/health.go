// Package health serves the probes GET /livez and GET /readyz (PLAN §2c).
//
//   - /livez: the process is up and serving HTTP. It never touches the
//     database, so a database outage does not make an orchestrator restart
//     every instance.
//   - /readyz: the instance should receive traffic: the database answers a
//     ping within PingTimeout and shutdown has not begun. Otherwise 503
//     problem+json. A saturated pool (every connection checked out by
//     requests) is busy, not broken: when the Pinger reports saturation and
//     either a ping succeeded within RecentPingWindow or connections were
//     acquired since the previous probe (requests are completing), /readyz
//     answers 200 without queueing for a connection.
//
// Both are outside /api/v1, unauthenticated, and send Cache-Control: no-store.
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

// Pinger is satisfied by *pgxpool.Pool and by PoolPinger (preferred: it
// also reports saturation).
type Pinger interface {
	Ping(ctx context.Context) error
}

// SaturationReporter is optionally implemented by a Pinger. Saturated
// reports that every pool connection is checked out (so a ping would only
// wait in the acquire queue) and the cumulative number of successful
// acquires, which keeps increasing while requests complete.
type SaturationReporter interface {
	Saturated() (saturated bool, acquires int64)
}

// PoolPinger adapts *pgxpool.Pool for Readyz with saturation reporting.
type PoolPinger struct{ Pool *pgxpool.Pool }

// Ping pings through the pool.
func (p PoolPinger) Ping(ctx context.Context) error { return p.Pool.Ping(ctx) }

// Saturated reports whether all MaxConns connections are acquired, and the
// pool's cumulative acquire count.
func (p PoolPinger) Saturated() (bool, int64) {
	st := p.Pool.Stat()
	return st.AcquiredConns() >= st.MaxConns(), st.AcquireCount()
}

// PingTimeout bounds the database ping done by /readyz.
const PingTimeout = 2 * time.Second

// RecentPingWindow is how long a successful ping vouches for the database
// while the pool is saturated.
const RecentPingWindow = 30 * time.Second

// Problem codes returned by /readyz.
const (
	CodeDatabaseUnavailable = "database_unavailable"
	CodeShuttingDown        = "shutting_down"
)

// Readiness is the process-wide "accepting traffic" flag. The zero value is
// ready; main calls SetShuttingDown when SIGTERM/SIGINT arrives.
type Readiness struct {
	shuttingDown atomic.Bool
}

// SetShuttingDown makes /readyz answer 503 from now on.
func (r *Readiness) SetShuttingDown() { r.shuttingDown.Store(true) }

// ShuttingDown reports whether shutdown has begun.
func (r *Readiness) ShuttingDown() bool { return r != nil && r.shuttingDown.Load() }

// Livez returns 200 {"status":"ok"} while the process serves HTTP.
func Livez() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		httpx.WriteJSON(w, r, http.StatusOK, map[string]string{"status": "ok"})
	}
}

// Readyz returns 200 {"status":"ok"} when not shutting down and db answers a
// ping within PingTimeout; otherwise a 503 problem. When db implements
// SaturationReporter and the pool is saturated, a ping that succeeded within
// RecentPingWindow, or acquire progress since the previous probe, is enough
// (busy is not unready). db may be nil (no
// database configured, e.g. in unit tests). No internal error text reaches
// the client.
func Readyz(db Pinger, ready *Readiness, logger *slog.Logger) http.HandlerFunc {
	return readyz(db, ready, logger, time.Now)
}

func readyz(db Pinger, ready *Readiness, logger *slog.Logger, now func() time.Time) http.HandlerFunc {
	var (
		lastOK       atomic.Int64 // unix nanos of the last successful ping
		lastAcquires atomic.Int64 // acquire count seen by the previous probe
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
			prev := lastAcquires.Swap(acquires)
			if saturated {
				progressed := prev != 0 && prev < acquires
				last := lastOK.Load()
				if progressed || (last != 0 && now().Sub(time.Unix(0, last)) < RecentPingWindow) {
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
			lastOK.Store(now().UnixNano())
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
