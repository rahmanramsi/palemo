package server_test

import (
	"net/http"
	"net/http/httptest"
	"net/netip"
	"testing"
	"time"
	"uuid"

	"github.com/palemo/palemo/api/internal/platform/clientip"
	"github.com/palemo/palemo/api/internal/realtime"
	"github.com/palemo/palemo/api/internal/server"
)

func TestARepeatedRequestIsRefusedAfterAccessWasTakenAway(t *testing.T) {
	t.Parallel()
	m := newMatrixWorld(t)
	f, a := m.f, m.actors["staff"]
	newTask := `{"division_id":"` + m.divA.String() + `","title":"Mine"}`
	send := func(key, cookie, path, body string) *httptest.ResponseRecorder {
		r := dsIdem(http.MethodPost, path, cookie, body)
		r.Header.Set("Idempotency-Key", key)
		return do(m.h, r)
	}
	staffKey, managerKey, adminKey := dsKey(), dsKey(), dsKey()
	mustStatus(t, send(staffKey, a.cookie, "/api/v1/tasks", newTask), http.StatusCreated)
	mustStatus(t, send(staffKey, a.cookie, "/api/v1/tasks", newTask), http.StatusCreated)
	mustStatus(t, send(managerKey, m.mgrC, "/api/v1/tasks", newTask), http.StatusCreated)
	mustStatus(t, send(adminKey, m.adminC, "/api/v1/users", `{"email":"later@example.test","name":"Later"}`), http.StatusCreated)

	f.exec(t, f.tenant, `INSERT INTO division_members (tenant_id, division_id, user_id, role) VALUES ($1, $2, $3, 'staff')`, f.tenant, m.divB, a.user)
	mustStatus(t, send(staffKey, a.cookie, "/api/v1/tasks", newTask), http.StatusCreated)

	f.exec(t, f.tenant, `DELETE FROM division_members WHERE division_id = $1 AND user_id = $2`, m.divA, a.user)
	f.exec(t, f.tenant, `UPDATE users SET tenant_role = NULL WHERE id = $1 OR id = $2`, m.mgr, f.admin)
	for who, rw := range map[string]*httptest.ResponseRecorder{
		"removed member": send(staffKey, a.cookie, "/api/v1/tasks", newTask),
		"former manager": send(managerKey, m.mgrC, "/api/v1/tasks", newTask),
		"former admin":   send(adminKey, m.adminC, "/api/v1/users", `{"email":"later@example.test","name":"Later"}`),
	} {
		problemOf(t, rw, http.StatusForbidden, "forbidden")
		if t.Failed() {
			t.Fatalf("%s still reads the stored answer", who)
		}
	}
}

func TestStreamStopsDivisionSignalsAtOnceAfterRemoval(t *testing.T) {
	t.Parallel()
	e := newStreamEnv(t)
	e.stream.Heartbeat = time.Hour
	others := uuid.NewV7()
	e.f.exec(t, e.f.tenant, `INSERT INTO tasks (id, tenant_id, division_id, title, created_by, number) VALUES ($1, $2, $3, 'T', $4, 9001)`,
		others, e.f.tenant, e.divA, e.staffC)
	removed, _ := e.open(t, e.aCookie, "")
	colleague, _ := e.open(t, e.cCookie, "")
	waitFor(t, func() bool { return e.hub.Count() == 2 })
	rename := func() { e.f.exec(t, e.f.tenant, `UPDATE tasks SET title = title || '.' WHERE id = $1`, others) }
	rename()
	removed.expect(t, realtime.EventTaskChanged)
	colleague.expect(t, realtime.EventTaskChanged)

	e.f.exec(t, e.f.tenant, `DELETE FROM division_members WHERE division_id = $1 AND user_id = $2`, e.divA, e.staffA)
	removed.expect(t, realtime.EventResync)
	rename()
	colleague.expect(t, realtime.EventTaskChanged)
	removed.expectNone(t, realtime.EventTaskChanged, 300*time.Millisecond)
}

func TestTransportSecurityOnAPIAnswers(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	proxies := []netip.Prefix{netip.MustParsePrefix("192.0.2.0/24")}
	h := f.handler(t, &stubAPI{}, server.Options{ClientIP: clientip.New(proxies)})
	for _, c := range []struct{ peer, proto, want string }{
		{"192.0.2.10:1234", "https", "max-age=31536000"},
		{"192.0.2.10:1234", "http", ""},
		{"198.51.100.7:1234", "https", ""},
	} {
		for _, path := range []string{"/api/v1/me", "/api/v1/unknown", "/livez", "/auth/ecopa/redirect"} {
			r := req(http.MethodGet, path, "", "")
			r.RemoteAddr = c.peer
			r.Header.Set("X-Forwarded-Proto", c.proto)
			rw := do(h, r)
			if got := rw.Header().Get("Strict-Transport-Security"); got != c.want {
				t.Errorf("%s from %s over %s: Strict-Transport-Security = %q, want %q", path, c.peer, c.proto, got, c.want)
			}
			if rw.Header().Get("Permissions-Policy") == "" {
				t.Errorf("%s: no Permissions-Policy", path)
			}
		}
	}
}
