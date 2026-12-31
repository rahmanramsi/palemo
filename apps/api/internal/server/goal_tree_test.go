package server_test

import (
	"encoding/json/v2"
	"net/http"
	"strconv"
	"testing"
	"time"
	"uuid"

	"github.com/palemo/palemo/api/internal/api/gen"
	"github.com/palemo/palemo/api/internal/api/handlers"
	"github.com/palemo/palemo/api/internal/server"
)

type gtWorld struct {
	f                      *fixture
	h                      http.Handler
	alpha, beta, old       uuid.UUID
	staffC, supC, managerC string
	year                   int
	first                  uuid.UUID
}

func newGoalWorld(t *testing.T) *gtWorld {
	t.Helper()
	f := newFixture(t)
	w := &gtWorld{f: f, h: f.handler(t, handlers.New(f.deps()), server.Options{}), year: time.Now().Year()}
	w.alpha, w.beta, w.old = f.seedDivision(t, f.tenant, "Alpha"), f.seedDivision(t, f.tenant, "Beta"), f.seedDivision(t, f.tenant, "Old")
	staff, sup := f.addUser(t, f.tenant, "staff@example.test", "staff"), f.addUser(t, f.tenant, "sup@example.test", "supervisor")
	f.addMember(t, f.tenant, w.alpha, staff, "staff")
	f.addMember(t, f.tenant, w.alpha, sup, "supervisor")
	w.staffC, w.supC = f.login(t, staff), f.login(t, sup)
	w.managerC = f.login(t, f.addUser(t, f.tenant, "manager@example.test", "manager"))
	w.first = f.seedObjective(t, f.tenant, w.alpha, f.admin, w.year, "First")
	second := f.seedObjective(t, f.tenant, w.alpha, f.admin, w.year, "Second")
	f.seedKPI(t, f.tenant, w.alpha, w.first, f.admin, &staff)
	f.seedKPI(t, f.tenant, w.alpha, second, f.admin, nil)
	f.seedFirstPeriodActuals(t, f.tenant, w.first, map[string]float64{"Revenue": 40})
	f.seedFirstPeriodActuals(t, f.tenant, second, map[string]float64{"Revenue": 71})
	f.seedKPI(t, f.tenant, w.beta, f.seedObjective(t, f.tenant, w.beta, f.admin, w.year, "In beta"), f.admin, nil)
	f.seedObjective(t, f.tenant, w.beta, f.admin, w.year-1, "Last year")
	f.seedObjective(t, f.tenant, w.old, f.admin, w.year, "In old")
	f.seedMission(t, f.tenant, w.alpha, 2, "Unused", false)
	f.seedMission(t, f.tenant, w.alpha, 3, "Archived unused", true)
	f.exec(t, f.tenant, `UPDATE divisions SET archived_at = now() WHERE id = $1`, w.old)
	return w
}

func (w *gtWorld) tree(t *testing.T, cookie, query string) gen.GoalTree {
	t.Helper()
	return getJSON[gen.GoalTree](t, w.h, cookie, "/api/v1/goals/tree?"+query)
}

func TestGoalTreeMatchesTheSeparateReads(t *testing.T) {
	t.Parallel()
	w := newGoalWorld(t)
	w.f.exec(t, w.f.tenant, `UPDATE objectives SET description = 'Long text' WHERE id = $1`, w.first)
	for _, c := range []string{w.managerC, w.f.cookie} {
		tree := w.tree(t, c, "")
		if int(tree.Year) != w.year || tree.Truncated || len(tree.Divisions) != 2 || tree.Divisions[0].Id != w.alpha || tree.Divisions[1].Id != w.beta {
			t.Fatalf("tree = %+v", tree)
		}
		for _, d := range tree.Divisions {
			if !d.Loaded || d.Truncated || int(d.ObjectiveCount) != len(d.Objectives) {
				t.Fatalf("division = %+v", d)
			}
			year := "year=" + strconv.Itoa(w.year)
			list := getJSON[gen.ObjectiveList](t, w.h, c, "/api/v1/objectives?limit=100&division_id="+d.Id.String()+"&"+year).Items
			summary := getJSON[gen.MissionSummary](t, w.h, c, "/api/v1/divisions/"+d.Id.String()+"/mission-summary?"+year).Items
			division := getJSON[gen.Division](t, w.h, c, "/api/v1/divisions/"+d.Id.String())
			for i := range list {
				if list[i].Id == w.first && list[i].Description.IsNull() {
					t.Fatal("the objective list lost the description")
				}
				list[i].Description.SetNull()
			}
			same(t, "objectives", d.Objectives, list)
			same(t, "missions", d.Missions, summary)
			same(t, "permissions", d.Permissions, division.Permissions)
		}
		if a, err := tree.Divisions[0].Achievement.Get(); err != nil || !near(a, 55.5, 0.05) {
			t.Fatalf("achievement = %v (%v), want 55.5", a, err)
		}
		if !tree.Divisions[1].Achievement.IsNull() {
			t.Fatal("achievement without a measured KPI is not null")
		}
	}
	if d := w.tree(t, w.managerC, "year="+strconv.Itoa(w.year-1)).Divisions; len(d) != 2 || d[0].ObjectiveCount != 0 || d[1].ObjectiveCount != 1 {
		t.Fatalf("last year = %+v", d)
	}
}

