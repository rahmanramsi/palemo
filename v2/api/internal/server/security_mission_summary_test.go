package server_test

import (
	"net/http"
	"strconv"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/palemo/palemo/v2/api/internal/api/gen"
	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/server"
)

func TestMissionSummaryCountsMatchTheLists(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	year := time.Now().Year()

	divA, divB := f.seedDivision(t, f.tenant, "A"), f.seedDivision(t, f.tenant, "B")
	supB := f.addUser(t, f.tenant, "supb@example.test", "supervisor")
	f.seedSupervisor(t, f.tenant, divB, supB, f.admin)
	first := f.seedObjective(t, f.tenant, divA, f.admin, year, "First")
	second := f.seedObjective(t, f.tenant, divA, f.admin, year, "Second")
	deleted := f.seedObjective(t, f.tenant, divA, f.admin, year, "Deleted")
	lastYear := f.seedObjective(t, f.tenant, divA, f.admin, year-1, "Last year")
	inB := f.seedObjective(t, f.tenant, divB, f.admin, year, "In B")
	f.seedKPI(t, f.tenant, divA, first, f.admin, nil)
	monitoring := f.seedKPI(t, f.tenant, divA, first, f.admin, nil)
	f.seedKPI(t, f.tenant, divA, second, f.admin, nil)
	deletedKPI := f.seedKPI(t, f.tenant, divA, second, f.admin, nil)
	f.seedKPI(t, f.tenant, divA, deleted, f.admin, nil)
	f.seedKPI(t, f.tenant, divA, lastYear, f.admin, nil)
	f.seedKPI(t, f.tenant, divB, inB, f.admin, nil)
	f.exec(t, f.tenant, `UPDATE kpis SET tracking_only = true WHERE id = $1`, monitoring)
	f.exec(t, f.tenant, `UPDATE kpis SET deleted_at = now() WHERE id = $1`, deletedKPI)
	f.exec(t, f.tenant, `UPDATE objectives SET deleted_at = now() WHERE id = $1`, deleted)

	other := f.db.SeedTenant(t, "Other")
	otherDiv := f.seedDivision(t, other, "Secret")
	otherAdmin := f.addUser(t, other, "admin@other.test", "admin")
	f.seedKPI(t, other, otherDiv, f.seedObjective(t, other, otherDiv, otherAdmin, year, "Secret"), otherAdmin, nil)

	for _, c := range []struct {
		div              uuid.UUID
		year             int
		objectives, kpis int
	}{{divA, year, 2, 3}, {divA, year - 1, 1, 1}, {divA, year + 1, 0, 0}, {divB, year, 1, 1}} {
		y := strconv.Itoa(c.year)
		var objectives, kpis int
		for _, it := range getJSON[gen.MissionSummary](t, h, f.cookie, "/api/v1/divisions/"+c.div.String()+"/mission-summary?year="+y).Items {
			objectives += int(it.ObjectiveCount)
			kpis += int(it.KpiCount)
		}
		query := "?limit=100&division_id=" + c.div.String() + "&year=" + y
		listed := len(getJSON[gen.ObjectiveList](t, h, f.cookie, "/api/v1/objectives"+query).Items)
		listedKPIs := len(getJSON[gen.KpiWithObjectiveList](t, h, f.cookie, "/api/v1/kpis"+query).Items)
		if objectives != c.objectives || listed != c.objectives || kpis != c.kpis || listedKPIs != c.kpis {
			t.Errorf("division %s year %s: summary %d objectives %d KPIs, lists %d and %d; want %d and %d",
				c.div, y, objectives, kpis, listed, listedKPIs, c.objectives, c.kpis)
		}
	}

	supBC := f.login(t, supB)
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/divisions/"+divA.String()+"/mission-summary", supBC, "")), http.StatusNotFound, httpx.CodeNotFound)
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/divisions/"+otherDiv.String()+"/mission-summary", f.cookie, "")), http.StatusNotFound, httpx.CodeNotFound)
}

func TestMissionListLimitsNameTheRow(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	div := f.seedDivision(t, f.tenant, "A")
	path := "/api/v1/divisions/" + div.String()
	patch := func(texts ...string) (int, string) {
		items := make([]string, 0, len(texts))
		for _, text := range texts {
			items = append(items, `{"text":"`+text+`"}`)
		}
		w := do(h, withIfMatch(http.MethodPatch, path, f.cookie, `{"missions":[`+strings.Join(items, ",")+`]}`, "1"))
		return w.Code, w.Body.String()
	}
	for _, c := range []struct {
		texts []string
		field string
	}{
		{[]string{"One", strings.Repeat("a", 1001)}, `"missions[1].text"`},
		{[]string{"One", "Two", " "}, `"missions[2].text"`},
		{strings.Split(strings.Repeat("x,", 20)+"x", ","), `"missions"`},
	} {
		if code, body := patch(c.texts...); code != http.StatusUnprocessableEntity || !strings.Contains(body, c.field) {
			t.Errorf("%d missions = %d %s; want 422 on %s", len(c.texts), code, body, c.field)
		}
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE entity_id = $1`, div); n != 0 {
		t.Fatalf("rejected lists wrote %d audit events", n)
	}
	if code, body := patch(strings.Split(strings.Repeat("x,", 19)+"x", ",")...); code != http.StatusOK {
		t.Fatalf("20 missions = %d %s", code, body)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE entity_id = $1`, div); n != 1 {
		t.Fatalf("one save wrote %d audit events, want 1", n)
	}
}
