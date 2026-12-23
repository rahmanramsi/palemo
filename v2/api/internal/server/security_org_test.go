package server_test

import (
	"context"
	"encoding/json/v2"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"slices"
	"testing"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/idempotency"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/platform/pagination"
	"github.com/palemo/palemo/v2/api/internal/server"
)

func (f *fixture) seedDivision(t *testing.T, tenant uuid.UUID, name string) uuid.UUID {
	t.Helper()
	id := uuid.NewV7()
	f.db.Seed(t, tenant, func(tx pgx.Tx) error {
		_, err := tx.Exec(context.Background(), `INSERT INTO divisions (id, tenant_id, name, task_prefix) VALUES ($1, $2, $3, upper(substr(md5($1::uuid::text), 1, 10)))`, id, tenant, name)
		return err
	})
	return id
}

func (f *fixture) seedTeam(t *testing.T, tenant, division uuid.UUID, name string, members ...uuid.UUID) uuid.UUID {
	t.Helper()
	id := uuid.NewV7()
	f.db.Seed(t, tenant, func(tx pgx.Tx) error {
		ctx := context.Background()
		if _, err := tx.Exec(ctx, `INSERT INTO teams (id, tenant_id, division_id, name) VALUES ($1, $2, $3, $4)`, id, tenant, division, name); err != nil {
			return err
		}
		for _, m := range members {
			if _, err := tx.Exec(ctx, `INSERT INTO division_members (tenant_id, division_id, user_id, role) VALUES ($1, $2, $3, 'staff')
ON CONFLICT (tenant_id, division_id, user_id) DO NOTHING`, tenant, division, m); err != nil {
				return err
			}
			if _, err := tx.Exec(ctx, `INSERT INTO team_members (tenant_id, division_id, team_id, user_id) VALUES ($1, $2, $3, $4)`, tenant, division, id, m); err != nil {
				return err
			}
		}
		return nil
	})
	return id
}

func (f *fixture) seedSupervisor(t *testing.T, tenant, division, user, by uuid.UUID) {
	t.Helper()
	f.db.Seed(t, tenant, func(tx pgx.Tx) error {
		_, err := tx.Exec(context.Background(), `INSERT INTO division_members (tenant_id, division_id, user_id, role, created_by) VALUES ($1, $2, $3, 'supervisor', $4)
ON CONFLICT (tenant_id, division_id, user_id) DO UPDATE SET role = 'supervisor'`, tenant, division, user, by)
		return err
	})
}

func (f *fixture) countRows(t *testing.T, tenant uuid.UUID, sql string, args ...any) (n int) {
	t.Helper()
	f.db.Seed(t, tenant, func(tx pgx.Tx) error {
		return tx.QueryRow(context.Background(), sql, args...).Scan(&n)
	})
	return n
}

func withIfMatch(method, path, cookie, body, version string) *http.Request {
	r := req(method, path, cookie, body)
	r.Header.Set("If-Match", `"`+version+`"`)
	return r
}

