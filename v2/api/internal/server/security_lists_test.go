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
	kpiA1 := f.seedKPI(t, f.tenant, divA, objA, f.admin, nil)
	kpiA2 := f.seedKPI(t, f.tenant, divA, objA, f.admin, nil)
	kpiB := f.seedKPI(t, f.tenant, divB, objB, f.admin, nil)
	f.db.Seed(t, f.tenant, func(tx pgx.Tx) error {
		_, err := tx.Exec(context.Background(), `UPDATE kpis SET position = 1, name = 'Done' WHERE tenant_id = $1 AND id = $2`, f.tenant, kpiA2)
		return err
	})
	f.seedFirstPeriodActuals(t, f.tenant, objA, map[string]float64{"Done": 100})

	other := f.db.SeedTenant(t, "Other")
	otherAdmin := f.addUser(t, other, "admin@other.test", "admin")
	otherDiv := f.seedDivision(t, other, "Secret")
	otherObj := f.seedObjective(t, other, otherDiv, otherAdmin, year, "Secret")
	otherKpi := f.seedKPI(t, other, otherDiv, otherObj, otherAdmin, nil)

	staffC, supAC, managerC := f.login(t, staff), f.login(t, supA), f.login(t, manager)
	get := func(path, cookie string) *httptest.ResponseRecorder {
		return do(h, req(http.MethodGet, path, cookie, ""))
	}
	onlyA, onlyB := sortedStrings(kpiA1, kpiA2), sortedStrings(kpiB)
	inA, inB := "/api/v1/kpis?division_id="+divA.String(), "/api/v1/kpis?division_id="+divB.String()
	cases := []struct {
		name, path, cookie string
		want               []string
	}{
		{"admin division A", inA, f.cookie, onlyA},
		{"admin division B", inB, f.cookie, onlyB},
		{"manager division A", inA, managerC, onlyA},
		{"manager division B", inB, managerC, onlyB},
		{"supervisor own division", inA, supAC, onlyA},
		{"staff own division", inA, staffC, onlyA},
		{"staff other division objective", inA + "&objective_id=" + objB.String(), staffC, []string{}},
		{"admin other tenant objective", inA + "&objective_id=" + otherObj.String(), f.cookie, []string{}},
		{"admin objective filter", inA + "&objective_id=" + objA.String(), f.cookie, onlyA},
		{"admin objective of another division", inB + "&objective_id=" + objA.String(), f.cookie, []string{}},
		{"admin year filter", inA + "&year=" + strconv.Itoa(year-1), f.cookie, []string{}},
		{"not_measured A", inA + "&risk=not_measured", f.cookie, sortedStrings(kpiA1)},
		{"not_measured B", inB + "&risk=not_measured", f.cookie, sortedStrings(kpiB)},
		{"on_track", inA + "&risk=on_track", f.cookie, sortedStrings(kpiA2)},
		{"at_risk excludes unmeasured", inA + "&risk=at_risk", f.cookie, []string{}},
		{"staff not_measured", inA + "&risk=not_measured", staffC, sortedStrings(kpiA1)},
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
	problemOf(t, get(inA+"&risk=bogus", f.cookie), http.StatusBadRequest, httpx.CodeInvalidParameter)
	for _, c := range []string{f.cookie, managerC, staffC} {
		problemOf(t, get("/api/v1/kpis", c), http.StatusBadRequest, httpx.CodeInvalidParameter)
	}
	problemOf(t, get(inB, staffC), http.StatusNotFound, httpx.CodeNotFound)
	problemOf(t, get(inB, supAC), http.StatusNotFound, httpx.CodeNotFound)
	problemOf(t, get("/api/v1/kpis?division_id="+otherDiv.String(), f.cookie), http.StatusNotFound, httpx.CodeNotFound)

	p := kpiPage(t, get(inA, f.cookie))
	if len(p.Items) != 2 || p.Items[0].Kpi.ID != kpiA1.String() || p.Items[1].Kpi.ID != kpiA2.String() {
		t.Fatalf("order = %+v", p.Items)
	}
	pb := kpiPage(t, get(inB, f.cookie))
	if len(pb.Items) != 1 {
		t.Fatalf("division B = %+v", pb.Items)
	}
	if o := pb.Items[0].Objective; o.ID != objB.String() || o.Name != "Grow B" || o.Year != year || o.DivisionID != divB.String() {
		t.Errorf("objective summary = %+v", o)
	}
	var walked []string
	path := inA + "&limit=1"
	for range 4 {
		pg := kpiPage(t, get(path, f.cookie))
		for _, it := range pg.Items {
			walked = append(walked, it.Kpi.ID)
		}
		if pg.NextCursor == nil {
			break
		}
		path = inA + "&limit=1&cursor=" + url.QueryEscape(*pg.NextCursor)
	}
	if want := []string{kpiA1.String(), kpiA2.String()}; !slices.Equal(walked, want) {
		t.Errorf("walk = %v, want %v", walked, want)
	}
	first := kpiPage(t, get(inA+"&limit=1", f.cookie))
	problemOf(t, get(inA+"&limit=1&risk=on_track&cursor="+url.QueryEscape(*first.NextCursor), f.cookie),
		http.StatusBadRequest, httpx.CodeInvalidCursor)
	problemOf(t, get(inB+"&limit=1&cursor="+url.QueryEscape(*first.NextCursor), f.cookie),
		http.StatusBadRequest, httpx.CodeInvalidCursor)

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
	for _, it := range append(p.Items, pb.Items...) {
		want := "on_track"
		if it.Kpi.ID != kpiA2.String() {
			want = "not_measured"
		}
		if it.Kpi.RiskStatus != want || it.Kpi.Risk != "on_track" {
			t.Errorf("KPI %s risk = %q, risk_status = %q", it.Kpi.ID, it.Kpi.Risk, it.Kpi.RiskStatus)
		}
	}
	if ids := listIDs(t, get("/api/v1/objectives?risk=not_measured&division_id="+divB.String(), f.cookie)); !slices.Equal(ids, sortedStrings(objB)) {
		t.Errorf("objectives B ?risk=not_measured = %v, want [objB]", ids)
	}
	if ids := listIDs(t, get("/api/v1/objectives?risk=not_measured&division_id="+divA.String(), f.cookie)); len(ids) != 0 {
		t.Errorf("objectives A ?risk=not_measured = %v, want none", ids)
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
		Divisions []struct {
			Objectives counts `json:"objectives"`
			KPIs       counts `json:"kpis"`
		} `json:"divisions"`
	}
	w = get("/api/v1/dashboard/overview", f.cookie)
	if w.Code != http.StatusOK || json.Unmarshal(w.Body.Bytes(), &ov) != nil {
		t.Fatalf("overview = %d %s", w.Code, w.Body)
	}
	var kpis, kpisNotMeasured, objectives int
	for _, d := range ov.Divisions {
		for _, c := range []counts{d.Objectives, d.KPIs} {
			if c.Total != c.OnTrack+c.AtRisk+c.Late+c.NotMeasured {
				t.Errorf("total is not the sum of the counts: %+v", c)
			}
		}
		kpis += d.KPIs.Total
		kpisNotMeasured += d.KPIs.NotMeasured
		objectives += d.Objectives.Total
	}
	if kpis != 3 || kpisNotMeasured != 2 || objectives != 2 {
		t.Errorf("overview divisions = %+v", ov.Divisions)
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
				if _, err := tx.Exec(context.Background(), `INSERT INTO tasks (id, tenant_id, division_id, title, status, due_date, completed_at, created_by, number)
					VALUES ($1, $2, $3, 'T', $4, $5, $6, $7, (('x' || substr(md5(random()::text), 1, 13))::bit(52)::bigint + 1))`, ids[i], tenant, x.div, x.status, x.due, done, by); err != nil {
					return err
				}
			}
			return nil
		})
		return ids
	}
	ids := seed(f.tenant, f.admin,
		task{divA, "todo", d(-5)},
		task{divA, "in_progress", d(-10)},
		task{divA, "done", d(-1)},
		task{divA, "todo", d(0)},
		task{divA, "todo", nil},
		task{divB, "todo", d(-3)},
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
	inA, inB := "&division_id="+divA.String(), "&division_id="+divB.String()
	cases := []struct {
		name, path, cookie string
		want               []string
	}{
		{"admin division A, oldest first", "/api/v1/tasks?overdue=true" + inA, f.cookie, s(1, 0)},
		{"admin division B", "/api/v1/tasks?overdue=true" + inB, f.cookie, s(5)},
		{"staff own division", "/api/v1/tasks?overdue=true" + inA, staffC, s(1, 0)},
		{"status todo A", "/api/v1/tasks?overdue=true&status=todo" + inA, f.cookie, s(0)},
		{"status todo B", "/api/v1/tasks?overdue=true&status=todo" + inB, f.cookie, s(5)},
		{"status done is never overdue", "/api/v1/tasks?overdue=true&status=done" + inA, f.cookie, []string{}},
		{"overdue=false is no filter", "/api/v1/tasks?overdue=false" + inA, f.cookie, s(1, 0, 2, 3, 4)},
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
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/tasks?overdue=true&division_id="+divB.String(), staffC, "")), http.StatusNotFound, httpx.CodeNotFound)
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/tasks?overdue=true&division_id="+otherDiv.String(), f.cookie, "")), http.StatusNotFound, httpx.CodeNotFound)
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/tasks?overdue=true&kpi_id="+uuid.NewV7().String()+inA, f.cookie, "")),
		http.StatusBadRequest, httpx.CodeInvalidParameter)
	for _, c := range []string{f.cookie, staffC} {
		problemOf(t, do(h, req(http.MethodGet, "/api/v1/tasks?overdue=true", c, "")), http.StatusBadRequest, httpx.CodeInvalidParameter)
	}

	var walked []string
	path := "/api/v1/tasks?overdue=true&limit=1" + inA
	for range 4 {
		got, next := orderedIDs(t, do(h, req(http.MethodGet, path, f.cookie, "")))
		walked = append(walked, got...)
		if next == nil {
			break
		}
		path = "/api/v1/tasks?overdue=true&limit=1" + inA + "&cursor=" + url.QueryEscape(*next)
	}
	if want := s(1, 0); !slices.Equal(walked, want) {
		t.Errorf("walk = %v, want %v", walked, want)
	}
}
