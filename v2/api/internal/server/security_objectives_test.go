package server_test

import (
	"context"
	"encoding/json/v2"
	"net/http"
	"net/http/httptest"
	"slices"
	"strconv"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/objectives"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/server"
)

// Wave-3 core security tests for objectives and KPIs (PLAN §7, §2c G2/G3):
// cross-tenant 404, division read visibility (404 + list filter), staff and
// supervisor-of-another-division denied, KPI PIC actual-only, past-year
// objectives read-only except for admins, and the KPI weight total rule.

// seedMissionSQL gives the division (tenant $1, division $2) an active
// mission "Mission 1" unless it has one; firstMissionSQL selects the first
// active mission of division $3 in tenant $2 (objectives.mission_id is
// required, migration 000024).
const (
	seedMissionSQL = `INSERT INTO division_missions (tenant_id, division_id, position, text)
		SELECT $1, $2, 1, 'Mission 1'
		WHERE NOT EXISTS (SELECT 1 FROM division_missions WHERE tenant_id = $1 AND division_id = $2 AND archived_at IS NULL)`
	firstMissionSQL = `(SELECT m.id FROM division_missions m WHERE m.tenant_id = $2 AND m.division_id = $3 AND m.archived_at IS NULL ORDER BY m.position, m.id LIMIT 1)`
)

func (f *fixture) seedObjective(t *testing.T, tenant, division, by uuid.UUID, year int, name string) uuid.UUID {
	t.Helper()
	id := uuid.NewV7()
	f.db.Seed(t, tenant, func(tx pgx.Tx) error {
		if _, err := tx.Exec(context.Background(), seedMissionSQL, tenant, division); err != nil {
			return err
		}
		_, err := tx.Exec(context.Background(), `INSERT INTO objectives (id, tenant_id, division_id, year, name, created_by, mission_id) VALUES ($1, $2, $3, $4, $5, $6, `+firstMissionSQL+`)`,
			id, tenant, division, year, name, by)
		return err
	})
	return id
}

func (f *fixture) seedKPI(t *testing.T, tenant, division, objective, by uuid.UUID, pic *uuid.UUID) uuid.UUID {
	t.Helper()
	id := uuid.NewV7()
	f.db.Seed(t, tenant, func(tx pgx.Tx) error {
		_, err := tx.Exec(context.Background(), `INSERT INTO kpis (id, tenant_id, division_id, objective_id, name, baseline, target, actual_source, weight, pic_id, created_by)
			VALUES ($1, $2, $3, $4, 'Revenue', 0, 100, 'manual', 100, $5, $6)`, id, tenant, division, objective, pic, by)
		return err
	})
	return id
}

func idemReq(method, path, cookie, body string) *http.Request {
	r := req(method, path, cookie, body)
	r.Header.Set("Idempotency-Key", "k-"+uuid.NewV7().String())
	return r
}

func etagOf(t *testing.T, w *httptest.ResponseRecorder) string {
	t.Helper()
	if w.Code != http.StatusOK && w.Code != http.StatusCreated {
		t.Fatalf("status = %d %s", w.Code, w.Body)
	}
	e := w.Header().Get("ETag")
	if len(e) < 3 {
		t.Fatalf("no ETag: %v", w.Header())
	}
	return e[1 : len(e)-1]
}

