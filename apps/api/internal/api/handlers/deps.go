package handlers

import (
	"context"
	"log/slog"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/palemo/palemo/api/internal/auth"
	"github.com/palemo/palemo/api/internal/authz"
	"github.com/palemo/palemo/api/internal/collab"
	ecopaconfig "github.com/palemo/palemo/api/internal/ecopa/config"
	"github.com/palemo/palemo/api/internal/ecopa/oidcrp"
	"github.com/palemo/palemo/api/internal/files"
	"github.com/palemo/palemo/api/internal/idempotency"
	"github.com/palemo/palemo/api/internal/objectstore"
	"github.com/palemo/palemo/api/internal/org"
	"github.com/palemo/palemo/api/internal/platform/clientip"
	"github.com/palemo/palemo/api/internal/platform/config"
	"github.com/palemo/palemo/api/internal/platform/db"
	"github.com/palemo/palemo/api/internal/platform/db/q"
	"github.com/palemo/palemo/api/internal/platform/jobs"
	"github.com/palemo/palemo/api/internal/platform/ratelimit"
	"github.com/palemo/palemo/api/internal/progress"
)

type Deps struct {
	Pool        *pgxpool.Pool
	Logger      *slog.Logger
	Config      *config.Config
	Sessions    *auth.Service
	Idempotency *idempotency.Service
	Limiter     *ratelimit.Limiter
	ClientIP    *clientip.Resolver
	ObjectStore objectstore.Store
	Files       *files.Service
	Events      collab.Enqueuer
	Now         func() time.Time

	EcopaProfileURL func(ctx context.Context, db q.DBTX) (string, bool)
	Ecopa           *EcopaDeps
}

func (d *Deps) Today() time.Time {
	return d.TodayIn(progress.Location)
}

func (d *Deps) NowTime() time.Time {
	if d.Now != nil {
		return d.Now()
	}
	return time.Now()
}

func (d *Deps) TodayIn(loc *time.Location) time.Time {
	return progress.DateOf(d.NowTime(), loc)
}

func (d *Deps) TodayFor(ctx context.Context) time.Time {
	if p, ok := authz.PrincipalFrom(ctx); ok {
		return d.TodayIn(p.Loc())
	}
	return d.Today()
}

func (d *Deps) InTx(ctx context.Context, fn func(tx pgx.Tx) error) error {
	withArchivedDivisionGuard := func(tx pgx.Tx) error {
		if err := fn(tx); err != nil {
			return err
		}
		writtenDivisionIDs := authz.WrittenDivisions(ctx)
		if len(writtenDivisionIDs) == 0 {
			return nil
		}
		p, err := authz.MustPrincipal(ctx)
		if err != nil {
			return err
		}
		return org.RequireActiveDivisions(ctx, tx, p.TenantID, writtenDivisionIDs, nil)
	}
	if tx, ok := idempotency.TxFrom(ctx); ok {
		return withArchivedDivisionGuard(tx)
	}
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return err
	}
	return db.InTenantTx(ctx, d.Pool, p.TenantID, withArchivedDivisionGuard)
}

type EcopaDeps struct {
	Config *ecopaconfig.Store
	RP     *oidcrp.RP
	Jobs   *jobs.Client
}

type requestKey struct{}

func WithRequest(f func(ctx context.Context, w http.ResponseWriter, r *http.Request, request any) (any, error), _ string) func(ctx context.Context, w http.ResponseWriter, r *http.Request, request any) (any, error) {
	return func(ctx context.Context, w http.ResponseWriter, r *http.Request, request any) (any, error) {
		return f(context.WithValue(ctx, requestKey{}, r), w, r, request)
	}
}

func RequestFrom(ctx context.Context) (*http.Request, bool) {
	r, ok := ctx.Value(requestKey{}).(*http.Request)
	return r, ok
}
