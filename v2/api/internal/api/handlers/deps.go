// Package handlers is the composition root of the strict-server
// implementation of openapi.yaml (gen.StrictServerInterface).
//
// Composition: API embeds one *XxxHandlers struct per feature area at depth
// 1 and the generated Unimplemented fallback at depth 2 (through fallback).
// Go method promotion picks the shallowest method, so an operation
// implemented by a feature struct overrides the 501 fallback, and two
// feature structs implementing the same operation fail to compile
// (ambiguous selector). Each feature area lives in its own file(s) and only
// adds methods to its own struct:
//
//	session.go  SessionHandlers  devLogin, logout, logoutAll, revokeUserSessions (core)
//	me.go       MeHandlers       getMe, updateMe, … (web worker)
//	org.go      OrgHandlers      tenant, divisions, teams, users, people (org worker)
//	objectives.go ObjectiveHandlers objectives, KPIs, weights, objective people (wave 3)
//	projects.go ProjectHandlers  project templates, projects, project people (wave 3)
//	tasks.go    TaskHandlers     my tasks, tasks, checklist (wave 3)
//	work_shared.go               helpers shared by the three wave-3 areas
//	reviews.go  ReviewHandlers   submitTask, getReview, decideReview, listMyReviews
//	                             + Deps.reviewHistory (J-S6 hook for TaskDetail) (wave 4)
//	timetracking.go TimeHandlers startTimer, stopTimer, getMyActiveTimeEntry, listMyTimeEntries (wave 4)
//	knowledge.go KnowledgeHandlers listKnowledge, get/create/update/deleteKnowledge (wave 4)
//	auditview.go AuditHandlers   listAuditEvents (wave 4)
//	dashboard.go DashboardHandlers getDashboard* (wave 5, dashboard agent)
//	ecopa_auth.go EcopaAuthHandlers getAuthConfig, getEcopaOnboarding,
//	                             createEcopaWorkspace (wave 5, ecopa-sso)
//	ecopa_platform.go EcopaPlatformHandlers getEcopaIntegration, put/deleteEcopaApiToken,
//	                             runEcopaReconcile, listEcopaReconcileRuns (wave 5, ecopa-platform)
//	ecopa_root.go EcopaRootHandlers root routes outside /api/v1 (plain net/http,
//	                             not generated): redirect/callback in ecopa_sso_root.go
//	                             (ecopa-sso), webhook/back-channel logout in
//	                             ecopa_events_root.go (ecopa-events)
//
// To add an area: create its struct embedding *Deps, add it to API and New.
package handlers

import (
	"context"
	"log/slog"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/palemo/palemo/v2/api/internal/auth"
	"github.com/palemo/palemo/v2/api/internal/authz"
	ecopaconfig "github.com/palemo/palemo/v2/api/internal/ecopa/config"
	"github.com/palemo/palemo/v2/api/internal/ecopa/oidcrp"
	"github.com/palemo/palemo/v2/api/internal/idempotency"
	"github.com/palemo/palemo/v2/api/internal/org"
	"github.com/palemo/palemo/v2/api/internal/platform/clientip"
	"github.com/palemo/palemo/v2/api/internal/platform/config"
	"github.com/palemo/palemo/v2/api/internal/platform/db"
	"github.com/palemo/palemo/v2/api/internal/platform/jobs"
	"github.com/palemo/palemo/v2/api/internal/platform/ratelimit"
	"github.com/palemo/palemo/v2/api/internal/progress"
)

// Deps are the shared dependencies of every handler struct. Authorization
// (authz.Require / authz.Decide) and audit (audit.Record) are package
// functions; queries are q.New(tx) inside InTx.
type Deps struct {
	Pool        *pgxpool.Pool
	Logger      *slog.Logger
	Config      *config.Config
	Sessions    *auth.Service
	Idempotency *idempotency.Service
	Limiter     *ratelimit.Limiter
	ClientIP    *clientip.Resolver
	// Now is the clock (time.Now when nil); tests inject a fixed time.
	Now func() time.Time

	// EcopaProfileURL returns {ecopa_url}/profile/edit when the Ecopa
	// integration is on (Me.ecopa_profile_url); nil or ok=false → null.
	// Wired in main (ecopa-sso implements it on the ecopa/config store).
	EcopaProfileURL func(ctx context.Context) (string, bool)
	// Ecopa holds the phase-8 services used by the Ecopa handlers (nil
	// fields → those handlers answer 503/404 as documented in each file).
	Ecopa *EcopaDeps
}

