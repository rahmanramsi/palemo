package reconcile_test

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/base64"
	"encoding/json/v2"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/ecopa/config"
	"github.com/palemo/palemo/v2/api/internal/ecopa/reconcile"
	"github.com/palemo/palemo/v2/api/internal/platform/secretbox"
	"github.com/palemo/palemo/v2/api/internal/platform/testdb"
)

const (
	slug  = "palemo"
	token = "test-api-token-0123456789-SECRET"
)

type fakeEcopa struct {
	mu        sync.Mutex
	active    []string
	perPage   int
	failPage  int
	userCalls int
	listCalls int
	authBad   int
	missing   map[string]bool
	assigned  map[string]bool
}

func (f *fakeEcopa) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if r.Header.Get("Authorization") != "Bearer "+token {
		f.authBad++
		http.Error(w, `{"message":"Unauthenticated."}`, http.StatusUnauthorized)
		return
	}
	switch {
	case r.URL.Path == "/api/apps/"+slug+"/accesses":
		f.listCalls++
		if r.URL.Query().Get("per_page") != "200" || r.URL.Query().Get("include_revoked") != "false" {
			http.Error(w, "bad query", http.StatusBadRequest)
			return
		}
		page, _ := strconv.Atoi(r.URL.Query().Get("page"))
		if page == f.failPage {
			http.Error(w, "boom", http.StatusInternalServerError)
			return
		}
		last := max(1, (len(f.active)+f.perPage-1)/f.perPage)
		var data []map[string]any
		for i := (page - 1) * f.perPage; i < min(page*f.perPage, len(f.active)); i++ {
			n, _ := strconv.ParseInt(f.active[i], 10, 64)
			data = append(data, map[string]any{"id": i + 1, "user_id": n, "app_slug": slug, "revoked_at": nil})
		}
		if data == nil {
			data = []map[string]any{}
		}
		_ = json.MarshalWrite(w, map[string]any{"data": data,
			"meta": map[string]any{"current_page": page, "last_page": last, "per_page": f.perPage, "total": len(f.active)}})
	case strings.HasPrefix(r.URL.Path, "/api/users/") && strings.HasSuffix(r.URL.Path, "/app-accesses"):
		f.userCalls++
		sub := strings.TrimSuffix(strings.TrimPrefix(r.URL.Path, "/api/users/"), "/app-accesses")
		if f.missing[sub] {
			http.Error(w, `{"message":"Not Found."}`, http.StatusNotFound)
			return
		}
		data := []map[string]any{}
		if f.assigned[sub] {
			data = append(data, map[string]any{"id": 1, "user_id": sub, "app_slug": slug, "revoked_at": nil})
		}
		_ = json.MarshalWrite(w, map[string]any{"data": data})
	default:
		http.NotFound(w, r)
	}
}

type env struct {
	db     *testdb.DB
	deps   reconcile.Deps
	fake   *fakeEcopa
	logs   *bytes.Buffer
	tenant uuid.UUID
}

func newEnv(t *testing.T, active []string) *env {
	t.Helper()
	d := testdb.New(t)
	key := make([]byte, 32)
	_, _ = rand.Read(key)
	kr, err := secretbox.ParseKeyring("k1:" + base64.StdEncoding.EncodeToString(key))
	if err != nil {
		t.Fatal(err)
	}
	store := config.NewStore(d.App, kr)
	fake := &fakeEcopa{active: active, perPage: 2}
	srv := httptest.NewServer(fake)
	t.Cleanup(srv.Close)
	ctx := context.Background()
	for k, v := range map[string]string{config.KeyIntegrationStatus: "on", config.KeyRegistrationStatus: "active",
		config.KeyEcopaURL: srv.URL, config.KeyAppSlug: slug} {
		if err := store.Set(ctx, nil, k, v); err != nil {
			t.Fatal(err)
		}
	}
	if err := store.SetSecret(ctx, nil, config.KeyAPIToken, []byte(token)); err != nil {
		t.Fatal(err)
	}
	tenant := d.SeedTenant(t, "Acme")
	link(t, d, tenant, "org-1")
	logs := &bytes.Buffer{}
	return &env{db: d, fake: fake, logs: logs, tenant: tenant, deps: reconcile.Deps{Pool: d.App, Config: store,
		Logger: slog.New(slog.NewTextHandler(logs, nil)), HTTPClient: srv.Client()}}
}

