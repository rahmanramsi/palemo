package server_test

import (
	"context"
	"encoding/json/v2"
	"net/http"
	"net/http/httptest"
	"net/url"
	"slices"
	"strconv"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/progress"
	"github.com/palemo/palemo/v2/api/internal/server"
)

// Core security tests of the full lists behind the dashboard summaries
// (GET /kpis, GET /tasks?overdue=true) and of the not_measured risk:
// cross-tenant rows never listed, read visibility per role (staff and
// supervisor only their divisions, manager/admin all), filters, paging.

type kpiListPage struct {
	Items []struct {
		Kpi struct {
			ID         string `json:"id"`
			Risk       string `json:"risk"`
			RiskStatus string `json:"risk_status"`
		} `json:"kpi"`
		Objective struct {
			ID         string `json:"id"`
			Name       string `json:"name"`
			Year       int    `json:"year"`
			DivisionID string `json:"division_id"`
		} `json:"objective"`
	} `json:"items"`
	NextCursor *string `json:"next_cursor"`
	PrevCursor *string `json:"prev_cursor"`
}

func kpiPage(t *testing.T, w *httptest.ResponseRecorder) kpiListPage {
	t.Helper()
	if w.Code != http.StatusOK {
		t.Fatalf("GET /kpis = %d %s", w.Code, w.Body)
	}
	var p kpiListPage
	if err := json.Unmarshal(w.Body.Bytes(), &p); err != nil {
		t.Fatalf("body: %v (%s)", err, w.Body)
	}
	return p
}

func kpiIDs(t *testing.T, w *httptest.ResponseRecorder) []string {
	t.Helper()
	p := kpiPage(t, w)
	ids := make([]string, 0, len(p.Items))
	for _, it := range p.Items {
		ids = append(ids, it.Kpi.ID)
	}
	slices.Sort(ids)
	return ids
}

