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
			VALUES ($1, $2, $3, $4, 'Revenue', 0, 100, 'checkins', 100, $5, $6)`, id, tenant, division, objective, pic, by)
		return err
	})
	return id
}

func (f *fixture) seedFirstPeriodActuals(t *testing.T, tenant, objective uuid.UUID, valueByKpiName map[string]float64) {
	t.Helper()
	for name, value := range valueByKpiName {
		f.exec(t, tenant, `INSERT INTO kpi_checkins (tenant_id, kpi_id, period_start, value, created_by, updated_by)
			SELECT k.tenant_id, k.id, make_date(o.year, 1, 1), $4::float8, k.created_by, k.created_by
			FROM kpis k JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id
			WHERE k.tenant_id = $1 AND k.objective_id = $2 AND k.name = $3`, tenant, objective, name, value)
	}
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
		idemReq(http.MethodPost, o+"/kpis", f.cookie, `{"name":"K","unit":"","baseline":0,"target":1,"direction":"higher_is_better","actual_source":"checkins"}`),
		req(http.MethodGet, k, f.cookie, ""),
		withIfMatch(http.MethodPatch, k, f.cookie, `{"target":5}`, "1"),
		req(http.MethodDelete, k, f.cookie, ""),
	} {
		t.Run(r.Method+" "+r.URL.Path, func(t *testing.T) {
			problemOf(t, do(h, r), http.StatusNotFound, httpx.CodeNotFound)
		})
	}
	w := do(h, idemReq(http.MethodPost, "/api/v1/objectives", f.cookie, `{"division_id":"`+div.String()+`","year":`+strconv.Itoa(year)+`,"name":"X"}`))
	problemOf(t, w, http.StatusUnprocessableEntity, httpx.CodeValidation)

	problemOf(t, do(h, req(http.MethodGet, "/api/v1/objectives?division_id="+div.String(), f.cookie, "")), http.StatusNotFound, httpx.CodeNotFound)
	if ids := listIDs(t, do(h, req(http.MethodGet, "/api/v1/objectives?division_id="+ownDiv.String(), f.cookie, ""))); slices.Contains(ids, obj.String()) {
		t.Errorf("own division list contains another tenant's objective")
	}
	if n := f.countRows(t, other, `SELECT count(*) FROM objectives o JOIN kpis k ON k.objective_id = o.id
		WHERE o.version = 1 AND o.deleted_at IS NULL AND k.version = 1 AND k.deleted_at IS NULL AND k.target = 100`); n != 1 {
		t.Errorf("other tenant's objective/KPI changed")
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM objectives WHERE division_id <> $1`, ownDiv); n != 0 {
		t.Errorf("objective created in another tenant's division")
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events`); n != 0 {
		t.Errorf("%d audit rows written for rejected cross-tenant requests", n)
	}
}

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
	kpiA := f.seedKPI(t, f.tenant, divA, objA, f.admin, &staff)
	kpiB := f.seedKPI(t, f.tenant, divB, objB, f.admin, nil)
	kpiBStaffPIC := f.seedKPI(t, f.tenant, divB, objB, f.admin, &staff)
	staffC, supAC, supBC, supBXC := f.login(t, staff), f.login(t, supA), f.login(t, supB), f.login(t, supBMemberA)

	if got, want := listIDs(t, do(h, req(http.MethodGet, "/api/v1/objectives?division_id="+divA.String(), staffC, ""))), sortedStrings(objA); !slices.Equal(got, want) {
		t.Errorf("staff list = %v, want %v", got, want)
	}
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/objectives?division_id="+divB.String(), staffC, "")), http.StatusNotFound, httpx.CodeNotFound)
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/objectives", staffC, "")), http.StatusBadRequest, httpx.CodeInvalidParameter)
	for div, want := range map[uuid.UUID][]string{divA: sortedStrings(objA), divB: sortedStrings(objB)} {
		if got := listIDs(t, do(h, req(http.MethodGet, "/api/v1/objectives?division_id="+div.String(), f.cookie, ""))); !slices.Equal(got, want) {
			t.Errorf("admin list %s = %v, want %v", div, got, want)
		}
	}
	for _, path := range []string{"/api/v1/objectives/" + objB.String(), "/api/v1/objectives/" + objB.String() + "/kpis", "/api/v1/kpis/" + kpiB.String(), "/api/v1/kpis/" + kpiBStaffPIC.String()} {
		problemOf(t, do(h, req(http.MethodGet, path, staffC, "")), http.StatusNotFound, httpx.CodeNotFound)
	}
	problemOf(t, do(h, withIfMatch(http.MethodPatch, "/api/v1/kpis/"+kpiBStaffPIC.String(), staffC, `{"target":1}`, "1")), http.StatusNotFound, httpx.CodeNotFound)
	if w := do(h, req(http.MethodGet, "/api/v1/objectives/"+objA.String(), staffC, "")); w.Code != http.StatusOK {
		t.Fatalf("staff reads own division objective = %d %s", w.Code, w.Body)
	}

	oA, kA := "/api/v1/objectives/"+objA.String(), "/api/v1/kpis/"+kpiA.String()
	newKpi := `{"name":"K","unit":"%","baseline":0,"target":10,"direction":"higher_is_better","actual_source":"checkins"}`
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
		{"staff PIC updateKpi target", withIfMatch(http.MethodPatch, kA, staffC, `{"target":3}`, "1"), 403, authz.CodeForbidden},
		{"staff deleteKpi", req(http.MethodDelete, kA, staffC, ""), 403, authz.CodeForbidden},
		{"other-division supervisor updateObjective", withIfMatch(http.MethodPatch, oA, supBC, `{"name":"X"}`, "1"), 404, httpx.CodeNotFound},
		{"other-division supervisor updateKpi", withIfMatch(http.MethodPatch, kA, supBC, `{"target":1}`, "1"), 404, httpx.CodeNotFound},
		{"other-division supervisor createKpi", idemReq(http.MethodPost, oA+"/kpis", supBC, newKpi), 404, httpx.CodeNotFound},
		{"other-division supervisor createObjective", idemReq(http.MethodPost, "/api/v1/objectives", supBC, createObjA), 404, httpx.CodeNotFound},
		{"other-division supervisor, member of A, updateObjective", withIfMatch(http.MethodPatch, oA, supBXC, `{"name":"X"}`, "1"), 403, authz.CodeForbidden},
		{"other-division supervisor, member of A, updateKpi", withIfMatch(http.MethodPatch, kA, supBXC, `{"target":1}`, "1"), 403, authz.CodeForbidden},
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

	if w := do(h, idemReq(http.MethodPost, kA+"/checkins", staffC, `{"period_start":"`+strconv.Itoa(year)+`-01-01","value":40}`)); w.Code != http.StatusCreated {
		t.Fatalf("PIC actual = %d %s", w.Code, w.Body)
	}
	w := do(h, req(http.MethodGet, kA, staffC, ""))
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
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE action IN ('kpi.checkin_upsert', 'objective.update') AND request_id IS NOT NULL`); n != 2 {
		t.Errorf("audit rows for allowed updates = %d, want 2", n)
	}
}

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
		withIfMatch(http.MethodPatch, "/api/v1/kpis/"+kpi.String(), mgrC, `{"target":99}`, "1"),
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

func TestKpiWeightsMustTotal100(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})

	div := f.seedDivision(t, f.tenant, "A")
	obj := f.seedObjective(t, f.tenant, div, f.admin, time.Now().Year(), "Grow")
	o := "/api/v1/objectives/" + obj.String()
	var ids []string
	for range 3 {
		w := do(h, idemReq(http.MethodPost, o+"/kpis", f.cookie, `{"name":"K","unit":"","baseline":0,"target":10,"direction":"higher_is_better","actual_source":"checkins"}`))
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