func (e *env) addUser(t *testing.T, tenant uuid.UUID, sub, access string, eventAt *time.Time) uuid.UUID {
	t.Helper()
	id := uuid.NewV7()
	e.db.Seed(t, tenant, func(tx pgx.Tx) error {
		_, err := tx.Exec(context.Background(), `INSERT INTO users (id, tenant_id, email, display_name, tenant_role, ecopa_sub, app_access_status, ecopa_access_event_at)
			VALUES ($1, $2, $3, 'U', 'manager', $4, $5, $6)`, id, tenant, "u"+sub+"@x.test", sub, access, eventAt)
		return err
	})
	h := make([]byte, 32)
	_, _ = rand.Read(h)
	if _, err := e.db.Owner.Exec(context.Background(), `INSERT INTO sessions (token_hash, tenant_id, user_id, identity_provider, idle_expires_at, expires_at)
		VALUES ($1, $2, $3, 'ecopa', now() + interval '1 hour', now() + interval '2 hours')`, h, tenant, id); err != nil {
		t.Fatal(err)
	}
	return id
}

func link(t *testing.T, d *testdb.DB, tenant uuid.UUID, org string) {
	t.Helper()
	d.Seed(t, tenant, func(tx pgx.Tx) error {
		tag, err := tx.Exec(context.Background(), `UPDATE tenants SET ecopa_organization_id = $2 WHERE id = $1`, tenant, org)
		if err == nil && tag.RowsAffected() != 1 {
			err = fmt.Errorf("link %s: %d rows", tenant, tag.RowsAffected())
		}
		return err
	})
}

func (e *env) countIn(t *testing.T, tenant uuid.UUID, sql string, args ...any) int {
	t.Helper()
	var n int
	e.db.Seed(t, tenant, func(tx pgx.Tx) error { return tx.QueryRow(context.Background(), sql, args...).Scan(&n) })
	return n
}

type userState struct {
	access, role string
	eventAt      *time.Time
	liveSessions int
}

func (e *env) state(t *testing.T, id uuid.UUID) userState {
	t.Helper()
	var s userState
	err := e.db.Owner.QueryRow(context.Background(), `SELECT u.app_access_status, u.tenant_role, u.ecopa_access_event_at,
		(SELECT count(*) FROM sessions s WHERE s.user_id = u.id AND s.revoked_at IS NULL)
		FROM users u WHERE u.id = $1`, id).Scan(&s.access, &s.role, &s.eventAt, &s.liveSessions)
	if err != nil {
		t.Fatal(err)
	}
	return s
}

func (e *env) count(t *testing.T, sql string, args ...any) int {
	t.Helper()
	var n int
	if err := e.db.Owner.QueryRow(context.Background(), sql, args...).Scan(&n); err != nil {
		t.Fatal(err)
	}
	return n
}