func listIDs(t *testing.T, w *httptest.ResponseRecorder) []string {
	t.Helper()
	if w.Code != http.StatusOK {
		t.Fatalf("list = %d %s", w.Code, w.Body)
	}
	var page struct {
		Items []struct {
			ID string `json:"id"`
		} `json:"items"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &page); err != nil {
		t.Fatalf("list body: %v (%s)", err, w.Body)
	}
	ids := make([]string, 0, len(page.Items))
	for _, it := range page.Items {
		ids = append(ids, it.ID)
	}
	slices.Sort(ids)
	return ids
}

func sortedStrings(ids ...uuid.UUID) []string {
	out := make([]string, 0, len(ids))
	for _, id := range ids {
		out = append(out, id.String())
	}
	slices.Sort(out)
	return out
}

func TestCrossTenantOrgResourcesAre404(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})

	other := f.db.SeedTenant(t, "Other")
	otherAdmin := f.addUser(t, other, "admin@other.test", "admin")
	otherSup := f.addUser(t, other, "sup@other.test", "supervisor")
	div := f.seedDivision(t, other, "Secret Division")
	team := f.seedTeam(t, other, div, "Secret Team", otherAdmin)
	ownSup := f.addUser(t, f.tenant, "sup@example.test", "supervisor")

	d, tm, u := "/api/v1/divisions/"+div.String(), "/api/v1/teams/"+team.String(), "/api/v1/users/"+otherAdmin.String()
	for _, r := range []*http.Request{
		req(http.MethodGet, d, f.cookie, ""),
		withIfMatch(http.MethodPatch, d, f.cookie, `{"name":"pwned"}`, "1"),
		withIdemKey(req(http.MethodPut, d+"/members/"+ownSup.String(), f.cookie, `{"role":"supervisor"}`)),
		withIdemKey(req(http.MethodPut, d+"/members/"+otherSup.String(), f.cookie, `{"role":"staff"}`)),
		req(http.MethodGet, d+"/members", f.cookie, ""),
		req(http.MethodDelete, d+"/members/"+otherAdmin.String(), f.cookie, ""),
		req(http.MethodGet, tm, f.cookie, ""),
		withIfMatch(http.MethodPatch, tm, f.cookie, `{"name":"pwned"}`, "1"),
		withIfMatch(http.MethodPut, tm+"/members", f.cookie, `{"user_ids":[]}`, "1"),
		req(http.MethodGet, u, f.cookie, ""),
		withIfMatch(http.MethodPatch, u, f.cookie, `{"tenant_role":null}`, "1"),
		withIfMatch(http.MethodPatch, u, f.cookie, `{"status":"disabled"}`, "1"),
		req(http.MethodDelete, u+"/sessions", f.cookie, ""),
	} {
		t.Run(r.Method+" "+r.URL.Path, func(t *testing.T) {
			problemOf(t, do(h, r), http.StatusNotFound, httpx.CodeNotFound)
		})
	}

	for _, path := range []string{"/api/v1/divisions", "/api/v1/teams", "/api/v1/users", "/api/v1/people"} {
		for _, id := range listIDs(t, do(h, req(http.MethodGet, path, f.cookie, ""))) {
			if id == div.String() || id == team.String() || id == otherAdmin.String() || id == otherSup.String() {
				t.Errorf("%s lists another tenant's id %s", path, id)
			}
		}
	}

	if n := f.countRows(t, other, `SELECT count(*) FROM divisions WHERE name = 'Secret Division' AND version = 1`); n != 1 {
		t.Errorf("other tenant's division changed")
	}
	if n := f.countRows(t, other, `SELECT count(*) FROM teams t JOIN team_members m ON m.team_id = t.id WHERE t.name = 'Secret Team' AND t.version = 1`); n != 1 {
		t.Errorf("other tenant's team or members changed")
	}
	if n := f.countRows(t, other, `SELECT count(*) FROM division_members WHERE division_id = $1`, div); n != 1 {
		t.Errorf("other tenant's division members changed: %d rows", n)
	}
	if n := f.countRows(t, other, `SELECT count(*) FROM users WHERE id = $1 AND tenant_role = 'admin' AND deactivated_at IS NULL`, otherAdmin); n != 1 {
		t.Errorf("other tenant's user changed")
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events`); n != 0 {
		t.Errorf("%d audit rows written for rejected cross-tenant requests", n)
	}
}

