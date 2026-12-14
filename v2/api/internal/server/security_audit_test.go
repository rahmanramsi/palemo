package server_test

import (
	"context"
	"encoding/json/v2"
	"net/http"
	"strings"
	"testing"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/audit"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/platform/reqctx"
	"github.com/palemo/palemo/v2/api/internal/server"
)

// Wave-4 audit view security tests (PLAN §7, lean): GET /audit is admin
// only (403 for manager, supervisor and staff), never exposes IP / user
// agent / token / email keys even when stored in before/after, and never
// shows another tenant's events.

// recordAudit writes one event through the audit package as actor in tenant.
func (f *fixture) recordAudit(t *testing.T, tenant, actor uuid.UUID, ev audit.Event) {
	t.Helper()
	ctx := reqctx.WithActorID(reqctx.WithTenantID(reqctx.WithRequestID(context.Background(), "req-audit-test"), tenant), actor)
	f.db.Seed(t, tenant, func(tx pgx.Tx) error { return audit.Record(ctx, tx, ev) })
}

func TestAuditViewAdminOnlyNoSecretsNoCrossTenant(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	ctx := context.Background()

	// Non-admin roles → 403 (with and without filters).
	for _, role := range []string{"manager", "supervisor", "staff"} {
		u := f.addUser(t, f.tenant, role+"@acme.test", role)
		c := f.login(t, u)
		for _, p := range []string{"/api/v1/audit", "/api/v1/audit?entity_type=task", "/api/v1/audit?actor_id=" + u.String()} {
			problemOf(t, do(h, req(http.MethodGet, p, c, "")), http.StatusForbidden, httpx.CodeForbidden)
		}
	}

	// Own tenant: one event through the audit package with secret-like keys
	// (top level and nested), one raw row carrying an email key.
	entity := uuid.NewV7()
	f.recordAudit(t, f.tenant, f.admin, audit.Event{Action: "task.update", EntityType: "task", EntityID: entity,
		Before: audit.Fields{"title": "Old", "password": "LEAK-pw", "ip": "LEAK-ip", "user_agent": "LEAK-ua", "access_token": "LEAK-t1",
			"meta": map[string]any{"Session_ID": "LEAK-s", "ip_address": "LEAK-ip2", "keep": 1}},
		After: audit.Fields{"title": "New", "Refresh-Token": "LEAK-t2", "client_secret": "LEAK-x", "cookie": "LEAK-c"}})
	f.db.Seed(t, f.tenant, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `INSERT INTO audit_events (tenant_id, actor_type, actor_id, action, entity_type, entity_id, before, after)
		VALUES ($1, 'user', $2, 'user.update', 'user', $2, '{"email":"LEAK-e1","role":"staff"}', '{"Email":"LEAK-e2","role":"manager"}')`,
			f.tenant, f.admin)
		return err
	})
	// Other tenant: events that must never appear.
	other := f.db.SeedTenant(t, "Other")
	otherAdmin := f.addUser(t, other, "admin@other.test", "admin")
	f.recordAudit(t, other, otherAdmin, audit.Event{Action: "task.update", EntityType: "task", EntityID: entity,
		After: audit.Fields{"title": "Other tenant secret"}})

	type page struct {
		Items []map[string]any `json:"items"`
	}
	for _, p := range []string{
		"/api/v1/audit",
		"/api/v1/audit?entity_type=task",
		"/api/v1/audit?entity_type=task&entity_id=" + entity.String(),
		"/api/v1/audit?actor_id=" + otherAdmin.String(),
		"/api/v1/audit?entity_type=user&actor_id=" + f.admin.String(),
	} {
		w := do(h, req(http.MethodGet, p, f.cookie, ""))
		if w.Code != http.StatusOK {
			t.Fatalf("GET %s = %d %s", p, w.Code, w.Body)
		}
		body := w.Body.String()
		if strings.Contains(body, "Other tenant secret") || strings.Contains(body, otherAdmin.String()) && !strings.Contains(p, otherAdmin.String()) {
			t.Fatalf("GET %s leaked another tenant's event: %s", p, body)
		}
		if strings.Contains(body, "LEAK") {
			t.Fatalf("GET %s exposes a sensitive value: %s", p, body)
		}
		var pg page
		if err := json.Unmarshal(w.Body.Bytes(), &pg); err != nil {
			t.Fatal(err)
		}
		for _, it := range pg.Items {
			for _, side := range []string{"before", "after"} {
				if k := sensitiveKey(it[side]); k != "" {
					t.Fatalf("GET %s exposes key %q in %s: %s", p, k, side, body)
				}
			}
			if it["action"] == "task.update" && it["entity_type"] == "task" {
				b, _ := it["before"].(map[string]any)
				meta, _ := b["meta"].(map[string]any)
				if b["title"] != "Old" || meta["keep"] != float64(1) {
					t.Fatalf("business fields stripped: %v", it["before"])
				}
			}
		}
		switch p {
		case "/api/v1/audit?actor_id=" + otherAdmin.String():
			if len(pg.Items) != 0 {
				t.Fatalf("GET %s = %d items, want 0", p, len(pg.Items))
			}
		case "/api/v1/audit?entity_type=task&entity_id=" + entity.String(), "/api/v1/audit?entity_type=user&actor_id=" + f.admin.String():
			if len(pg.Items) != 1 {
				t.Fatalf("GET %s = %d items, want 1: %s", p, len(pg.Items), body)
			}
		}
	}
}