// Today is the current calendar date in the DEFAULT organization time zone
// (progress.Location, Asia/Jakarta). Deprecated for request paths: use
// TodayFor(ctx), which uses the caller's tenant time zone (tenants.timezone).
// Only the TodayFor fallback (no principal in ctx) still calls it.
func (d *Deps) Today() time.Time {
	return d.TodayIn(progress.Location)
}

// NowTime is the current instant from the injectable clock (Deps.Now).
func (d *Deps) NowTime() time.Time {
	if d.Now != nil {
		return d.Now()
	}
	return time.Now()
}

// TodayIn is the current calendar date in loc (progress.DateOf: 00:00 UTC of
// the local day).
func (d *Deps) TodayIn(loc *time.Location) time.Time {
	return progress.DateOf(d.NowTime(), loc)
}

// TodayFor is the current calendar date in the caller's tenant time zone
// (principal loaded with tenants.timezone; default Asia/Jakarta). Use it for
// due filters, weeks, past-year checks, elapsed time and risk, e.g.
// &tasks.Service{Today: func() time.Time { return h.TodayFor(ctx) }}.
func (d *Deps) TodayFor(ctx context.Context) time.Time {
	if p, ok := authz.PrincipalFrom(ctx); ok {
		return d.TodayIn(p.Loc())
	}
	return d.Today()
}

// InTx runs fn in the caller's tenant transaction (tenant from the session,
// never from the client). For idempotent operations it reuses the
// transaction opened by the idempotency middleware, so the mutation, its
// audit event and the stored response commit together. Never begin another
// transaction inside fn.
//
// Archive guard (migration 000034): after fn succeeded and before commit, the
// divisions of every division write action authz.Require allowed in this
// request are re-checked under FOR KEY SHARE (org.RequireActiveDivisions),
// so a concurrent archive either sees this mutation committed or makes it
// roll back with 409 division_archived. One query, only for writes.
func (d *Deps) InTx(ctx context.Context, fn func(tx pgx.Tx) error) error {
	guarded := func(tx pgx.Tx) error {
		if err := fn(tx); err != nil {
			return err
		}
		ids := authz.WrittenDivisions(ctx)
		if len(ids) == 0 {
			return nil
		}
		p, err := authz.MustPrincipal(ctx)
		if err != nil {
			return err
		}
		return org.RequireActiveDivisions(ctx, tx, p.TenantID, ids, nil)
	}
	if tx, ok := idempotency.TxFrom(ctx); ok {
		return guarded(tx)
	}
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return err
	}
	return db.InTenantTx(ctx, d.Pool, p.TenantID, guarded)
}

// EcopaDeps are the phase-8 services shared by the Ecopa handlers (wired in
// cmd/api/main.go). Fields may be nil in tests; handlers must then answer
// as "integration disabled" instead of panicking.
type EcopaDeps struct {
	// Config is the ecopa_config_integration store (secrets via secretbox).
	Config *ecopaconfig.Store
	// RP is the OIDC relying party (discovery, KeySet, verifiers, exchange);
	// it implements oidcrp.LogoutVerifier for the back-channel logout.
	RP *oidcrp.RP
	// Jobs inserts River jobs (manual reconcile). Set by main after
	// jobs.Start (insert-only when PALEMO_JOBS=off).
	Jobs *jobs.Client
}

type requestKey struct{}

// WithRequest is a strict middleware that exposes the *http.Request to
// handlers through RequestFrom (cookies for login rotation).
func WithRequest(f func(ctx context.Context, w http.ResponseWriter, r *http.Request, request any) (any, error), _ string) func(ctx context.Context, w http.ResponseWriter, r *http.Request, request any) (any, error) {
	return func(ctx context.Context, w http.ResponseWriter, r *http.Request, request any) (any, error) {
		return f(context.WithValue(ctx, requestKey{}, r), w, r, request)
	}
}

// RequestFrom returns the HTTP request stored by WithRequest.
func RequestFrom(ctx context.Context) (*http.Request, bool) {
	r, ok := ctx.Value(requestKey{}).(*http.Request)
	return r, ok
}
