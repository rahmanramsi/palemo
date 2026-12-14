// Package reconcile is the Ecopa access reconciliation worker (contract
// #09, ECOPA.md §11): periodic every 6 h (unique per period) and manual
// (POST /api/v1/platform/ecopa/reconcile), active only when
// config.Values.ReconcileReady.
//
// A run is all-or-nothing on the Ecopa side: the complete list of active
// accesses is fetched first (every page, bounded), and any HTTP, decoding
// or pagination inconsistency fails the job before a single row changes.
// Only then are the linked users of every linked tenant compared, per
// tenant in RLS transactions of at most BatchSize users:
//
//   - linked, active locally, absent from the active list → revoked, live
//     sessions revoked, audit user.access_revoked_by_reconcile;
//   - linked, revoked locally, present in the active list → restored,
//     audit user.access_restored_by_reconcile;
//   - only rows whose ecopa_access_event_at is older than the run start
//     (t0) change, and only changed rows get ecopa_access_event_at = t0 (a
//     webhook applied during the run wins);
//   - users are never created, and role, membership and divisions are
//     never touched.
//
// When the revocations would exceed RecheckRatio of the locally active
// linked users, every candidate is re-checked with GET
// /api/users/{id}/app-accesses before anything changes (guard against a
// partial list).
//
// Owner: ecopa-platform. Register is called by cmd/api/main.go (signature
// fixed by the foundation).
package reconcile

import (
	"context"
	"encoding/json/jsontext"
	"encoding/json/v2"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/url"
	"slices"
	"strconv"
	"strings"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/riverqueue/river"
	"github.com/riverqueue/river/rivertype"

	"github.com/palemo/palemo/v2/api/internal/audit"
	"github.com/palemo/palemo/v2/api/internal/ecopa/config"
	"github.com/palemo/palemo/v2/api/internal/platform/db"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/platform/jobs"
	"github.com/palemo/palemo/v2/api/internal/platform/reqctx"
)

// Kind is the River job kind of a reconciliation run.
const Kind = "ecopa_reconcile"

// Trigger values (EcopaReconcileRun.trigger).
const (
	TriggerManual   = "manual"
	TriggerPeriodic = "periodic"
)

// Limits (ECOPA.md §11).
const (
	Interval       = 6 * time.Hour
	PerPage        = 200
	MaxPages       = 500 // 100 000 accesses
	RequestTimeout = 15 * time.Second
	BatchSize      = 500
	RecheckRatio   = 0.20
	// MaxRechecks bounds the per-user re-checks of one run; above it the
	// run fails without changes (an operator must look at Ecopa first).
	MaxRechecks = 2000
	// JobTimeout bounds one attempt (500 pages × 15 s worst case + DB work).
	JobTimeout = 3 * time.Hour
	// MaxAttempts: River retries a failed run with backoff, then discards it
	// (the next periodic run starts fresh).
	MaxAttempts = 3
	// maxBody caps one Ecopa response.
	maxBody = 8 << 20
)

// Audit actions.
const (
	ActionRevoked   = "user.access_revoked_by_reconcile"
	ActionRestored  = "user.access_restored_by_reconcile"
	ActionCompleted = "ecopa.reconcile_completed"
)

// Args are the job args (no secrets: the API token is read from
// ecopa/config inside Work).
type Args struct {
	// Trigger is "manual" or "periodic" (EcopaReconcileRun.trigger).
	Trigger string `json:"trigger"`
}

// Kind implements river.JobArgs.
func (Args) Kind() string { return Kind }

// Deps are the dependencies of the worker.
type Deps struct {
	Pool       *pgxpool.Pool
	Logger     *slog.Logger
	Config     *config.Store
	HTTPClient *http.Client // nil → 15 s timeout, no redirects
	// Now is the clock (time.Now when nil).
	Now func() time.Time
}

// ErrUnavailable means the §11 prerequisites are not met (integration off,
// registration not active, no API token, no ecopa_url/app_slug).
var ErrUnavailable = errors.New("ecopa reconcile: prerequisites not met (integration on, registration active, api_token)")