// Another tenant's objective and KPI: every read and write → 404, lists never
// show them, nothing changes, nothing is audited.
func TestCrossTenantObjectivesAndKpisAre404(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})

	other := f.db.SeedTenant(t, "Other")
	otherAdmin := f.addUser(t, other, "admin@other.test", "admin")
	div := f.seedDivision(t, other, "Secret")
	year := time.Now().Year()
	obj := f.seedObjective(t, other, div, otherAdmin, year, "Secret objective")
	kpi := f.seedKPI(t, other, div, obj, otherAdmin, nil)
	ownDiv := f.seedDivision(t, f.tenant, "Own")

	o, k := "/api/v1/objectives/"+obj.String(), "/api/v1/kpis/"+kpi.String()
	for _, r := range []*http.Request{
		req(http.MethodGet, o, f.cookie, ""),
		withIfMatch(http.MethodPatch, o, f.cookie, `{"name":"pwned"}`, "1"),
		req(http.MethodDelete, o, f.cookie, ""),
		withIfMatch(http.MethodPut, o+"/people", f.cookie, `{"people":[]}`, "1"),
		withIfMatch(http.MethodPut, o+"/kpi-weights", f.cookie, `{"weights":[{"kpi_id":"`+kpi.String()+`","weight":100}]}`, "1"),
		req(http.MethodGet, o+"/kpis", f.cookie, ""),
		idemReq(http.MethodPost, o+"/kpis", f.cookie, `{"name":"K","unit":"","baseline":0,"target":1,"direction":"higher_is_better","actual_source":"manual"}`),
		req(http.MethodGet, k, f.cookie, ""),
		withIfMatch(http.MethodPatch, k, f.cookie, `{"actual":5}`, "1"),
		req(http.MethodDelete, k, f.cookie, ""),
	} {
		t.Run(r.Method+" "+r.URL.Path, func(t *testing.T) {
			problemOf(t, do(h, r), http.StatusNotFound, httpx.CodeNotFound)
		})
	}
	// Creating an objective in another tenant's division: the body reference
	// is not found (422), never created.
	w := do(h, idemReq(http.MethodPost, "/api/v1/objectives", f.cookie, `{"division_id":"`+div.String()+`","year":`+strconv.Itoa(year)+`,"name":"X"}`))
	problemOf(t, w, http.StatusUnprocessableEntity, httpx.CodeValidation)

	for _, path := range []string{"/api/v1/objectives", "/api/v1/objectives?division_id=" + div.String()} {
		if ids := listIDs(t, do(h, req(http.MethodGet, path, f.cookie, ""))); slices.Contains(ids, obj.String()) {
			t.Errorf("%s lists another tenant's objective", path)
		}
	}
	if n := f.countRows(t, other, `SELECT count(*) FROM objectives o JOIN kpis k ON k.objective_id = o.id
		WHERE o.version = 1 AND o.deleted_at IS NULL AND k.version = 1 AND k.deleted_at IS NULL AND k.actual IS NULL`); n != 1 {
		t.Errorf("other tenant's objective/KPI changed")
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM objectives WHERE division_id <> $1`, ownDiv); n != 0 {
		t.Errorf("objective created in another tenant's division")
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events`); n != 0 {
		t.Errorf("%d audit rows written for rejected cross-tenant requests", n)
	}
}