func TestForbiddenRolesAre403(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})

	div := f.seedDivision(t, f.tenant, "Ops")
	staff := f.addUser(t, f.tenant, "staff@example.test", "staff")
	sup := f.addUser(t, f.tenant, "sup@example.test", "supervisor")
	mgr := f.addUser(t, f.tenant, "mgr@example.test", "manager")
	f.seedTeam(t, f.tenant, div, "Ops Team", staff)
	f.seedSupervisor(t, f.tenant, div, sup, f.admin)
	staffC, supC, mgrC := f.login(t, staff), f.login(t, sup), f.login(t, mgr)

	createDiv := func(c string) *http.Request {
		r := req(http.MethodPost, "/api/v1/divisions", c, `{"name":"New"}`)
		r.Header.Set("Idempotency-Key", "k-"+uuid.NewV7().String())
		return r
	}
	createUser := func(c string) *http.Request {
		r := req(http.MethodPost, "/api/v1/users", c, `{"email":"new@example.test","name":"New","tenant_role":"admin"}`)
		r.Header.Set("Idempotency-Key", "k-"+uuid.NewV7().String())
		return r
	}
	cases := []struct {
		name string
		r    *http.Request
	}{
		{"staff GET /users", req(http.MethodGet, "/api/v1/users", staffC, "")},
		{"staff createDivision", createDiv(staffC)},
		{"staff updateTenant", withIfMatch(http.MethodPatch, "/api/v1/tenant", staffC, `{"name":"X"}`, "1")},
		{"supervisor promotes staff to supervisor (own division)", withIdemKey(req(http.MethodPut, "/api/v1/divisions/"+div.String()+"/members/"+staff.String(), supC, `{"role":"supervisor"}`))},
		{"supervisor adds a supervisor (own division)", withIdemKey(req(http.MethodPut, "/api/v1/divisions/"+div.String()+"/members/"+mgr.String(), supC, `{"role":"supervisor"}`))},
		{"staff adds a member", withIdemKey(req(http.MethodPut, "/api/v1/divisions/"+div.String()+"/members/"+mgr.String(), staffC, `{"role":"staff"}`))},
		{"staff removes a member", req(http.MethodDelete, "/api/v1/divisions/"+div.String()+"/members/"+sup.String(), staffC, "")},
		{"manager adds a member", withIdemKey(req(http.MethodPut, "/api/v1/divisions/"+div.String()+"/members/"+staff.String(), mgrC, `{"role":"supervisor"}`))},
		{"supervisor rename own division", withIfMatch(http.MethodPatch, "/api/v1/divisions/"+div.String(), supC, `{"name":"Renamed"}`, "1")},
		{"manager updateUser", withIfMatch(http.MethodPatch, "/api/v1/users/"+staff.String(), mgrC, `{"tenant_role":"admin"}`, "1")},
		{"staff updateUser self (role escalation)", withIfMatch(http.MethodPatch, "/api/v1/users/"+staff.String(), staffC, `{"tenant_role":"admin"}`, "1")},
		{"manager createUser", createUser(mgrC)},
		{"manager GET /users", req(http.MethodGet, "/api/v1/users", mgrC, "")},
		{"manager updateTenant", withIfMatch(http.MethodPatch, "/api/v1/tenant", mgrC, `{"timezone":"Asia/Jakarta"}`, "1")},
		{"manager createDivision", createDiv(mgrC)},
		{"manager revokeUserSessions", req(http.MethodDelete, "/api/v1/users/"+staff.String()+"/sessions", mgrC, "")},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			problemOf(t, do(h, tc.r), http.StatusForbidden, authz.CodeForbidden)
		})
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events`); n != 0 {
		t.Errorf("%d audit rows after forbidden requests, want 0", n)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM users WHERE tenant_role = 'admin'`); n != 1 {
		t.Errorf("admins = %d, want 1 (escalation happened)", n)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM division_members WHERE division_id = $1 AND ((user_id = $2 AND role = 'staff') OR (user_id = $3 AND role = 'supervisor'))`, div, staff, sup); n != 2 {
		t.Errorf("division members changed by forbidden requests: %d of 2 rows intact", n)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM division_members WHERE user_id = $1`, mgr); n != 0 {
		t.Errorf("manager became a member through a forbidden request")
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM divisions`); n != 1 {
		t.Errorf("divisions = %d, want 1", n)
	}
}

func TestDivisionVisibility(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})

	divA := f.seedDivision(t, f.tenant, "A")
	divB := f.seedDivision(t, f.tenant, "B")
	staff := f.addUser(t, f.tenant, "staff@example.test", "staff")
	sup := f.addUser(t, f.tenant, "sup@example.test", "supervisor")
	mgr := f.addUser(t, f.tenant, "mgr@example.test", "manager")
	teamA := f.seedTeam(t, f.tenant, divA, "Team A", staff)
	teamB := f.seedTeam(t, f.tenant, divB, "Team B")
	f.seedSupervisor(t, f.tenant, divA, sup, f.admin)

	for _, who := range []struct {
		name   string
		cookie string
	}{{"staff", f.login(t, staff)}, {"supervisor", f.login(t, sup)}} {
		t.Run(who.name, func(t *testing.T) {
			if got, want := listIDs(t, do(h, req(http.MethodGet, "/api/v1/divisions", who.cookie, ""))), sortedStrings(divA); !slices.Equal(got, want) {
				t.Errorf("divisions = %v, want %v", got, want)
			}
			if got, want := listIDs(t, do(h, req(http.MethodGet, "/api/v1/teams", who.cookie, ""))), sortedStrings(teamA); !slices.Equal(got, want) {
				t.Errorf("teams = %v, want %v", got, want)
			}
			if got := listIDs(t, do(h, req(http.MethodGet, "/api/v1/teams?division_id="+divB.String(), who.cookie, ""))); len(got) != 0 {
				t.Errorf("teams?division_id=B = %v, want empty", got)
			}
			if w := do(h, req(http.MethodGet, "/api/v1/divisions/"+divA.String(), who.cookie, "")); w.Code != http.StatusOK {
				t.Errorf("own division = %d %s", w.Code, w.Body)
			}
			problemOf(t, do(h, req(http.MethodGet, "/api/v1/divisions/"+divB.String(), who.cookie, "")), http.StatusNotFound, httpx.CodeNotFound)
			problemOf(t, do(h, req(http.MethodGet, "/api/v1/teams/"+teamB.String(), who.cookie, "")), http.StatusNotFound, httpx.CodeNotFound)
			for _, c := range []struct {
				path, sort string
				id         uuid.UUID
			}{
				{"/api/v1/divisions", "divisions:name_asc", divB}, {"/api/v1/teams", "teams:name_asc", teamB},
			} {
				cur, err := pagination.Encode(pagination.Cursor{Dir: pagination.Next, ID: c.id}, pagination.FilterHash(c.sort, nil))
				if err != nil {
					t.Fatal(err)
				}
				problemOf(t, do(h, req(http.MethodGet, c.path+"?cursor="+cur, who.cookie, "")), http.StatusBadRequest, httpx.CodeInvalidCursor)
			}
			cur, _ := pagination.Encode(pagination.Cursor{Dir: pagination.Next, Values: []string{"A"}, ID: divA}, pagination.FilterHash("divisions:name_asc", nil))
			problemOf(t, do(h, req(http.MethodGet, "/api/v1/teams?cursor="+cur, who.cookie, "")), http.StatusBadRequest, httpx.CodeInvalidCursor)
			problemOf(t, do(h, withIfMatch(http.MethodPatch, "/api/v1/divisions/"+divB.String(), who.cookie, `{"vision":"x"}`, "1")),
				http.StatusNotFound, httpx.CodeNotFound)
		})
	}
	for _, who := range []struct {
		name   string
		cookie string
	}{{"manager", f.login(t, mgr)}, {"admin", f.cookie}} {
		t.Run(who.name, func(t *testing.T) {
			if got, want := listIDs(t, do(h, req(http.MethodGet, "/api/v1/divisions", who.cookie, ""))), sortedStrings(divA, divB); !slices.Equal(got, want) {
				t.Errorf("divisions = %v, want %v", got, want)
			}
			if got, want := listIDs(t, do(h, req(http.MethodGet, "/api/v1/teams", who.cookie, ""))), sortedStrings(teamA, teamB); !slices.Equal(got, want) {
				t.Errorf("teams = %v, want %v", got, want)
			}
			for _, p := range []string{"/api/v1/divisions/" + divB.String(), "/api/v1/teams/" + teamB.String()} {
				if w := do(h, req(http.MethodGet, p, who.cookie, "")); w.Code != http.StatusOK {
					t.Errorf("%s = %d %s", p, w.Code, w.Body)
				}
			}
		})
	}
}

func TestSessionExpiryAndRoleChangeTakeEffectImmediately(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	ctx := context.Background()

	abs := f.login(t, f.admin)
	if _, err := f.db.Owner.Exec(ctx, `UPDATE sessions SET created_at = now() - interval '13 hours',
		last_seen_at = now() - interval '1 minute', expires_at = now() - interval '1 second',
		idle_expires_at = now() - interval '1 second' WHERE revoked_at IS NULL`); err != nil {
		t.Fatal(err)
	}
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/me", abs, "")), http.StatusUnauthorized, httpx.CodeUnauthenticated)

	idle := f.login(t, f.admin)
	if _, err := f.db.Owner.Exec(ctx, `UPDATE sessions SET last_seen_at = now() - interval '61 minutes',
		idle_expires_at = now() - interval '1 minute' WHERE revoked_at IS NULL AND expires_at > now()`); err != nil {
		t.Fatal(err)
	}
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/me", idle, "")), http.StatusUnauthorized, httpx.CodeUnauthenticated)

	second := f.addUser(t, f.tenant, "admin2@example.test", "admin")
	c := f.login(t, second)
	if w := do(h, req(http.MethodGet, "/api/v1/users", c, "")); w.Code != http.StatusOK {
		t.Fatalf("admin GET /users = %d %s", w.Code, w.Body)
	}
	f.db.Seed(t, f.tenant, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `UPDATE users SET tenant_role = NULL WHERE id = $1`, second)
		return err
	})
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/users", c, "")), http.StatusForbidden, authz.CodeForbidden)

	staff := f.addUser(t, f.tenant, "staff@example.test", "staff")
	staffC := f.login(t, staff)
	adminC := f.login(t, f.admin)
	if w := do(h, withIfMatch(http.MethodPatch, "/api/v1/users/"+staff.String(), adminC, `{"status":"disabled"}`, "1")); w.Code != http.StatusOK {
		t.Fatalf("deactivate = %d %s", w.Code, w.Body)
	}
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/me", staffC, "")), http.StatusUnauthorized, httpx.CodeUnauthenticated)
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM sessions WHERE user_id = $1 AND revoked_at IS NULL`, staff); n != 0 {
		t.Errorf("%d live sessions after deactivation", n)
	}
}