// unavailable is ErrUnavailable with the first unmet prerequisite (a
// config.Blocker* value, EcopaReconcileRun.skip_reason). Its text is
// ErrUnavailable's, so the job error stays what operators know.
type unavailable struct{ reason string }

func (u *unavailable) Error() string        { return ErrUnavailable.Error() }
func (u *unavailable) Is(target error) bool { return target == ErrUnavailable }

func unavailableErr(v config.Values) error {
	r := v.ReconcileBlocker()
	if r == "" {
		r = config.BlockerConfigurationIncomplete
	}
	return &unavailable{reason: r}
}

// Error codes of a failed or skipped attempt (openapi EcopaReconcileErrorCode),
// recorded in the job output at the end of the attempt (never upstream
// bodies or secrets).
const (
	CodePrerequisitesNotMet  = "prerequisites_not_met"
	CodeRunInProgress        = "run_in_progress"
	CodeEcopaUnreachable     = "ecopa_unreachable"
	CodeEcopaAuthFailed      = "ecopa_auth_failed"
	CodeEcopaError           = "ecopa_error"
	CodeEcopaInvalidResponse = "ecopa_invalid_response"
	CodeTooManyRevocations   = "too_many_revocations"
	CodeInvalidConfiguration = "invalid_configuration"
	CodeInternal             = "internal"
)

// SkipRunInProgress is the skip reason of a run cancelled because another
// run held the lock (the other values are config.Blocker*).
const SkipRunInProgress = "run_in_progress"

// codedError tags an error with its error code.
type codedError struct {
	code string
	err  error
}

func (e *codedError) Error() string { return e.err.Error() }
func (e *codedError) Unwrap() error { return e.err }

func coded(code string, err error) error { return &codedError{code: code, err: err} }

// Classify returns the error code and skip reason ("" unless skipped) of
// a failed or skipped attempt; nil → "", "".
func Classify(err error) (code, skip string) {
	if err == nil {
		return "", ""
	}
	var u *unavailable
	if errors.As(err, &u) {
		return CodePrerequisitesNotMet, u.reason
	}
	if errors.Is(err, ErrUnavailable) {
		return CodePrerequisitesNotMet, config.BlockerConfigurationIncomplete
	}
	if errors.Is(err, errBusy) {
		return CodeRunInProgress, SkipRunInProgress
	}
	var ce *codedError
	if errors.As(err, &ce) {
		return ce.code, ""
	}
	var he *errHTTP
	if errors.As(err, &he) {
		if he.status == http.StatusUnauthorized || he.status == http.StatusForbidden {
			return CodeEcopaAuthFailed, ""
		}
		return CodeEcopaError, ""
	}
	return CodeInternal, ""
}

// Result is the run summary, recorded as the River job output and in
// platform_audit_events (ecopa.reconcile_completed). No personal data.
// A failed or skipped attempt records ErrorCode (and SkipReason) instead
// (River merges the output into the job metadata for every final state).
type Result struct {
	Checked  int `json:"checked"`  // linked users compared
	Revoked  int `json:"revoked"`  // access revoked
	Restored int `json:"restored"` // access restored
	Active   int `json:"active"`   // active accesses listed by Ecopa
	Pages    int `json:"pages"`    // pages fetched
	Rechecks int `json:"rechecks"` // per-user re-checks performed
	// ErrorCode / SkipReason: set only for a failed or skipped attempt
	// (Classify), empty for a completed run.
	ErrorCode  string `json:"error_code,omitempty"`
	SkipReason string `json:"skip_reason,omitempty"`
}

// Register adds the reconcile worker and its periodic job to reg.
func Register(reg *jobs.Registry, d Deps) {
	jobs.AddWorker(reg, &Worker{d: d})
	reg.AddPeriodic(river.NewPeriodicJob(river.PeriodicInterval(Interval),
		func() (river.JobArgs, *river.InsertOpts) { return Args{Trigger: TriggerPeriodic}, PeriodicInsertOpts() },
		&river.PeriodicJobOpts{ID: Kind}))
}

