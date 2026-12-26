package server_test

import (
	"net/http"
	"slices"
	"testing"
	"time"
	"uuid"

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/progress"
	"github.com/palemo/palemo/v2/api/internal/server"
)

type kpiCheckinNeed struct {
	NeedsCheckin   bool `json:"needs_checkin"`
	CheckinOverdue bool `json:"checkin_overdue"`
}

func getKpiNeed(t *testing.T, h http.Handler, cookie string, kpi uuid.UUID) kpiCheckinNeed {
	t.Helper()
	return decodeJSON[kpiCheckinNeed](t, do(h, req(http.MethodGet, "/api/v1/kpis/"+kpi.String(), cookie, "")), http.StatusOK)
}

func TestGaps3NeedsCheckinOnlyCheckinKpis(t *testing.T) {
	t.Parallel()
	today := progress.DateOf(time.Now(), progress.Location)
	if today.Before(time.Date(today.Year(), time.February, 8, 0, 0, 0, 0, today.Location())) {
		t.Skip("no monthly period of the year is overdue yet")
	}
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	div := f.seedDivision(t, f.tenant, "Ops")
	obj := f.seedObjective(t, f.tenant, div, f.admin, today.Year(), "O")
	ckMon, taskMon, ckScored := f.seedKPI(t, f.tenant, div, obj, f.admin, nil), f.seedKPI(t, f.tenant, div, obj, f.admin, nil),
		f.seedKPI(t, f.tenant, div, obj, f.admin, nil)
	f.exec(t, f.tenant, `UPDATE kpis SET target = NULL, actual_source = 'checkins', frequency = 'monthly' WHERE id = $1`, ckMon)
	f.exec(t, f.tenant, `UPDATE kpis SET target = NULL, actual_source = 'tasks_done', frequency = 'monthly' WHERE id = $1`, taskMon)
	f.exec(t, f.tenant, `UPDATE kpis SET actual_source = 'checkins', frequency = 'monthly' WHERE id = $1`, ckScored)
	f.exec(t, f.tenant, `UPDATE kpis SET created_at = make_date($2, 1, 1) WHERE id = ANY($1)`, []uuid.UUID{ckMon, taskMon, ckScored}, today.Year())

	for k, want := range map[uuid.UUID]bool{ckMon: true, ckScored: true, taskMon: false} {
		if p := getKpiNeed(t, h, f.cookie, k); p.NeedsCheckin != want || p.CheckinOverdue != want {
			t.Errorf("KPI %s needs_checkin=%v overdue=%v, want %v", k, p.NeedsCheckin, p.CheckinOverdue, want)
		}
	}
	yes := kpiListIDs(t, do(h, req(http.MethodGet, "/api/v1/kpis?division_id="+div.String()+"&needs_checkin=true", f.cookie, "")))
	no := kpiListIDs(t, do(h, req(http.MethodGet, "/api/v1/kpis?division_id="+div.String()+"&needs_checkin=false", f.cookie, "")))
	if !slices.Contains(yes, ckMon.String()) || !slices.Contains(yes, ckScored.String()) || slices.Contains(yes, taskMon.String()) {
		t.Errorf("needs_checkin=true = %v", yes)
	}
	if !slices.Contains(no, taskMon.String()) || slices.Contains(no, ckMon.String()) {
		t.Errorf("needs_checkin=false = %v", no)
	}
}