func TestReconcileRevokesRestoresAndFollowsPagination(t *testing.T) {
	t.Parallel()
	e := newEnv(t, []string{"101", "102", "103", "104", "105"})
	ctx := context.Background()
	future := time.Now().Add(time.Hour)
	keep := e.addUser(t, e.tenant, "101", "active", nil)
	gone := e.addUser(t, e.tenant, "900", "active", nil)
	restoredFromPage3 := e.addUser(t, e.tenant, "105", "revoked", nil)
	webhookNewerThanRunStart := e.addUser(t, e.tenant, "901", "active", &future)
	other := e.db.SeedTenant(t, "Other")
	link(t, e.db, other, "org-2")
	otherGone := e.addUser(t, other, "902", "active", nil)
	usersBefore := e.count(t, `SELECT count(*) FROM users`)

	res, err := reconcile.Run(ctx, e.deps, 42)
	if err != nil {
		t.Fatalf("Run: %v\n%s", err, e.logs)
	}
	if res.Pages != 3 || res.Active != 5 || res.Checked != 5 || res.Revoked != 2 || res.Restored != 1 {
		t.Fatalf("result = %+v", res)
	}
	if e.fake.userCalls != 3 || res.Rechecks != 3 {
		t.Fatalf("re-checks = %d/%d, want 3", e.fake.userCalls, res.Rechecks)
	}
	for id, want := range map[uuid.UUID]string{keep: "active", gone: "revoked", restoredFromPage3: "active", webhookNewerThanRunStart: "active", otherGone: "revoked"} {
		s := e.state(t, id)
		if s.access != want || s.role != "manager" {
			t.Fatalf("user %s = %+v, want access %s role manager", id, s, want)
		}
	}
	if s := e.state(t, gone); s.liveSessions != 0 || s.eventAt == nil {
		t.Fatalf("revoked user: %+v (sessions must be revoked, event time set)", s)
	}
	if s := e.state(t, keep); s.liveSessions != 1 || s.eventAt != nil {
		t.Fatalf("unchanged user touched: %+v", s)
	}
	if s := e.state(t, webhookNewerThanRunStart); s.liveSessions != 1 || !s.eventAt.Equal(future.Truncate(time.Microsecond)) {
		t.Fatalf("newer event overwritten: %+v", s)
	}
	if n := e.count(t, `SELECT count(*) FROM users`); n != usersBefore {
		t.Fatalf("users %d → %d: reconcile must never create users", usersBefore, n)
	}
	if n := e.countIn(t, e.tenant, `SELECT count(*) FROM audit_events WHERE action = $1 AND actor_type = 'system'`, reconcile.ActionRevoked) +
		e.countIn(t, other, `SELECT count(*) FROM audit_events WHERE action = $1`, reconcile.ActionRevoked); n != 2 {
		t.Fatalf("revocation audit events = %d, want 2", n)
	}
	if n := e.countIn(t, e.tenant, `SELECT count(*) FROM audit_events WHERE action = $1`, reconcile.ActionRestored); n != 1 {
		t.Fatalf("restore audit events = %d, want 1", n)
	}
	if n := e.count(t, `SELECT count(*) FROM platform_audit_events WHERE action = $1 AND (after->>'revoked')::int = 2`, reconcile.ActionCompleted); n != 1 {
		t.Fatalf("summary platform audit = %d, want 1", n)
	}
	if e.fake.authBad != 0 {
		t.Fatal("requests without the bearer token")
	}
	if strings.Contains(e.logs.String(), token) {
		t.Fatal("logs contain the API token")
	}
}

func TestReconcileKeepsPlatformOwnersWithoutAssignment(t *testing.T) {
	t.Parallel()
	e := newEnv(t, []string{"101"})
	owner := e.addUser(t, e.tenant, "500", "active", nil)
	member := e.addUser(t, e.tenant, "501", "active", nil)
	e.db.Seed(t, e.tenant, func(tx pgx.Tx) error {
		_, err := tx.Exec(context.Background(), `UPDATE users SET platform_admin = true WHERE id = $1`, owner)
		return err
	})
	res, err := reconcile.Run(context.Background(), e.deps, 1)
	if err != nil || res.Revoked != 1 {
		t.Fatalf("Run: %+v %v", res, err)
	}
	if s := e.state(t, owner); s.access != "active" || s.liveSessions != 1 {
		t.Fatalf("Platform Owner without an assignment: %+v", s)
	}
	if s := e.state(t, member); s.access != "revoked" || s.liveSessions != 0 {
		t.Fatalf("member without an assignment: %+v", s)
	}
}

func TestReconcileRecheckTreatsUserUnknownToEcopaAsRevoked(t *testing.T) {
	t.Parallel()
	e := newEnv(t, []string{"101"})
	e.fake.missing = map[string]bool{"900": true}
	gone := e.addUser(t, e.tenant, "900", "active", nil)
	if _, err := reconcile.Run(context.Background(), e.deps, 1); err != nil {
		t.Fatal(err)
	}
	if s := e.state(t, gone); s.access != "revoked" || s.liveSessions != 0 || e.fake.userCalls != 1 {
		t.Fatalf("deleted Ecopa user: %+v, %d re-checks", s, e.fake.userCalls)
	}
}

func TestReconcileRechecksEveryCandidateWhenTheListHasSeveralPages(t *testing.T) {
	t.Parallel()
	active := []string{"101", "102", "103", "104", "105", "106"}
	e := newEnv(t, active)
	e.fake.assigned = map[string]bool{"900": true}
	for _, sub := range active {
		e.addUser(t, e.tenant, sub, "active", nil)
	}
	skippedByPagination := e.addUser(t, e.tenant, "900", "active", nil)
	res, err := reconcile.Run(context.Background(), e.deps, 1)
	if err != nil || res.Pages != 3 || res.Rechecks != 1 || res.Revoked != 0 {
		t.Fatalf("Run: %+v %v", res, err)
	}
	if s := e.state(t, skippedByPagination); s.access != "active" || s.liveSessions != 1 {
		t.Fatalf("user missing from the list but assigned: %+v", s)
	}
}