// PeriodicInsertOpts is unique per 6 h period and trigger (a manual run in
// the same period is not blocked by, and does not block, the periodic one).
func PeriodicInsertOpts() *river.InsertOpts {
	return &river.InsertOpts{MaxAttempts: MaxAttempts, UniqueOpts: river.UniqueOpts{ByArgs: true, ByPeriod: Interval}}
}

// ManualInsertOpts are the options of a manual run: unique while a manual
// run is queued or running (a second "run now" returns the existing job;
// res.UniqueSkippedAsDuplicate), not blocked by finished runs.
func ManualInsertOpts() *river.InsertOpts {
	return &river.InsertOpts{MaxAttempts: MaxAttempts, UniqueOpts: river.UniqueOpts{ByArgs: true,
		ByState: []rivertype.JobState{rivertype.JobStateAvailable, rivertype.JobStatePending,
			rivertype.JobStateRunning, rivertype.JobStateRetryable, rivertype.JobStateScheduled}}}
}

// runLockKey is the session advisory lock that keeps manual and periodic
// runs from overlapping (River uniqueness is per trigger).
const runLockKey int64 = 0x7061_6c65_6d6f_7263 // "palemorc"

// errBusy: another reconciliation holds runLockKey.
var errBusy = errors.New("ecopa reconcile: another run is in progress")

// Worker is the River worker of Kind.
type Worker struct {
	river.WorkerDefaults[Args]
	d Deps
}

// Timeout implements river.Worker (the default 1 min is too short).
func (w *Worker) Timeout(*river.Job[Args]) time.Duration { return JobTimeout }

// Work runs one reconciliation. Not ready → the job is cancelled (no
// retry); any other error fails the attempt without changes.
func (w *Worker) Work(ctx context.Context, job *river.Job[Args]) error {
	res, err := w.work(ctx, job)
	if err == nil {
		return river.RecordOutput(ctx, res)
	}
	// Record the stable code with the failed/skipped attempt. River
	// merges the recorded output into the job metadata for cancelled,
	// retryable and discarded jobs too; a later successful attempt
	// replaces it.
	code, skip := Classify(err)
	if rerr := river.RecordOutput(ctx, Result{ErrorCode: code, SkipReason: skip}); rerr != nil {
		w.d.logger().ErrorContext(ctx, "ecopa reconcile: recording the error code failed", "job_id", job.ID, "err", rerr)
	}
	if skip != "" {
		return river.JobCancel(err)
	}
	return err
}

// work runs one attempt; a skip is returned as an error that Classify maps
// to a skip reason (the caller cancels the job: no retry).
func (w *Worker) work(ctx context.Context, job *river.Job[Args]) (Result, error) {
	if w.d.Pool == nil {
		return Result{}, &unavailable{reason: config.BlockerConfigurationIncomplete}
	}
	conn, err := w.d.Pool.Acquire(ctx)
	if err != nil {
		return Result{}, err
	}
	defer conn.Release()
	var locked bool
	if err := conn.QueryRow(ctx, `SELECT pg_try_advisory_lock($1)`, runLockKey).Scan(&locked); err != nil {
		return Result{}, err
	}
	if !locked {
		// The running reconciliation covers this request.
		return Result{}, errBusy
	}
	defer func() {
		_, _ = conn.Exec(context.WithoutCancel(ctx), `SELECT pg_advisory_unlock($1)`, runLockKey)
	}()
	return Run(ctx, w.d, job.ID)
}

func (d Deps) logger() *slog.Logger {
	if d.Logger != nil {
		return d.Logger
	}
	return slog.New(slog.DiscardHandler)
}

func (d Deps) now() time.Time {
	if d.Now != nil {
		return d.Now()
	}
	return time.Now()
}