// PLAN §2c G2 + Q5/Q10: staff and supervisors read only their divisions
// (404, list filtered); staff may not edit (403); a supervisor of another
// division gets 404 (cannot read) or 403 (member but not supervisor); the
// KPI PIC may change only the actual value.
func TestObjectiveVisibilityAndEditRights(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})

	divA := f.seedDivision(t, f.tenant, "A")
	divB := f.seedDivision(t, f.tenant, "B")
	staff := f.addUser(t, f.tenant, "staff@example.test", "staff")
	supA := f.addUser(t, f.tenant, "supa@example.test", "supervisor")
	supB := f.addUser(t, f.tenant, "supb@example.test", "supervisor")
	supBMemberA := f.addUser(t, f.tenant, "supbx@example.test", "supervisor")
	f.seedTeam(t, f.tenant, divA, "Team A", staff, supBMemberA)
	f.seedSupervisor(t, f.tenant, divA, supA, f.admin)
	f.seedSupervisor(t, f.tenant, divB, supB, f.admin)
	f.seedSupervisor(t, f.tenant, divB, supBMemberA, f.admin)
	year := time.Now().Year()
	objA := f.seedObjective(t, f.tenant, divA, f.admin, year, "Grow A")
	objB := f.seedObjective(t, f.tenant, divB, f.admin, year, "Grow B")
	kpiA := f.seedKPI(t, f.tenant, divA, objA, f.admin, &staff) // staff is the PIC
	kpiB := f.seedKPI(t, f.tenant, divB, objB, f.admin, nil)
	staffC, supAC, supBC, supBXC := f.login(t, staff), f.login(t, supA), f.login(t, supB), f.login(t, supBMemberA)

	// Read visibility.
	if got, want := listIDs(t, do(h, req(http.MethodGet, "/api/v1/objectives", staffC, ""))), sortedStrings(objA); !slices.Equal(got, want) {
		t.Errorf("staff list = %v, want %v", got, want)
	}
	if got := listIDs(t, do(h, req(http.MethodGet, "/api/v1/objectives?division_id="+divB.String(), staffC, ""))); len(got) != 0 {
		t.Errorf("staff list ?division_id=B = %v, want empty", got)
	}
	if got, want := listIDs(t, do(h, req(http.MethodGet, "/api/v1/objectives", f.cookie, ""))), sortedStrings(objA, objB); !slices.Equal(got, want) {
		t.Errorf("admin list = %v, want %v", got, want)
	}
	for _, path := range []string{"/api/v1/objectives/" + objB.String(), "/api/v1/objectives/" + objB.String() + "/kpis", "/api/v1/kpis/" + kpiB.String()} {
		problemOf(t, do(h, req(http.MethodGet, path, staffC, "")), http.StatusNotFound, httpx.CodeNotFound)
	}
	if w := do(h, req(http.MethodGet, "/api/v1/objectives/"+objA.String(), staffC, "")); w.Code != http.StatusOK {
		t.Fatalf("staff reads own division objective = %d %s", w.Code, w.Body)
	}

	oA, kA := "/api/v1/objectives/"+objA.String(), "/api/v1/kpis/"+kpiA.String()
	newKpi := `{"name":"K","unit":"%","baseline":0,"target":10,"direction":"higher_is_better","actual_source":"manual"}`
	createObjA := `{"division_id":"` + divA.String() + `","year":` + strconv.Itoa(year) + `,"name":"New"}`
	cases := []struct {
		name   string
		r      *http.Request
		status int
		code   string
	}{
		{"staff createObjective", idemReq(http.MethodPost, "/api/v1/objectives", staffC, createObjA), 403, authz.CodeForbidden},
		{"staff updateObjective", withIfMatch(http.MethodPatch, oA, staffC, `{"name":"X"}`, "1"), 403, authz.CodeForbidden},
		{"staff deleteObjective", req(http.MethodDelete, oA, staffC, ""), 403, authz.CodeForbidden},
		{"staff setObjectivePeople", withIfMatch(http.MethodPut, oA+"/people", staffC, `{"people":[]}`, "1"), 403, authz.CodeForbidden},
		{"staff createKpi", idemReq(http.MethodPost, oA+"/kpis", staffC, newKpi), 403, authz.CodeForbidden},
		{"staff PIC updateKpi name", withIfMatch(http.MethodPatch, kA, staffC, `{"name":"X"}`, "1"), 403, authz.CodeForbidden},
		{"staff PIC updateKpi name+actual", withIfMatch(http.MethodPatch, kA, staffC, `{"name":"X","actual":3}`, "1"), 403, authz.CodeForbidden},
		{"staff deleteKpi", req(http.MethodDelete, kA, staffC, ""), 403, authz.CodeForbidden},
		{"other-division supervisor updateObjective", withIfMatch(http.MethodPatch, oA, supBC, `{"name":"X"}`, "1"), 404, httpx.CodeNotFound},
		{"other-division supervisor updateKpi", withIfMatch(http.MethodPatch, kA, supBC, `{"actual":1}`, "1"), 404, httpx.CodeNotFound},
		{"other-division supervisor createKpi", idemReq(http.MethodPost, oA+"/kpis", supBC, newKpi), 404, httpx.CodeNotFound},
		{"other-division supervisor createObjective", idemReq(http.MethodPost, "/api/v1/objectives", supBC, createObjA), 422, httpx.CodeValidation},
		{"other-division supervisor, member of A, updateObjective", withIfMatch(http.MethodPatch, oA, supBXC, `{"name":"X"}`, "1"), 403, authz.CodeForbidden},
		{"other-division supervisor, member of A, updateKpi", withIfMatch(http.MethodPatch, kA, supBXC, `{"actual":1}`, "1"), 403, authz.CodeForbidden},
		{"other-division supervisor, member of A, createObjective", idemReq(http.MethodPost, "/api/v1/objectives", supBXC, createObjA), 403, authz.CodeForbidden},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			problemOf(t, do(h, tc.r), tc.status, tc.code)
		})
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events`); n != 0 {
		t.Fatalf("%d audit rows after denied requests, want 0", n)
	}

	// The PIC updates the actual value only; the division's supervisor edits.
	w := do(h, withIfMatch(http.MethodPatch, kA, staffC, `{"actual":40}`, "1"))
	if w.Code != http.StatusOK {
		t.Fatalf("PIC actual = %d %s", w.Code, w.Body)
	}
	var k struct {
		Actual      float64 `json:"actual"`
		Achievement float64 `json:"achievement"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &k); err != nil || k.Actual != 40 || k.Achievement != 40 {
		t.Fatalf("PIC actual body = %s (%v)", w.Body, err)
	}
	if w := do(h, withIfMatch(http.MethodPatch, oA, supAC, `{"name":"Grow A more"}`, "1")); w.Code != http.StatusOK {
		t.Fatalf("supervisor of A updateObjective = %d %s", w.Code, w.Body)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE action IN ('kpi.update', 'objective.update') AND request_id IS NOT NULL`); n != 2 {
		t.Errorf("audit rows for allowed updates = %d, want 2", n)
	}
}

// PLAN §2c G3: objectives of a past year (and their KPIs) are read-only
// except for admins.
func TestPastYearObjectiveReadOnlyExceptAdmin(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})

	div := f.seedDivision(t, f.tenant, "A")
	mgr := f.addUser(t, f.tenant, "mgr@example.test", "manager")
	mgrC := f.login(t, mgr)
	past := time.Now().Year() - 1
	obj := f.seedObjective(t, f.tenant, div, f.admin, past, "Last year")
	kpi := f.seedKPI(t, f.tenant, div, obj, f.admin, nil)
	o := "/api/v1/objectives/" + obj.String()

	for _, r := range []*http.Request{
		withIfMatch(http.MethodPatch, o, mgrC, `{"name":"Rewrite history"}`, "1"),
		withIfMatch(http.MethodPatch, "/api/v1/kpis/"+kpi.String(), mgrC, `{"actual":99}`, "1"),
		idemReq(http.MethodPost, "/api/v1/objectives", mgrC, `{"division_id":"`+div.String()+`","year":`+strconv.Itoa(past)+`,"name":"Backdated"}`),
	} {
		problemOf(t, do(h, r), http.StatusForbidden, authz.CodeObjectiveYearClosed)
	}
	if w := do(h, req(http.MethodGet, o, mgrC, "")); w.Code != http.StatusOK {
		t.Fatalf("manager read past year = %d", w.Code)
	}
	if w := do(h, withIfMatch(http.MethodPatch, o, f.cookie, `{"name":"Corrected"}`, "1")); w.Code != http.StatusOK {
		t.Fatalf("admin update past year = %d %s", w.Code, w.Body)
	}
}

// PLAN Q8: KPI weights total exactly 100; PUT kpi-weights rejects any other
// total with 422 kpi_weights_not_100 and changes nothing.
func TestKpiWeightsMustTotal100(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})

	div := f.seedDivision(t, f.tenant, "A")
	obj := f.seedObjective(t, f.tenant, div, f.admin, time.Now().Year(), "Grow")
	o := "/api/v1/objectives/" + obj.String()
	var ids []string
	for range 3 {
		w := do(h, idemReq(http.MethodPost, o+"/kpis", f.cookie, `{"name":"K","unit":"","baseline":0,"target":10,"direction":"higher_is_better","actual_source":"manual"}`))
		if w.Code != http.StatusCreated {
			t.Fatalf("createKpi = %d %s", w.Code, w.Body)
		}
		var k struct {
			ID string `json:"id"`
		}
		if err := json.Unmarshal(w.Body.Bytes(), &k); err != nil {
			t.Fatal(err)
		}
		ids = append(ids, k.ID)
	}
	if got := f.countRows(t, f.tenant, `SELECT sum(weight) FROM kpis WHERE objective_id = $1 AND deleted_at IS NULL`, obj); got != 100 {
		t.Fatalf("equal split total = %d, want 100", got)
	}
	version := etagOf(t, do(h, req(http.MethodGet, o, f.cookie, "")))
	body := func(a, b, c int) string {
		return `{"weights":[{"kpi_id":"` + ids[0] + `","weight":` + strconv.Itoa(a) + `},{"kpi_id":"` + ids[1] + `","weight":` + strconv.Itoa(b) +
			`},{"kpi_id":"` + ids[2] + `","weight":` + strconv.Itoa(c) + `}]}`
	}
	problemOf(t, do(h, withIfMatch(http.MethodPut, o+"/kpi-weights", f.cookie, body(50, 30, 30), version)), http.StatusUnprocessableEntity, objectives.CodeKpiWeightsNot100)
	if got := f.countRows(t, f.tenant, `SELECT count(*) FROM kpis WHERE objective_id = $1 AND weight IN (33, 34)`, obj); got != 3 {
		t.Fatalf("weights changed by a rejected request")
	}
	if w := do(h, withIfMatch(http.MethodPut, o+"/kpi-weights", f.cookie, body(50, 30, 20), version)); w.Code != http.StatusOK {
		t.Fatalf("valid weights = %d %s", w.Code, w.Body)
	}
}