func discard() *slog.Logger { return slog.New(slog.DiscardHandler) }

func shortLockPool(t *testing.T, f *fixture) *pgxpool.Pool {
	t.Helper()
	pc, err := pgxpool.ParseConfig(f.db.AppURL())
	if err != nil {
		t.Fatal(err)
	}
	pc.ConnConfig.RuntimeParams["lock_timeout"] = "300"
	pool, err := pgxpool.NewWithConfig(context.Background(), pc)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	return pool
}

func TestIdempotencyRealCreateDivision(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	pool := shortLockPool(t, f)
	d := f.deps()
	d.Pool = pool
	d.Idempotency = &idempotency.Service{Pool: pool}
	h, err := server.NewHandler(server.Options{Logger: discard(), MaxBodyBytes: maxBody, DB: pool,
		API: handlers.New(d), Sessions: f.sess, Idempotency: d.Idempotency})
	if err != nil {
		t.Fatal(err)
	}
	create := func(key, body string) *httptest.ResponseRecorder {
		r := req(http.MethodPost, "/api/v1/divisions", f.cookie, body)
		r.Header.Set("Idempotency-Key", key)
		return do(h, r)
	}

	first := create("real-0001", `{"name":"Ops"}`)
	if first.Code != http.StatusCreated {
		t.Fatalf("create = %d %s", first.Code, first.Body)
	}
	again := create("real-0001", `{"name":"Ops"}`)
	if again.Code != http.StatusCreated || again.Body.String() != first.Body.String() ||
		again.Header().Get("Location") != first.Header().Get("Location") || again.Header().Get("ETag") != first.Header().Get("ETag") {
		t.Fatalf("replay = %d %s, want stored %s", again.Code, again.Body, first.Body)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM divisions`); n != 1 {
		t.Fatalf("divisions = %d, want 1", n)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE action = 'division.create'`); n != 1 {
		t.Fatalf("division.create audit rows = %d, want 1", n)
	}

	problemOf(t, create("real-0001", `{"name":"Other"}`), http.StatusUnprocessableEntity, idempotency.CodeKeyReused)

	tx, err := f.db.App.Begin(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = tx.Rollback(context.Background()) }()
	if _, err := tx.Exec(context.Background(), `SELECT set_config('app.tenant_id', $1, true)`, f.tenant.String()); err != nil {
		t.Fatal(err)
	}
	var locked int
	if err := tx.QueryRow(context.Background(), `SELECT count(*) FROM (SELECT 1 FROM idempotency_keys WHERE key = 'real-0001' FOR UPDATE) s`).Scan(&locked); err != nil || locked != 1 {
		t.Fatalf("lock key row: n=%d err=%v", locked, err)
	}
	problemOf(t, create("real-0001", `{"name":"Ops"}`), http.StatusConflict, idempotency.CodeInProgress)
	_ = tx.Rollback(context.Background())
	if w := create("real-0001", `{"name":"Ops"}`); w.Code != http.StatusCreated || w.Body.String() != first.Body.String() {
		t.Fatalf("replay after lock released = %d %s", w.Code, w.Body)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM divisions`); n != 1 {
		t.Fatalf("divisions = %d, want 1", n)
	}
}

func TestAuditAtomicWithMutation(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	ctx := context.Background()

	w := do(h, withIfMatch(http.MethodPatch, "/api/v1/tenant", f.cookie, `{"name":"Acme Renamed"}`, "1"))
	if w.Code != http.StatusOK {
		t.Fatalf("updateTenant = %d %s", w.Code, w.Body)
	}
	var (
		n       int
		tenant  uuid.UUID
		actor   uuid.UUID
		rid     string
		before  string
		after   string
		version int
	)
	f.db.Seed(t, f.tenant, func(tx pgx.Tx) error {
		if err := tx.QueryRow(ctx, `SELECT count(*) FROM audit_events WHERE action = 'tenant.update'`).Scan(&n); err != nil {
			return err
		}
		return tx.QueryRow(ctx, `SELECT tenant_id, actor_id, request_id, before::text, after::text FROM audit_events WHERE action = 'tenant.update'`).
			Scan(&tenant, &actor, &rid, &before, &after)
	})
	if n != 1 || tenant != f.tenant || actor != f.admin || rid == "" || rid != w.Header().Get("X-Request-Id") {
		t.Fatalf("audit rows=%d tenant=%s actor=%s request_id=%q (X-Request-Id %q)", n, tenant, actor, rid, w.Header().Get("X-Request-Id"))
	}
	if before == "" || after == "" {
		t.Fatalf("audit before/after empty: %q / %q", before, after)
	}

	if _, err := f.db.Owner.Exec(ctx, `
		CREATE FUNCTION test_fail_audit() RETURNS trigger LANGUAGE plpgsql AS $$
		BEGIN RAISE EXCEPTION 'injected audit failure'; END $$;
		CREATE TRIGGER test_fail_audit BEFORE INSERT ON audit_events FOR EACH ROW EXECUTE FUNCTION test_fail_audit();`); err != nil {
		t.Fatal(err)
	}
	if w := do(h, withIfMatch(http.MethodPatch, "/api/v1/tenant", f.cookie, `{"name":"Must Not Persist"}`, "2")); w.Code != http.StatusInternalServerError {
		t.Fatalf("updateTenant with failing audit = %d %s, want 500", w.Code, w.Body)
	}
	r := req(http.MethodPost, "/api/v1/divisions", f.cookie, `{"name":"Must Not Persist"}`)
	r.Header.Set("Idempotency-Key", "audit-fail-1")
	if w := do(h, r); w.Code != http.StatusInternalServerError {
		t.Fatalf("createDivision with failing audit = %d %s, want 500", w.Code, w.Body)
	}
	var name string
	f.db.Seed(t, f.tenant, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `SELECT name, version, (SELECT count(*) FROM audit_events) + (SELECT count(*) FROM divisions) + (SELECT count(*) FROM idempotency_keys)
			FROM tenants`).Scan(&name, &version, &n)
	})
	if name != "Acme Renamed" || version != 2 || n != 1 {
		t.Fatalf("after failed audits: tenant %q v%d, audit+divisions+idempotency rows = %d; want \"Acme Renamed\" v2, 1", name, version, n)
	}
}