func TestGaps3KpiActivityReadRule(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	divA, divB := f.seedDivision(t, f.tenant, "A"), f.seedDivision(t, f.tenant, "B")
	staffB := f.addUser(t, f.tenant, "b@example.test", "staff")
	f.seedTeam(t, f.tenant, divB, "TB", staffB)
	pic := f.addUser(t, f.tenant, "pic@example.test", "staff")
	year := progress.DateOf(time.Now(), progress.Location).Year()
	obj := f.seedObjective(t, f.tenant, divA, f.admin, year, "O")
	kpi := f.seedKPI(t, f.tenant, divA, obj, f.admin, &pic)
	sibling := f.seedKPI(t, f.tenant, divA, obj, f.admin, nil)
	item1, item2 := f.seedKnowledge(t, f.tenant, divA, f.admin, "One"), f.seedKnowledge(t, f.tenant, divA, f.admin, "Two")

	for target, linked := range map[uuid.UUID][]uuid.UUID{kpi: {item1, item2}, sibling: {item1}} {
		for _, it := range linked {
			f.seedLinkAudit(t, f.tenant, f.admin, "knowledge_link.create", "kpi", target, it)
		}
	}

	path := "/api/v1/kpis/" + kpi.String() + "/activity"
	picC := f.login(t, pic)
	problemOf(t, do(h, req(http.MethodGet, path, picC, "")), http.StatusNotFound, httpx.CodeNotFound)
	f.addMember(t, f.tenant, divA, pic, "staff")
	for name, cookie := range map[string]string{"admin": f.cookie, "pic": picC} {
		page := decodeJSON[activityPage](t, do(h, req(http.MethodGet, path, cookie, "")), http.StatusOK)
		if len(page.Items) != 2 {
			t.Fatalf("%s: %d entries, want 2", name, len(page.Items))
		}
		for _, e := range page.Items {
			if e.Action != "knowledge_link.create" || e.Entity.Type != "kpi" || e.Entity.ID != kpi.String() || e.Entity.Name == nil {
				t.Errorf("%s: entry %+v", name, e)
			}
		}
	}
	p1 := decodeJSON[activityPage](t, do(h, req(http.MethodGet, path+"?limit=1", f.cookie, "")), http.StatusOK)
	if len(p1.Items) != 1 || p1.NextCursor == nil {
		t.Fatalf("limit=1 page = %+v", p1)
	}
	p2 := decodeJSON[activityPage](t, do(h, req(http.MethodGet, path+"?limit=1&cursor="+*p1.NextCursor, f.cookie, "")), http.StatusOK)
	if len(p2.Items) != 1 || p2.Items[0].ID == p1.Items[0].ID {
		t.Fatalf("second page = %+v", p2)
	}
	problemOf(t, do(h, req(http.MethodGet, path+"?limit=51", f.cookie, "")), http.StatusBadRequest, "invalid_parameter")

	other := f.db.SeedTenant(t, "Other")
	os := f.seedTaskWork(t, other, f.seedDivision(t, other, "X"), f.addUser(t, other, "admin@other.test", "admin"), nil)
	problemOf(t, do(h, req(http.MethodGet, path, f.login(t, staffB), "")), http.StatusNotFound, httpx.CodeNotFound)
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/kpis/"+os.kpi.String()+"/activity", f.cookie, "")), http.StatusNotFound, httpx.CodeNotFound)
	f.exec(t, f.tenant, `UPDATE kpis SET deleted_at = now() WHERE id = $1`, sibling)
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/kpis/"+sibling.String()+"/activity", f.cookie, "")), http.StatusNotFound, httpx.CodeNotFound)
}

type activityNames struct {
	Items []struct {
		Entity struct {
			Type string `json:"type"`
		} `json:"entity"`
		Changes []struct {
			Field     string  `json:"field"`
			After     any     `json:"after"`
			AfterName *string `json:"after_name"`
		} `json:"changes"`
	} `json:"items"`
}

func TestGaps3ActivityTaskIDName(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	div := f.seedDivision(t, f.tenant, "Ops")
	staff := f.addUser(t, f.tenant, "staff@example.test", "staff")
	sup := f.addUser(t, f.tenant, "sup@example.test", "supervisor")
	f.seedTeam(t, f.tenant, div, "Team", staff)
	f.addMember(t, f.tenant, div, sup, "supervisor")
	s := f.seedTaskWork(t, f.tenant, div, f.admin, &staff)
	submitOK(t, h, s.task, f.login(t, staff))

	page := decodeJSON[activityNames](t, do(h, req(http.MethodGet, "/api/v1/tasks/"+s.task.String()+"/activity", f.cookie, "")), http.StatusOK)
	found := false
	for _, e := range page.Items {
		for _, c := range e.Changes {
			if e.Entity.Type == "review" && c.Field == "task_id" {
				found = true
				if c.After != s.task.String() || strOf(c.AfterName) != "Secret task" {
					t.Errorf("task_id change = %v / %s", c.After, strOf(c.AfterName))
				}
			}
		}
	}
	if !found {
		t.Fatalf("no task_id change in %+v", page)
	}
}