func (d Deps) client() *http.Client {
	if d.HTTPClient != nil {
		return d.HTTPClient
	}
	return &http.Client{Timeout: RequestTimeout,
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
}

// ref is one linked user of one tenant.
type ref struct {
	tenant, user uuid.UUID
	sub          string
}

// Run performs one reconciliation (exported for tests and the CLI). jobID
// is used only as the audit request id ("reconcile-<id>").
func Run(ctx context.Context, d Deps, jobID int64) (Result, error) {
	log := d.logger()
	var res Result
	if d.Config == nil || d.Pool == nil {
		return res, &unavailable{reason: config.BlockerConfigurationIncomplete}
	}
	v, err := d.Config.Load(ctx, nil)
	if err != nil {
		return res, err
	}
	if !v.ReconcileReady() {
		return res, unavailableErr(v)
	}
	tok, ok, err := d.Config.Secret(ctx, nil, config.KeyAPIToken)
	if err != nil {
		return res, err
	}
	if !ok {
		return res, &unavailable{reason: config.BlockerAPITokenMissing}
	}
	api := &ecopaAPI{http: d.client(), base: v.EcopaURL, slug: v.AppSlug, token: string(tok.Bytes())}
	if err := api.validate(); err != nil {
		return res, coded(CodeInvalidConfiguration, err)
	}

	// 1. Complete active list (any failure → no changes).
	t0 := d.now().UTC()
	active, pages, err := api.activeSubs(ctx)
	res.Pages, res.Active = pages, len(active)
	if err != nil {
		log.ErrorContext(ctx, "ecopa reconcile: listing accesses failed; nothing changed", "job_id", jobID, "pages", pages, "err", err)
		return res, upstream(err)
	}

	// 2. Plan: compare every linked user (read-only RLS transactions).
	var revoke, restore []ref
	localActive := 0
	err = forEachLinkedUser(ctx, d.Pool, func(r ref, status string) {
		res.Checked++
		_, listed := active[r.sub]
		switch {
		case status == "active":
			localActive++
			if !listed {
				revoke = append(revoke, r)
			}
		case status == "revoked" && listed:
			restore = append(restore, r)
		}
	})
	if err != nil {
		return res, err
	}

	// 3. Guard against a partial list: re-check every candidate per user.
	if len(revoke) > 0 && float64(len(revoke)) > RecheckRatio*float64(localActive) {
		subs := map[string]bool{}
		for _, r := range revoke {
			subs[r.sub] = false
		}
		if len(subs) > MaxRechecks {
			err := fmt.Errorf("ecopa reconcile: %d revocation candidates exceed the re-check limit %d; nothing changed", len(subs), MaxRechecks)
			log.ErrorContext(ctx, err.Error(), "job_id", jobID)
			return res, coded(CodeTooManyRevocations, err)
		}
		for sub := range subs {
			has, err := api.userHasAccess(ctx, sub)
			res.Rechecks++
			if err != nil {
				log.ErrorContext(ctx, "ecopa reconcile: per-user re-check failed; nothing changed", "job_id", jobID, "err", err)
				return res, upstream(err)
			}
			subs[sub] = has
		}
		revoke = slices.DeleteFunc(revoke, func(r ref) bool { return subs[r.sub] })
	}

	// 4. Apply per tenant in batches.
	actx := reqctx.WithRequestID(ctx, "reconcile-"+strconv.FormatInt(jobID, 10))
	rv, rs, err := apply(actx, d.Pool, t0, revoke, restore)
	res.Revoked, res.Restored = rv, rs
	if err != nil {
		log.ErrorContext(ctx, "ecopa reconcile: applying changes failed (committed batches stay)", "job_id", jobID,
			"revoked", rv, "restored", rs, "err", err)
		return res, err
	}

	// 5. Summary.
	if err := audit.RecordPlatform(actx, d.Pool, audit.PlatformEvent{Action: ActionCompleted, ActorType: audit.PlatformActorSystem,
		After: audit.Fields{"job_id": jobID, "checked": res.Checked, "revoked": res.Revoked, "restored": res.Restored,
			"active": res.Active, "pages": res.Pages, "rechecks": res.Rechecks}}); err != nil {
		return res, err
	}
	log.InfoContext(ctx, "ecopa reconcile completed", "job_id", jobID, "checked", res.Checked, "revoked", res.Revoked,
		"restored", res.Restored, "active", res.Active, "pages", res.Pages, "rechecks", res.Rechecks)
	return res, nil
}

// forEachLinkedUser visits the Ecopa-linked users of every linked tenant
// (tenants via the maint_list_tenants definer, users in RLS transactions of
// BatchSize rows, keyset by id).
func forEachLinkedUser(ctx context.Context, pool *pgxpool.Pool, visit func(r ref, status string)) error {
	var after *uuid.UUID
	for {
		tenants, err := q.New(pool).GlobalReconcileLinkedTenants(ctx, q.GlobalReconcileLinkedTenantsParams{AfterID: after, PageSize: 1000})
		if err != nil {
			return fmt.Errorf("ecopa reconcile: list tenants: %w", err)
		}
		for _, t := range tenants {
			last := uuid.Nil()
			for {
				var rows []q.ReconcileLinkedUsersRow
				err := db.InTenantTx(ctx, pool, t, func(tx pgx.Tx) error {
					var err error
					rows, err = q.New(tx).ReconcileLinkedUsers(ctx, q.ReconcileLinkedUsersParams{TenantID: t, AfterID: last, BatchSize: BatchSize})
					return err
				})
				if err != nil {
					return fmt.Errorf("ecopa reconcile: list users: %w", err)
				}
				for _, r := range rows {
					visit(ref{tenant: t, user: r.ID, sub: r.EcopaSub}, r.AppAccessStatus)
				}
				if len(rows) < BatchSize {
					break
				}
				last = rows[len(rows)-1].ID
			}
		}
		if len(tenants) < 1000 {
			return nil
		}
		last := tenants[len(tenants)-1]
		after = &last
	}
}

// apply revokes/restores per tenant in batches of BatchSize, each batch in
// one RLS transaction with its audit events.
func apply(ctx context.Context, pool *pgxpool.Pool, t0 time.Time, revoke, restore []ref) (revoked, restored int, err error) {
	type batch struct{ revoke, restore []uuid.UUID }
	byTenant := map[uuid.UUID]*batch{}
	var order []uuid.UUID
	get := func(t uuid.UUID) *batch {
		b, ok := byTenant[t]
		if !ok {
			b = &batch{}
			byTenant[t] = b
			order = append(order, t)
		}
		return b
	}
	for _, r := range revoke {
		get(r.tenant).revoke = append(get(r.tenant).revoke, r.user)
	}
	for _, r := range restore {
		get(r.tenant).restore = append(get(r.tenant).restore, r.user)
	}
	ts := pgtype.Timestamptz{Time: t0, Valid: true}
	for _, t := range order {
		b := byTenant[t]
		tctx := reqctx.WithTenantID(ctx, t)
		for len(b.revoke) > 0 || len(b.restore) > 0 {
			rv := b.revoke[:min(BatchSize, len(b.revoke))]
			rs := b.restore[:min(BatchSize-len(rv), len(b.restore))]
			b.revoke, b.restore = b.revoke[len(rv):], b.restore[len(rs):]
			err := db.InTenantTx(tctx, pool, t, func(tx pgx.Tx) error {
				qq := q.New(tx)
				var done, back []uuid.UUID
				if len(rv) > 0 {
					var err error
					if done, err = qq.ReconcileRevokeAccess(tctx, q.ReconcileRevokeAccessParams{T0: ts, TenantID: t, Ids: rv}); err != nil {
						return err
					}
					if len(done) > 0 {
						if _, err := qq.ReconcileRevokeSessions(tctx, q.ReconcileRevokeSessionsParams{TenantID: t, Ids: done}); err != nil {
							return err
						}
					}
					for _, id := range done {
						if err := audit.Record(tctx, tx, audit.Event{Action: ActionRevoked, EntityType: audit.EntityUser, EntityID: id, System: true,
							Before: audit.Fields{"app_access_status": "active"},
							After:  audit.Fields{"app_access_status": "revoked", "sessions_revoked": true}}); err != nil {
							return err
						}
					}
				}
				if len(rs) > 0 {
					var err error
					if back, err = qq.ReconcileRestoreAccess(tctx, q.ReconcileRestoreAccessParams{T0: ts, TenantID: t, Ids: rs}); err != nil {
						return err
					}
					for _, id := range back {
						if err := audit.Record(tctx, tx, audit.Event{Action: ActionRestored, EntityType: audit.EntityUser, EntityID: id, System: true,
							Before: audit.Fields{"app_access_status": "revoked"},
							After:  audit.Fields{"app_access_status": "active"}}); err != nil {
							return err
						}
					}
				}
				revoked += len(done)
				restored += len(back)
				return nil
			})
			if err != nil {
				return revoked, restored, fmt.Errorf("ecopa reconcile: apply: %w", err)
			}
		}
	}
	return revoked, restored, nil
}

// ---------------------------------------------------------------------------
// Ecopa Company API client (contract #09). Never logs or returns the token
// or response bodies.
// ---------------------------------------------------------------------------

type ecopaAPI struct {
	http  *http.Client
	base  string
	slug  string
	token string
}

func (a *ecopaAPI) validate() error {
	u, err := url.Parse(a.base)
	if err != nil || (u.Scheme != "https" && u.Scheme != "http") || u.Host == "" || u.User != nil {
		return errors.New("ecopa reconcile: ecopa_url is not a valid http(s) URL")
	}
	if a.slug == "" || strings.ContainsAny(a.slug, "/?#") {
		return errors.New("ecopa reconcile: invalid app_slug")
	}
	return nil
}

// upstream classifies an error of a call to Ecopa: already coded (transport,
// HTTP status) or a malformed/inconsistent answer (ecopa_invalid_response).
func upstream(err error) error {
	var ce *codedError
	var he *errHTTP
	if errors.As(err, &ce) || errors.As(err, &he) {
		return err
	}
	return coded(CodeEcopaInvalidResponse, err)
}

// errHTTP describes a failed call without the body or token.
type errHTTP struct {
	what   string
	status int
}

func (e *errHTTP) Error() string {
	return fmt.Sprintf("ecopa reconcile: %s: HTTP %d", e.what, e.status)
}

func (a *ecopaAPI) get(ctx context.Context, what, path string, query url.Values, out any) error {
	u, err := url.JoinPath(a.base, path) //nolint:gosec // path segments are url.PathEscape'd; "." and ".." subjects are rejected
	if err != nil {
		return coded(CodeInvalidConfiguration, fmt.Errorf("ecopa reconcile: %s: bad URL", what))
	}
	if len(query) > 0 {
		u += "?" + query.Encode()
	}
	rctx, cancel := context.WithTimeout(ctx, RequestTimeout)
	defer cancel()
	req, err := http.NewRequestWithContext(rctx, http.MethodGet, u, nil)
	if err != nil {
		return coded(CodeInvalidConfiguration, fmt.Errorf("ecopa reconcile: %s: build request", what))
	}
	req.Header.Set("Authorization", "Bearer "+a.token)
	req.Header.Set("Accept", "application/json")
	resp, err := a.http.Do(req)
	if err != nil {
		// *url.Error carries the URL (no secrets in it) and the cause.
		if errors.Is(err, context.DeadlineExceeded) {
			return coded(CodeEcopaUnreachable, fmt.Errorf("ecopa reconcile: %s: timeout after %s", what, RequestTimeout))
		}
		return coded(CodeEcopaUnreachable, fmt.Errorf("ecopa reconcile: %s: request failed: %w", what, unwrapURL(err)))
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode != http.StatusOK {
		_, _ = io.Copy(io.Discard, io.LimitReader(resp.Body, 64<<10))
		return &errHTTP{what: what, status: resp.StatusCode}
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, maxBody+1))
	if err != nil {
		return coded(CodeEcopaUnreachable, fmt.Errorf("ecopa reconcile: %s: read body: %w", what, err))
	}
	if len(body) > maxBody {
		return fmt.Errorf("ecopa reconcile: %s: response larger than %d bytes", what, maxBody)
	}
	if err := json.Unmarshal(body, out); err != nil {
		return fmt.Errorf("ecopa reconcile: %s: invalid JSON", what)
	}
	return nil
}

func unwrapURL(err error) error {
	var ue *url.Error
	if errors.As(err, &ue) {
		return ue.Err
	}
	return err
}

type access struct {
	UserID    jsontext.Value `json:"user_id"`
	AppSlug   string         `json:"app_slug"`
	RevokedAt jsontext.Value `json:"revoked_at"`
}

type pageMeta struct {
	CurrentPage int `json:"current_page"`
	LastPage    int `json:"last_page"`
	PerPage     int `json:"per_page"`
	Total       int `json:"total"`
}

type accessPage struct {
	Data *[]access `json:"data"`
	Meta *pageMeta `json:"meta"`
}

// subOf normalizes an Ecopa user id (JSON integer or string) to the string
// stored in users.ecopa_sub.
func subOf(v jsontext.Value) (string, bool) {
	switch v.Kind() {
	case '0':
		s := string(v)
		if _, err := strconv.ParseUint(s, 10, 64); err != nil {
			return "", false
		}
		return s, true
	case '"':
		var s string
		if json.Unmarshal(v, &s) != nil || s == "" || len(s) > 255 {
			return "", false
		}
		return s, true
	}
	return "", false
}

func isNull(v jsontext.Value) bool { return len(v) == 0 || v.Kind() == 'n' }

// activeSubs fetches every page of the application's active accesses.
func (a *ecopaAPI) activeSubs(ctx context.Context) (map[string]struct{}, int, error) {
	subs := map[string]struct{}{}
	path := "/api/apps/" + url.PathEscape(a.slug) + "/accesses"
	var first pageMeta
	pages := 0
	for page := 1; ; page++ {
		if page > MaxPages {
			return subs, pages, fmt.Errorf("ecopa reconcile: more than %d pages", MaxPages)
		}
		var p accessPage
		qv := url.Values{"per_page": {strconv.Itoa(PerPage)}, "include_revoked": {"false"}, "page": {strconv.Itoa(page)}}
		if err := a.get(ctx, "list accesses", path, qv, &p); err != nil {
			return subs, pages, err
		}
		pages++
		if p.Data == nil || p.Meta == nil {
			return subs, pages, errors.New("ecopa reconcile: list accesses: missing data or meta")
		}
		m := *p.Meta
		if page == 1 {
			first = m
			if m.LastPage < 1 || m.PerPage < 1 || m.Total < 0 {
				return subs, pages, errors.New("ecopa reconcile: list accesses: inconsistent meta")
			}
			if m.LastPage > MaxPages {
				return subs, pages, fmt.Errorf("ecopa reconcile: %d pages exceed the limit of %d", m.LastPage, MaxPages)
			}
		}
		if m.CurrentPage != page || m.LastPage != first.LastPage || m.PerPage != first.PerPage || m.Total != first.Total ||
			len(*p.Data) > m.PerPage {
			return subs, pages, errors.New("ecopa reconcile: list accesses: inconsistent meta across pages")
		}
		for _, it := range *p.Data {
			sub, ok := subOf(it.UserID)
			if !ok {
				return subs, pages, errors.New("ecopa reconcile: list accesses: invalid user_id")
			}
			if it.AppSlug != "" && it.AppSlug != a.slug {
				return subs, pages, errors.New("ecopa reconcile: list accesses: access of another application")
			}
			if !isNull(it.RevokedAt) {
				continue // include_revoked=false: defensive
			}
			subs[sub] = struct{}{}
		}
		if page >= m.LastPage {
			break
		}
	}
	if len(subs) > first.Total {
		return subs, pages, errors.New("ecopa reconcile: list accesses: more users than meta.total")
	}
	return subs, pages, nil
}

// userHasAccess re-checks one user: active when an access of this app with
// revoked_at null is listed.
func (a *ecopaAPI) userHasAccess(ctx context.Context, sub string) (bool, error) {
	if sub == "" || sub == "." || sub == ".." {
		return false, errors.New("ecopa reconcile: user app-accesses: invalid subject")
	}
	var p accessPage
	if err := a.get(ctx, "user app-accesses", "/api/users/"+url.PathEscape(sub)+"/app-accesses", nil, &p); err != nil {
		return false, err
	}
	if p.Data == nil {
		return false, errors.New("ecopa reconcile: user app-accesses: missing data")
	}
	for _, it := range *p.Data {
		if it.AppSlug == a.slug && isNull(it.RevokedAt) {
			return true, nil
		}
	}
	return false, nil
}