func TestReconcileFailsWithoutChangesOnPaginationError(t *testing.T) {
	t.Parallel()
	e := newEnv(t, []string{"101", "102", "103"})
	e.fake.failPage = 2
	gone := e.addUser(t, e.tenant, "900", "active", nil)
	back := e.addUser(t, e.tenant, "101", "revoked", nil)

	_, err := reconcile.Run(context.Background(), e.deps, 7)
	if err == nil || !strings.Contains(err.Error(), "HTTP 500") {
		t.Fatalf("Run error = %v, want HTTP 500", err)
	}
	if code, skip := reconcile.Classify(err); code != reconcile.CodeEcopaError || skip != "" {
		t.Fatalf("Classify = %q, %q; want ecopa_error", code, skip)
	}
	if s := e.state(t, gone); s.access != "active" || s.liveSessions != 1 {
		t.Fatalf("changed after a failed run: %+v", s)
	}
	if s := e.state(t, back); s.access != "revoked" {
		t.Fatalf("changed after a failed run: %+v", s)
	}
	if n := e.countIn(t, e.tenant, `SELECT count(*) FROM audit_events`); n != 0 {
		t.Fatalf("audit events after a failed run: %d", n)
	}
	if strings.Contains(e.logs.String(), token) || strings.Contains(err.Error(), token) {
		t.Fatal("error or logs contain the API token")
	}
}

func TestReconcileUnavailableWithoutToken(t *testing.T) {
	t.Parallel()
	e := newEnv(t, nil)
	if err := e.deps.Config.SetSecret(context.Background(), nil, config.KeyAPIToken, nil); err != nil {
		t.Fatal(err)
	}
	_, err := reconcile.Run(context.Background(), e.deps, 1)
	if !errors.Is(err, reconcile.ErrUnavailable) {
		t.Fatalf("Run error = %v, want ErrUnavailable", err)
	}
	if code, skip := reconcile.Classify(err); code != reconcile.CodePrerequisitesNotMet || skip != config.BlockerAPITokenMissing {
		t.Fatalf("Classify = %q, %q; want prerequisites_not_met, api_token_missing", code, skip)
	}
	if err.Error() != reconcile.ErrUnavailable.Error() {
		t.Fatalf("error text = %q", err)
	}
	if err := e.deps.Config.Set(context.Background(), nil, config.KeyIntegrationStatus, config.StatusOff); err != nil {
		t.Fatal(err)
	}
	_, err = reconcile.Run(context.Background(), e.deps, 2)
	if code, skip := reconcile.Classify(err); code != reconcile.CodePrerequisitesNotMet || skip != config.BlockerIntegrationOff {
		t.Fatalf("Classify = %q, %q; want prerequisites_not_met, integration_off", code, skip)
	}
	if e.fake.listCalls != 0 {
		t.Fatal("Ecopa called without prerequisites")
	}
}

func TestReconcileClassify(t *testing.T) {
	t.Parallel()
	if c, s := reconcile.Classify(nil); c != "" || s != "" {
		t.Fatalf("nil = %q %q", c, s)
	}
	if c, s := reconcile.Classify(errors.New("prerequisites not met")); c != reconcile.CodeInternal || s != "" {
		t.Fatalf("plain error = %q %q; want internal", c, s)
	}
	if c, _ := reconcile.Classify(fmt.Errorf("wrapped: %w", reconcile.ErrUnavailable)); c != reconcile.CodePrerequisitesNotMet {
		t.Fatalf("wrapped ErrUnavailable = %q", c)
	}
}

func TestReconcileClassifyUpstream(t *testing.T) {
	t.Parallel()
	e := newEnv(t, []string{"101"})
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusUnauthorized) }))
	t.Cleanup(srv.Close)
	for _, tc := range []struct {
		url, want string
	}{
		{srv.URL, reconcile.CodeEcopaAuthFailed},
		{"http://127.0.0.1:1", reconcile.CodeEcopaUnreachable},
	} {
		if err := e.deps.Config.Set(context.Background(), nil, config.KeyEcopaURL, tc.url); err != nil {
			t.Fatal(err)
		}
		_, err := reconcile.Run(context.Background(), e.deps, 3)
		if c, s := reconcile.Classify(err); c != tc.want || s != "" {
			t.Fatalf("%s: Classify(%v) = %q %q; want %s", tc.url, err, c, s, tc.want)
		}
	}
}