func same(t *testing.T, what string, got, want any) {
	t.Helper()
	g, err := json.Marshal(got, json.Deterministic(true))
	if err != nil {
		t.Fatal(err)
	}
	x, err := json.Marshal(want, json.Deterministic(true))
	if err != nil {
		t.Fatal(err)
	}
	if string(g) != string(x) {
		t.Errorf("%s differ:\n got %s\nwant %s", what, g, x)
	}
}

func TestGoalTreeAccess(t *testing.T) {
	t.Parallel()
	w := newGoalWorld(t)
	for _, c := range []string{w.staffC, w.supC} {
		problemOf(t, do(w.h, req(http.MethodGet, "/api/v1/goals/tree", c, "")), http.StatusForbidden, "forbidden")
		if d := w.tree(t, c, "division_id="+w.alpha.String()).Divisions; len(d) != 1 || len(d[0].Objectives) != 2 {
			t.Fatalf("own division = %+v", d)
		}
		for _, d := range []uuid.UUID{w.beta, w.old, uuid.NewV7()} {
			wantStatus(t, do(w.h, req(http.MethodGet, "/api/v1/goals/tree?division_id="+d.String(), c, "")), http.StatusNotFound)
		}
	}
	if d := w.tree(t, w.managerC, "division_id="+w.old.String()).Divisions; len(d) != 1 || d[0].ArchivedAt.IsNull() || d[0].Permissions.CanEdit ||
		d[0].Objectives[0].Permissions.CanEdit {
		t.Fatalf("archived division = %+v, want it readable without edit rights", d)
	}
	for _, q := range []string{"year=1999", "year=2101", "division_id=x"} {
		wantStatus(t, do(w.h, req(http.MethodGet, "/api/v1/goals/tree?"+q, w.managerC, "")), http.StatusBadRequest)
	}
	tenant := w.f.db.SeedTenant(t, "Other")
	theirs := w.f.loginIn(t, tenant, w.f.addUser(t, tenant, "admin@other.test", "admin"))
	if d := w.tree(t, theirs, "").Divisions; len(d) != 0 {
		t.Fatalf("other tenant sees %+v", d)
	}
	wantStatus(t, do(w.h, req(http.MethodGet, "/api/v1/goals/tree?division_id="+w.alpha.String(), theirs, "")), http.StatusNotFound)
}

func TestGoalTreeStopsAtTheLimit(t *testing.T) {
	t.Parallel()
	w := newGoalWorld(t)
	w.f.exec(t, w.f.tenant, `INSERT INTO objectives (tenant_id, division_id, year, name, created_by, mission_id)
		SELECT o.tenant_id, o.division_id, o.year, 'Bulk ' || lpad(n::text, 4, '0'), o.created_by, o.mission_id
		FROM objectives o, generate_series(1, 499) n WHERE o.id = $1`, w.first)
	tree := w.tree(t, w.managerC, "")
	alpha, beta := tree.Divisions[0], tree.Divisions[1]
	if alpha.Loaded || alpha.ObjectiveCount != 501 || alpha.KpiCount != 2 || len(alpha.Objectives) != 0 || len(alpha.Missions) != 0 || !alpha.Achievement.IsNull() {
		t.Fatalf("large division: loaded %v, %d objectives in the answer", alpha.Loaded, len(alpha.Objectives))
	}
	if !beta.Loaded || len(beta.Objectives) != 1 {
		t.Fatalf("a division after the large one is not loaded: %+v", beta)
	}
	one := w.tree(t, w.managerC, "division_id="+w.alpha.String()).Divisions[0]
	if !one.Loaded || !one.Truncated || len(one.Objectives) != 500 || !one.Achievement.IsNull() || len(one.Missions) != 2 || one.Missions[0].ObjectiveCount != 501 {
		t.Fatalf("one large division: loaded %v truncated %v objectives %d missions %d", one.Loaded, one.Truncated, len(one.Objectives), len(one.Missions))
	}
}