// getAuditEvent: admin only (403 for others), another tenant's event → 404,
// the actor is {id, name} without email, before/after stripped like the list.
func TestGetAuditEventAdminOnlyTenantScoped(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	ctx := context.Background()

	own, foreign := uuid.NewV7(), uuid.NewV7()
	other := f.db.SeedTenant(t, "Other")
	otherAdmin := f.addUser(t, other, "admin@other.test", "admin")
	f.db.Seed(t, f.tenant, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `INSERT INTO audit_events (id, tenant_id, actor_type, actor_id, action, entity_type, entity_id, before, after)
		VALUES ($1, $2, 'user', $3, 'user.update', 'user', $3, '{"email":"LEAK-e1","role":"staff"}', '{"role":"manager"}')`, own, f.tenant, f.admin)
		return err
	})
	f.db.Seed(t, other, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `INSERT INTO audit_events (id, tenant_id, actor_type, actor_id, action, entity_type, entity_id)
		VALUES ($1, $2, 'user', $3, 'task.update', 'task', $3)`, foreign, other, otherAdmin)
		return err
	})
	staff := f.login(t, f.addUser(t, f.tenant, "staff@acme.test", "staff"))
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/audit/"+own.String(), staff, "")), http.StatusForbidden, httpx.CodeForbidden)
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/audit/"+foreign.String(), f.cookie, "")), http.StatusNotFound, httpx.CodeNotFound)

	w := do(h, req(http.MethodGet, "/api/v1/audit/"+own.String(), f.cookie, ""))
	if w.Code != http.StatusOK {
		t.Fatalf("GET own event = %d %s", w.Code, w.Body)
	}
	var ev struct {
		Actor map[string]any `json:"actor"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &ev); err != nil {
		t.Fatal(err)
	}
	if strings.Contains(w.Body.String(), "LEAK") || strings.Contains(w.Body.String(), "@") {
		t.Fatalf("event exposes email data: %s", w.Body)
	}
	if ev.Actor["id"] != f.admin.String() || ev.Actor["name"] == nil || len(ev.Actor) != 2 {
		t.Fatalf("actor = %v, want {id, name} of the admin", ev.Actor)
	}
}

// sensitiveKey returns the first ip/user agent/token/email/secret-like key
// found at any depth of v ("" when none).
func sensitiveKey(v any) string {
	switch t := v.(type) {
	case map[string]any:
		for k, x := range t {
			n := strings.ToLower(strings.NewReplacer("_", "", "-", "").Replace(k))
			for _, bad := range []string{"password", "token", "secret", "email", "session", "cookie", "useragent", "ipaddress"} {
				if strings.Contains(n, bad) {
					return k
				}
			}
			if n == "ip" {
				return k
			}
			if s := sensitiveKey(x); s != "" {
				return s
			}
		}
	case []any:
		for _, x := range t {
			if s := sensitiveKey(x); s != "" {
				return s
			}
		}
	}
	return ""
}
