package server_test

import (
	"encoding/json/v2"
	"net/http"
	"testing"
	"time"

	"github.com/palemo/palemo/v2/api/internal/api/gen"
	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/server"
)

func TestDashboardSupervisorSeesOnlySupervisedDivisions(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})

	divA := f.seedDivision(t, f.tenant, "A")
	divB := f.seedDivision(t, f.tenant, "B")
	supA := f.addUser(t, f.tenant, "supa@example.test", "supervisor")
	supAMemberB := f.addUser(t, f.tenant, "supab@example.test", "supervisor")
	f.seedSupervisor(t, f.tenant, divA, supA, f.admin)
	f.seedSupervisor(t, f.tenant, divA, supAMemberB, f.admin)
	f.seedTeam(t, f.tenant, divB, "Team B", supAMemberB)
	year := time.Now().Year()
	f.seedObjective(t, f.tenant, divA, f.admin, year, "Grow A")
	f.seedObjective(t, f.tenant, divB, f.admin, year, "Grow B")
	supC, supXC := f.login(t, supA), f.login(t, supAMemberB)
	mgrC := f.login(t, f.addUser(t, f.tenant, "mgr@example.test", "manager"))

	overview := func(cookie string) gen.DashboardOverview {
		t.Helper()
		w := do(h, req(http.MethodGet, "/api/v1/dashboard/overview", cookie, ""))
		if w.Code != http.StatusOK {
			t.Fatalf("overview = %d %s", w.Code, w.Body)
		}
		var o gen.DashboardOverview
		if err := json.Unmarshal(w.Body.Bytes(), &o); err != nil {
			t.Fatal(err)
		}
		return o
	}
	for _, c := range []string{supC, supXC} {
		o := overview(c)
		if len(o.Divisions) != 1 || o.Divisions[0].Division.Id != divA || o.Totals.Objectives.Total != 1 {
			t.Errorf("supervisor overview = %d divisions, %d objectives; want only A with 1", len(o.Divisions), o.Totals.Objectives.Total)
		}
	}
	staffA := f.addUser(t, f.tenant, "staffa@example.test", "staff")
	f.addMember(t, f.tenant, divA, staffA, "staff")
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/dashboard/overview", f.login(t, staffA), "")), http.StatusForbidden, authz.CodeForbidden)
	for _, c := range []string{f.cookie, mgrC} {
		if o := overview(c); len(o.Divisions) != 2 || o.Totals.Objectives.Total != 2 {
			t.Errorf("admin/manager overview = %d divisions, %d objectives; want 2, 2", len(o.Divisions), o.Totals.Objectives.Total)
		}
	}

	b := divB.String()
	paths := []string{"/api/v1/dashboard/divisions/" + b, "/api/v1/dashboard/workload?division_id=" + b}
	for _, p := range paths {
		t.Run("unreadable "+p, func(t *testing.T) {
			problemOf(t, do(h, req(http.MethodGet, p, supC, "")), http.StatusNotFound, httpx.CodeNotFound)
		})
	}
	for _, p := range paths {
		t.Run("member not supervisor "+p, func(t *testing.T) {
			problemOf(t, do(h, req(http.MethodGet, p, supXC, "")), http.StatusForbidden, authz.CodeForbidden)
		})
	}
	for _, p := range []string{"/api/v1/dashboard/divisions/" + divA.String(), "/api/v1/dashboard/workload?division_id=" + divA.String()} {
		if w := do(h, req(http.MethodGet, p, supC, "")); w.Code != http.StatusOK {
			t.Errorf("supervisor of A %s = %d %s", p, w.Code, w.Body)
		}
	}
}
