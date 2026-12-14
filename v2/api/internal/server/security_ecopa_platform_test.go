package server_test

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"encoding/json/v2"
	"net/http"
	"strings"
	"testing"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/authz"
	ecopaconfig "github.com/palemo/palemo/v2/api/internal/ecopa/config"
	"github.com/palemo/palemo/v2/api/internal/ecopa/platformadmin"
	"github.com/palemo/palemo/v2/api/internal/ecopa/reconcile"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/platform/jobs"
	"github.com/palemo/palemo/v2/api/internal/platform/secretbox"
	"github.com/palemo/palemo/v2/api/internal/server"
)

// ECOPA §17 #20–#22 (platform part): a tenant admin without platform_admin
// gets 403 platform_admin_required on every /api/v1/platform/* route;
// platform_admin never reads another tenant's data; the API token is
// write-only (encrypted at rest, absent from responses and the platform
// audit log); manual reconcile is 409 until ready, then 202 with a job that
// shows up in the runs list.
func TestEcopaPlatformAdminOnlyAndWriteOnlyToken(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	ctx := context.Background()
	key := make([]byte, 32)
	_, _ = rand.Read(key)
	kr, err := secretbox.ParseKeyring("k1:" + base64.StdEncoding.EncodeToString(key))
	if err != nil {
		t.Fatal(err)
	}
	store := ecopaconfig.NewStore(f.db.App, kr)
	reg := jobs.NewRegistry()
	reconcile.Register(reg, reconcile.Deps{})
	jc, err := jobs.Start(ctx, f.db.App, reg, jobs.Options{Run: false})
	if err != nil {
		t.Fatal(err)
	}
	d := f.deps()
	d.Ecopa = &handlers.EcopaDeps{Config: store, Jobs: jc}
	h := f.handler(t, handlers.New(d), server.Options{})

	type call struct{ method, path, body string }
	calls := []call{
		{http.MethodGet, "/api/v1/platform/ecopa", ""},
		{http.MethodPut, "/api/v1/platform/ecopa/api-token", `{"api_token":"tok-0123456789abcdef"}`},
		{http.MethodDelete, "/api/v1/platform/ecopa/api-token", ""},
		{http.MethodPost, "/api/v1/platform/ecopa/reconcile", ""},
		{http.MethodGet, "/api/v1/platform/ecopa/reconcile/runs", ""},
	}
	send := func(c call, cookie, idem string) *http.Request {
		r := req(c.method, c.path, cookie, c.body)
		if c.method == http.MethodPost {
			r.Header.Set("Idempotency-Key", idem)
		}
		return r
	}
	// Tenant admin (and every other role) without platform_admin → 403.
	staff := f.login(t, f.addUser(t, f.tenant, "staff@acme.test", "staff"))
	for _, cookie := range []string{f.cookie, staff} {
		for _, c := range calls {
			problemOf(t, do(h, send(c, cookie, "idem-denied-"+uuid.NewV7().String())), http.StatusForbidden, authz.CodePlatformAdminRequired)
		}
	}
	if n := countPlatformAudit(t, f, ""); n != 0 {
		t.Fatalf("denied calls wrote %d platform audit events", n)
	}

	// Platform admin (flag read from users on every request, same session).
	f.db.Seed(t, f.tenant, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `UPDATE users SET platform_admin = true WHERE id = $1`, f.admin)
		return err
	})
	// platform_admin grants nothing in another tenant: 404 (RLS + tenant filter).
	other := f.db.SeedTenant(t, "Other")
	div := uuid.NewV7()
	f.db.Seed(t, other, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `INSERT INTO divisions (id, tenant_id, name) VALUES ($1, $2, 'Secret')`, div, other)
		return err
	})
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/divisions/"+div.String(), f.cookie, "")), http.StatusNotFound, httpx.CodeNotFound)

	// Not ready → 409 reconcile_unavailable, nothing enqueued.
	problemOf(t, do(h, send(calls[3], f.cookie, "idem-key-0001")), http.StatusConflict, platformadmin.CodeReconcileUnavailable)

	// Token: validation, then write-only storage.
	for _, body := range []string{`{"api_token":"short"}`, `{"api_token":"has space 0123456789"}`, `{}`} {
		if w := do(h, req(http.MethodPut, calls[1].path, f.cookie, body)); w.Code != http.StatusUnprocessableEntity && w.Code != http.StatusBadRequest {
			t.Fatalf("PUT %s = %d %s", body, w.Code, w.Body)
		}
	}
	if w := do(h, req(calls[1].method, calls[1].path, f.cookie, calls[1].body)); w.Code != http.StatusNoContent {
		t.Fatalf("PUT api-token = %d %s", w.Code, w.Body)
	}
	var stored string
	if err := f.db.App.QueryRow(ctx, `SELECT value FROM ecopa_config_integration WHERE name = 'api_token'`).Scan(&stored); err != nil {
		t.Fatal(err)
	}
	if strings.Contains(stored, "tok-0123456789abcdef") || !secretbox.IsSealed(stored) {
		t.Fatal("api_token stored in plaintext")
	}
	for k, v := range map[string]string{ecopaconfig.KeyIntegrationStatus: "on", ecopaconfig.KeyRegistrationStatus: "active",
		ecopaconfig.KeyEcopaURL: "https://ecopa.example.test", ecopaconfig.KeyAppSlug: "palemo"} {
		if err := store.Set(ctx, nil, k, v); err != nil {
			t.Fatal(err)
		}
	}
	w := do(h, req(http.MethodGet, calls[0].path, f.cookie, ""))
	if w.Code != http.StatusOK || strings.Contains(w.Body.String(), "tok-0123456789abcdef") || strings.Contains(w.Body.String(), "v1:") {
		t.Fatalf("GET integration = %d %s", w.Code, w.Body)
	}
	var integ map[string]any
	if err := json.Unmarshal(w.Body.Bytes(), &integ); err != nil {
		t.Fatal(err)
	}
	if integ["has_api_token"] != true || integ["reconcile_available"] != true || integ["integration_status"] != "on" {
		t.Fatalf("integration = %v", integ)
	}

	// Manual reconcile → 202 {job_id}; replay with the same key → same job.
	w = do(h, send(calls[3], f.cookie, "idem-key-0002"))
	if w.Code != http.StatusAccepted {
		t.Fatalf("POST reconcile = %d %s", w.Code, w.Body)
	}
	var acc struct {
		JobID string `json:"job_id"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &acc); err != nil || acc.JobID == "" {
		t.Fatalf("accepted = %s (%v)", w.Body, err)
	}
	if w2 := do(h, send(calls[3], f.cookie, "idem-key-0002")); w2.Code != http.StatusAccepted || !strings.Contains(w2.Body.String(), `"`+acc.JobID+`"`) {
		t.Fatalf("replay = %d %s", w2.Code, w2.Body)
	}
	w = do(h, req(http.MethodGet, calls[4].path+"?limit=1", f.cookie, ""))
	var runs struct {
		Items []map[string]any `json:"items"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &runs); err != nil || w.Code != http.StatusOK || len(runs.Items) != 1 ||
		runs.Items[0]["id"] != acc.JobID || runs.Items[0]["trigger"] != "manual" || runs.Items[0]["checked"] != nil {
		t.Fatalf("runs = %d %s", w.Code, w.Body)
	}

	// Delete → has_api_token false; idempotent.
	for range 2 {
		if w := do(h, req(http.MethodDelete, calls[2].path, f.cookie, "")); w.Code != http.StatusNoContent {
			t.Fatalf("DELETE api-token = %d %s", w.Code, w.Body)
		}
	}
	if w := do(h, req(http.MethodGet, calls[0].path, f.cookie, "")); !strings.Contains(w.Body.String(), `"has_api_token":false`) {
		t.Fatalf("after delete: %s", w.Body)
	}
	// Platform audit: set, requested, deleted (once) — never the value.
	if n := countPlatformAudit(t, f, ""); n != 3 {
		t.Fatalf("platform audit events = %d, want 3", n)
	}
	if n := countPlatformAudit(t, f, "tok-0123456789abcdef"); n != 0 {
		t.Fatal("platform audit contains the API token")
	}
}

// countPlatformAudit counts platform audit rows (containing needle when set).
func countPlatformAudit(t *testing.T, f *fixture, needle string) int {
	t.Helper()
	var n int
	if err := f.db.App.QueryRow(context.Background(), `SELECT count(*) FROM platform_audit_events
		WHERE $1 = '' OR coalesce(before::text, '') || coalesce(after::text, '') LIKE '%' || $1 || '%'`, needle).Scan(&n); err != nil {
		t.Fatal(err)
	}
	return n
}