// orderedIDs returns the item ids of a list page in response order.
func orderedIDs(t *testing.T, w *httptest.ResponseRecorder) ([]string, *string) {
	t.Helper()
	if w.Code != http.StatusOK {
		t.Fatalf("list = %d %s", w.Code, w.Body)
	}
	var page struct {
		Items []struct {
			ID string `json:"id"`
		} `json:"items"`
		NextCursor *string `json:"next_cursor"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &page); err != nil {
		t.Fatalf("list body: %v (%s)", err, w.Body)
	}
	ids := make([]string, 0, len(page.Items))
	for _, it := range page.Items {
		ids = append(ids, it.ID)
	}
	return ids, page.NextCursor
}

func TestListKpisVisibilityRiskAndNotMeasured(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})

	divA := f.seedDivision(t, f.tenant, "A")
	divB := f.seedDivision(t, f.tenant, "B")
	staff := f.addUser(t, f.tenant, "staff@example.test", "staff")
	supA := f.addUser(t, f.tenant, "supa@example.test", "supervisor")
	manager := f.addUser(t, f.tenant, "manager@example.test", "manager")
	f.seedTeam(t, f.tenant, divA, "Team A", staff)
	f.seedSupervisor(t, f.tenant, divA, supA, f.admin)
	year := progress.DateOf(time.Now(), progress.Location).Year()
	objA := f.seedObjective(t, f.tenant, divA, f.admin, year, "Grow A")
	objB := f.seedObjective(t, f.tenant, divB, f.admin, year, "Grow B")
	kpiA1 := f.seedKPI(t, f.tenant, divA, objA, f.admin, nil) // no actual → not_measured
	kpiA2 := f.seedKPI(t, f.tenant, divA, objA, f.admin, nil) // actual = target → on_track
	kpiB := f.seedKPI(t, f.tenant, divB, objB, f.admin, nil)  // no actual → not_measured
	f.db.Seed(t, f.tenant, func(tx pgx.Tx) error {
		_, err := tx.Exec(context.Background(), `UPDATE kpis SET actual = 100, position = 1 WHERE tenant_id = $1 AND id = $2`, f.tenant, kpiA2)
		return err
	})

	other := f.db.SeedTenant(t, "Other")
	otherAdmin := f.addUser(t, other, "admin@other.test", "admin")
	otherDiv := f.seedDivision(t, other, "Secret")
	otherObj := f.seedObjective(t, other, otherDiv, otherAdmin, year, "Secret")
	otherKpi := f.seedKPI(t, other, otherDiv, otherObj, otherAdmin, nil)

	staffC, supAC, managerC := f.login(t, staff), f.login(t, supA), f.login(t, manager)
	get := func(path, cookie string) *httptest.ResponseRecorder {
		return do(h, req(http.MethodGet, path, cookie, ""))
	}
	all, onlyA := sortedStrings(kpiA1, kpiA2, kpiB), sortedStrings(kpiA1, kpiA2)
	cases := []struct {
		name, path, cookie string
		want               []string
	}{
		{"admin all", "/api/v1/kpis", f.cookie, all},
		{"manager all", "/api/v1/kpis", managerC, all},
		{"supervisor own division", "/api/v1/kpis", supAC, onlyA},
		{"staff own division", "/api/v1/kpis", staffC, onlyA},
		{"staff other division objective", "/api/v1/kpis?objective_id=" + objB.String(), staffC, []string{}},
		{"admin other tenant objective", "/api/v1/kpis?objective_id=" + otherObj.String(), f.cookie, []string{}},
		{"admin division filter", "/api/v1/kpis?division_id=" + divB.String(), f.cookie, sortedStrings(kpiB)},
		{"admin objective filter", "/api/v1/kpis?objective_id=" + objA.String(), f.cookie, onlyA},
		{"admin year filter", "/api/v1/kpis?year=" + strconv.Itoa(year-1), f.cookie, []string{}},
		{"not_measured", "/api/v1/kpis?risk=not_measured", f.cookie, sortedStrings(kpiA1, kpiB)},
		{"on_track", "/api/v1/kpis?risk=on_track", f.cookie, sortedStrings(kpiA2)},
		{"at_risk excludes unmeasured", "/api/v1/kpis?risk=at_risk", f.cookie, []string{}},
		{"staff not_measured", "/api/v1/kpis?risk=not_measured", staffC, sortedStrings(kpiA1)},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got := kpiIDs(t, get(tc.path, tc.cookie))
			if slices.Contains(got, otherKpi.String()) {
				t.Fatalf("lists another tenant's KPI")
			}
			if !slices.Equal(got, tc.want) {
				t.Errorf("got %v, want %v", got, tc.want)
			}
		})
	}
	problemOf(t, get("/api/v1/kpis?risk=bogus", f.cookie), http.StatusBadRequest, httpx.CodeInvalidParameter)
	// An unreadable or other-tenant ?division_id= is 404 (like getDivision).
	problemOf(t, get("/api/v1/kpis?division_id="+divB.String(), staffC), http.StatusNotFound, httpx.CodeNotFound)
	problemOf(t, get("/api/v1/kpis?division_id="+otherDiv.String(), f.cookie), http.StatusNotFound, httpx.CodeNotFound)

	// Objective summary and order (year desc, objective name, id, position, id).
	p := kpiPage(t, get("/api/v1/kpis", f.cookie))
	if len(p.Items) != 3 || p.Items[0].Kpi.ID != kpiA1.String() || p.Items[1].Kpi.ID != kpiA2.String() || p.Items[2].Kpi.ID != kpiB.String() {
		t.Fatalf("order = %+v", p.Items)
	}
	if o := p.Items[2].Objective; o.ID != objB.String() || o.Name != "Grow B" || o.Year != year || o.DivisionID != divB.String() {
		t.Errorf("objective summary = %+v", o)
	}
	// Paging forward with limit=1 visits every row once; prev goes back.
	var walked []string
	path := "/api/v1/kpis?limit=1"
	for range 4 {
		pg := kpiPage(t, get(path, f.cookie))
		for _, it := range pg.Items {
			walked = append(walked, it.Kpi.ID)
		}
		if pg.NextCursor == nil {
			break
		}
		path = "/api/v1/kpis?limit=1&cursor=" + url.QueryEscape(*pg.NextCursor)
	}
	if want := []string{kpiA1.String(), kpiA2.String(), kpiB.String()}; !slices.Equal(walked, want) {
		t.Errorf("walk = %v, want %v", walked, want)
	}
	// A cursor of another filter set is rejected.
	first := kpiPage(t, get("/api/v1/kpis?limit=1", f.cookie))
	problemOf(t, get("/api/v1/kpis?limit=1&risk=on_track&cursor="+url.QueryEscape(*first.NextCursor), f.cookie),
		http.StatusBadRequest, httpx.CodeInvalidCursor)

	// not_measured is its own risk and count: never at_risk (F-r8-002).
	// risk_status carries not_measured; the legacy risk enum reports on_track.
	var obj struct {
		Risk       string `json:"risk"`
		RiskStatus string `json:"risk_status"`
		Kpis       []struct {
			Risk       string `json:"risk"`
			RiskStatus string `json:"risk_status"`
		} `json:"kpis"`
	}
	if w := get("/api/v1/objectives/"+objB.String(), f.cookie); w.Code != http.StatusOK || json.Unmarshal(w.Body.Bytes(), &obj) != nil ||
		obj.RiskStatus != "not_measured" || obj.Risk != "on_track" || len(obj.Kpis) != 1 ||
		obj.Kpis[0].RiskStatus != "not_measured" || obj.Kpis[0].Risk != "on_track" {
		t.Errorf("objective B = %d %s", w.Code, w.Body)
	}
	for _, it := range p.Items {
		want := "on_track"
		if it.Kpi.ID != kpiA2.String() {
			want = "not_measured"
		}
		if it.Kpi.RiskStatus != want || it.Kpi.Risk != "on_track" {
			t.Errorf("KPI %s risk = %q, risk_status = %q", it.Kpi.ID, it.Kpi.Risk, it.Kpi.RiskStatus)
		}
	}
	if ids := listIDs(t, get("/api/v1/objectives?risk=not_measured", f.cookie)); !slices.Equal(ids, sortedStrings(objB)) {
		t.Errorf("objectives ?risk=not_measured = %v, want [objB]", ids)
	}
	type counts struct {
		OnTrack     int `json:"on_track"`
		AtRisk      int `json:"at_risk"`
		Late        int `json:"late"`
		NotMeasured int `json:"not_measured"`
		Total       int `json:"total"`
	}
	var dash struct {
		Objectives    counts `json:"objectives"`
		KPIs          counts `json:"kpis"`
		TopObjectives []any  `json:"top_objectives"`
		TopKPIs       []any  `json:"top_kpis"`
	}
	w := get("/api/v1/dashboard/divisions/"+divB.String(), f.cookie)
	if w.Code != http.StatusOK || json.Unmarshal(w.Body.Bytes(), &dash) != nil {
		t.Fatalf("dashboard B = %d %s", w.Code, w.Body)
	}
	want := counts{NotMeasured: 1, Total: 1}
	if dash.Objectives != want || dash.KPIs != want || len(dash.TopObjectives) != 0 || len(dash.TopKPIs) != 0 {
		t.Errorf("dashboard B = %s", w.Body)
	}
	var ov struct {
		Totals struct {
			Objectives counts `json:"objectives"`
			KPIs       counts `json:"kpis"`
		} `json:"totals"`
	}
	w = get("/api/v1/dashboard/overview", f.cookie)
	if w.Code != http.StatusOK || json.Unmarshal(w.Body.Bytes(), &ov) != nil {
		t.Fatalf("overview = %d %s", w.Code, w.Body)
	}
	for _, c := range []counts{ov.Totals.Objectives, ov.Totals.KPIs} {
		if c.Total != c.OnTrack+c.AtRisk+c.Late+c.NotMeasured {
			t.Errorf("total is not the sum of the counts: %+v", c)
		}
	}
	if ov.Totals.KPIs.Total != 3 || ov.Totals.KPIs.NotMeasured != 2 || ov.Totals.Objectives.Total != 2 {
		t.Errorf("overview totals = %+v", ov.Totals)
	}
	var ms struct {
		Items []struct {
			ObjectiveRisk counts `json:"objective_risk"`
		} `json:"items"`
	}
	w = get("/api/v1/divisions/"+divB.String()+"/mission-summary", f.cookie)
	if w.Code != http.StatusOK || json.Unmarshal(w.Body.Bytes(), &ms) != nil || len(ms.Items) != 1 || ms.Items[0].ObjectiveRisk != want {
		t.Errorf("mission summary B = %d %s", w.Code, w.Body)
	}
}

func TestListTasksOverdue(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})

	divA := f.seedDivision(t, f.tenant, "A")
	divB := f.seedDivision(t, f.tenant, "B")
	staff := f.addUser(t, f.tenant, "staff@example.test", "staff")
	f.seedTeam(t, f.tenant, divA, "Team A", staff)
	today := progress.DateOf(time.Now(), progress.Location)
	day := func(n int) time.Time { return today.AddDate(0, 0, n) }

	type task struct {
		div    uuid.UUID
		status string
		due    *time.Time
	}
	d := func(n int) *time.Time { v := day(n); return &v }
	seed := func(tenant, by uuid.UUID, ts ...task) []uuid.UUID {
		ids := make([]uuid.UUID, len(ts))
		f.db.Seed(t, tenant, func(tx pgx.Tx) error {
			for i, x := range ts {
				ids[i] = uuid.NewV7()
				var done *time.Time
				if x.status == "done" {
					n := time.Now()
					done = &n
				}
				if _, err := tx.Exec(context.Background(), `INSERT INTO tasks (id, tenant_id, division_id, title, status, due_date, completed_at, created_by)
					VALUES ($1, $2, $3, 'T', $4, $5, $6, $7)`, ids[i], tenant, x.div, x.status, x.due, done, by); err != nil {
					return err
				}
			}
			return nil
		})
		return ids
	}
	ids := seed(f.tenant, f.admin,
		task{divA, "todo", d(-5)},         // 0 overdue
		task{divA, "in_progress", d(-10)}, // 1 overdue (oldest)
		task{divA, "done", d(-1)},         // 2 done: not overdue
		task{divA, "todo", d(0)},          // 3 due today: not overdue
		task{divA, "todo", nil},           // 4 no due date
		task{divB, "todo", d(-3)},         // 5 overdue, division B
	)
	other := f.db.SeedTenant(t, "Other")
	otherAdmin := f.addUser(t, other, "admin@other.test", "admin")
	otherDiv := f.seedDivision(t, other, "Secret")
	otherIDs := seed(other, otherAdmin, task{otherDiv, "todo", d(-20)})
	s := func(is ...int) []string {
		out := make([]string, 0, len(is))
		for _, i := range is {
			out = append(out, ids[i].String())
		}
		return out
	}
	staffC := f.login(t, staff)
	cases := []struct {
		name, path, cookie string
		want               []string
	}{
		{"admin all divisions, oldest first", "/api/v1/tasks?overdue=true", f.cookie, s(1, 0, 5)},
		{"admin division A", "/api/v1/tasks?overdue=true&division_id=" + divA.String(), f.cookie, s(1, 0)},
		{"staff own division only", "/api/v1/tasks?overdue=true", staffC, s(1, 0)},
		{"status todo", "/api/v1/tasks?overdue=true&status=todo", f.cookie, s(0, 5)},
		{"status done is never overdue", "/api/v1/tasks?overdue=true&status=done", f.cookie, []string{}},
		{"overdue=false is no filter", "/api/v1/tasks?overdue=false&division_id=" + divA.String(), f.cookie, s(1, 0, 2, 3, 4)},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got, _ := orderedIDs(t, do(h, req(http.MethodGet, tc.path, tc.cookie, "")))
			if slices.Contains(got, otherIDs[0].String()) {
				t.Fatalf("lists another tenant's task")
			}
			if !slices.Equal(got, tc.want) {
				t.Errorf("got %v, want %v", got, tc.want)
			}
		})
	}
	// An unreadable or other-tenant ?division_id= is 404 (like getDivision).
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/tasks?overdue=true&division_id="+divB.String(), staffC, "")), http.StatusNotFound, httpx.CodeNotFound)
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/tasks?overdue=true&division_id="+otherDiv.String(), f.cookie, "")), http.StatusNotFound, httpx.CodeNotFound)
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/tasks?overdue=true&kpi_id="+uuid.NewV7().String(), f.cookie, "")),
		http.StatusBadRequest, httpx.CodeInvalidParameter)

	// Paging (limit=1) keeps the overdue filter and order.
	var walked []string
	path := "/api/v1/tasks?overdue=true&limit=1"
	for range 4 {
		got, next := orderedIDs(t, do(h, req(http.MethodGet, path, f.cookie, "")))
		walked = append(walked, got...)
		if next == nil {
			break
		}
		path = "/api/v1/tasks?overdue=true&limit=1&cursor=" + url.QueryEscape(*next)
	}
	if want := s(1, 0, 5); !slices.Equal(walked, want) {
		t.Errorf("walk = %v, want %v", walked, want)
	}
}
