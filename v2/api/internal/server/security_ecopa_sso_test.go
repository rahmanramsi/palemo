package server_test

import (
	"bufio"
	"context"
	"net/http"
	"os"
	"regexp"
	"strings"
	"testing"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/server"
)

// platformOps lists every operation under /platform in openapi.yaml, so a
// platform route added later is covered automatically.
func platformOps(t *testing.T) [][2]string {
	t.Helper()
	f, err := os.Open("../../openapi.yaml")
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	rePath := regexp.MustCompile(`^  (/\S*):$`)
	reMethod := regexp.MustCompile(`^    (get|put|post|patch|delete):$`)
	reParam := regexp.MustCompile(`\{[^}]+\}`)
	var out [][2]string
	path := ""
	sc := bufio.NewScanner(f)
	sc.Buffer(make([]byte, 0, 64<<10), 1<<20)
	for sc.Scan() {
		line := sc.Text()
		if m := rePath.FindStringSubmatch(line); m != nil {
			path = m[1]
			continue
		}
		if line != "" && line[0] != ' ' {
			path = ""
		}
		if m := reMethod.FindStringSubmatch(line); m != nil && strings.HasPrefix(path, "/platform") {
			out = append(out, [2]string{strings.ToUpper(m[1]), server.APIBasePath + reParam.ReplaceAllString(path, uuid.NewV7().String())})
		}
	}
	if len(out) < 5 {
		t.Fatalf("found %d platform operations in openapi.yaml, want ≥ 5", len(out))
	}
	return out
}

// ECOPA §17 #22: every /api/v1/platform/* operation (from the contract) is
// 403 platform_admin_required for every tenant role without platform_admin,
// before validation; platform_admin never widens tenant data access.
func TestEcopaPlatformRoutesForbiddenAndNoCrossTenant(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	ctx := context.Background()
	d := f.deps()
	d.Ecopa = &handlers.EcopaDeps{}
	h := f.handler(t, handlers.New(d), server.Options{})

	cookies := map[string]string{"admin": f.cookie}
	for _, role := range []string{"manager", "supervisor", "staff"} {
		cookies[role] = f.login(t, f.addUser(t, f.tenant, role+"@acme.test", role))
	}
	for _, op := range platformOps(t) {
		for role, cookie := range cookies {
			r := req(op[0], op[1], cookie, `{"api_token":"tok-0123456789abcdef"}`)
			r.Header.Set("Idempotency-Key", "idem-"+uuid.NewV7().String())
			w := do(h, r)
			if w.Code != http.StatusForbidden || !strings.Contains(w.Body.String(), `"`+authz.CodePlatformAdminRequired+`"`) {
				t.Errorf("%s %s as %s = %d %s", op[0], op[1], role, w.Code, w.Body)
			}
		}
	}

	// platform_admin (tenant admin of Acme) vs. another tenant's data.
	f.db.Seed(t, f.tenant, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `UPDATE users SET platform_admin = true WHERE id = $1`, f.admin)
		return err
	})
	other := f.db.SeedTenant(t, "Other")
	otherUser := f.addUser(t, other, "secret.person@other.test", "admin")
	otherDiv := uuid.NewV7()
	f.db.Seed(t, other, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `INSERT INTO divisions (id, tenant_id, name) VALUES ($1, $2, 'Hidden Division')`, otherDiv, other)
		return err
	})
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/users/"+otherUser.String(), f.cookie, "")), http.StatusNotFound, httpx.CodeNotFound)
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/divisions/"+otherDiv.String(), f.cookie, "")), http.StatusNotFound, httpx.CodeNotFound)
	for _, path := range []string{"/api/v1/users?limit=100", "/api/v1/divisions?limit=100", "/api/v1/users?q=secret"} {
		w := do(h, req(http.MethodGet, path, f.cookie, ""))
		if w.Code != http.StatusOK {
			t.Fatalf("GET %s = %d %s", path, w.Code, w.Body)
		}
		if b := w.Body.String(); strings.Contains(b, "secret.person") || strings.Contains(b, "Hidden Division") ||
			strings.Contains(b, otherUser.String()) {
			t.Fatalf("GET %s leaked another tenant's data: %s", path, b)
		}
	}
	// Changing another tenant's user is equally impossible.
	problemOf(t, do(h, withIfMatch(http.MethodPatch, "/api/v1/users/"+otherUser.String(), f.cookie, `{"role":"staff"}`, "1")),
		http.StatusNotFound, httpx.CodeNotFound)
	var role string
	if err := f.db.Owner.QueryRow(ctx, `SELECT role FROM users WHERE id = $1`, otherUser).Scan(&role); err != nil || role != "admin" {
		t.Fatalf("other tenant's user role = %q (%v)", role, err)
	}
}
