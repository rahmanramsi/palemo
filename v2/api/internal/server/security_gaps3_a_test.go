package server_test

import (
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/progress"
	"github.com/palemo/palemo/v2/api/internal/server"
)

// api-gaps-3 Worker A security tests: the KPI's PIC links knowledge to their
// own KPI only (#2), check-in flags only for check-in KPIs (#3), GET
// /kpis/{id}/activity read rule (#4), workspace tab routes/keys/titles (#5)
// and task_id names in activity (#6).

type kpiLinkPerms struct {
	Permissions struct {
		CanLinkKnowledge bool `json:"can_link_knowledge"`
		CanEdit          bool `json:"can_edit"`
	} `json:"permissions"`
	NeedsCheckin   bool `json:"needs_checkin"`
	CheckinOverdue bool `json:"checkin_overdue"`
}

func getKpiPerms(t *testing.T, h http.Handler, cookie string, kpi uuid.UUID) kpiLinkPerms {
	t.Helper()
	return decodeJSON[kpiLinkPerms](t, do(h, req(http.MethodGet, "/api/v1/kpis/"+kpi.String(), cookie, "")), http.StatusOK)
}

// #2: the PIC links/unlinks on their own KPI (also in another division and
// in a past year); another readable KPI → 403, an unreadable one → 404,
// another tenant's → 404; knowledge visibility is unchanged.
func TestGaps3PICLinksOwnKpi(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})

	divA, divB, divC := f.seedDivision(t, f.tenant, "A"), f.seedDivision(t, f.tenant, "B"), f.seedDivision(t, f.tenant, "C")
	staff := f.addUser(t, f.tenant, "pic@example.test", "staff")
	peer := f.addUser(t, f.tenant, "peer@example.test", "staff")
	f.seedTeam(t, f.tenant, divA, "TA", staff, peer)
	cookie := f.login(t, staff)

	year := progress.DateOf(time.Now(), progress.Location).Year()
	objA := f.seedObjective(t, f.tenant, divA, f.admin, year, "OA")
	own := f.seedKPI(t, f.tenant, divA, objA, f.admin, &staff)
	peers := f.seedKPI(t, f.tenant, divA, objA, f.admin, &peer)
	objB := f.seedObjective(t, f.tenant, divB, f.admin, year, "OB")
	ownInB := f.seedKPI(t, f.tenant, divB, objB, f.admin, &staff) // readable as PIC only
	hiddenB := f.seedKPI(t, f.tenant, divB, objB, f.admin, &peer)
	objPast := f.seedObjective(t, f.tenant, divA, f.admin, year-1, "Past")
	ownPast := f.seedKPI(t, f.tenant, divA, objPast, f.admin, &staff)

	item := f.seedKnowledge(t, f.tenant, divA, f.admin, "Readable")
	secret := f.seedKnowledge(t, f.tenant, divC, f.admin, "Unreadable")

	other := f.db.SeedTenant(t, "Other")
	otherAdmin := f.addUser(t, other, "admin@other.test", "admin")
	os := f.seedTaskWork(t, other, f.seedDivision(t, other, "X"), otherAdmin, nil)

	for _, k := range []uuid.UUID{own, ownInB, ownPast} {
		p := getKpiPerms(t, h, cookie, k)
		if !p.Permissions.CanLinkKnowledge || p.Permissions.CanEdit {
			t.Errorf("PIC KPI %s: can_link_knowledge=%v can_edit=%v, want true/false", k, p.Permissions.CanLinkKnowledge, p.Permissions.CanEdit)
		}
	}
	if getKpiPerms(t, h, cookie, peers).Permissions.CanLinkKnowledge {
		t.Error("can_link_knowledge = true on another person's KPI")
	}

	for _, k := range []uuid.UUID{own, ownInB, ownPast} {
		mustStatus(t, do(h, linkReq("kpis", k, cookie, item)), http.StatusCreated)
	}
	fieldCode(t, do(h, linkReq("kpis", own, cookie, secret)), "knowledge_id", "not_found")
	problemOf(t, do(h, linkReq("kpis", peers, cookie, item)), http.StatusForbidden, "forbidden")
	problemOf(t, do(h, linkReq("kpis", hiddenB, cookie, item)), http.StatusNotFound, httpx.CodeNotFound)
	problemOf(t, do(h, linkReq("kpis", os.kpi, cookie, item)), http.StatusNotFound, httpx.CodeNotFound)
	problemOf(t, do(h, linkReq("kpis", os.kpi, f.cookie, item)), http.StatusNotFound, httpx.CodeNotFound)
	problemOf(t, do(h, unlinkReq("kpis", os.kpi, f.cookie, item)), http.StatusNotFound, httpx.CodeNotFound)

	// Unlink: another person's KPI → 403 (the admin's link stays); own KPI → 204,
	// including a link someone else added.
	mustStatus(t, do(h, linkReq("kpis", peers, f.cookie, item)), http.StatusCreated)
	problemOf(t, do(h, unlinkReq("kpis", peers, cookie, item)), http.StatusForbidden, "forbidden")
	other2 := f.seedKnowledge(t, f.tenant, divA, f.admin, "Admin's")
	mustStatus(t, do(h, linkReq("kpis", own, f.cookie, other2)), http.StatusCreated)
	mustStatus(t, do(h, unlinkReq("kpis", own, cookie, other2)), http.StatusNoContent)
	mustStatus(t, do(h, unlinkReq("kpis", own, cookie, item)), http.StatusNoContent)

	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM knowledge_links WHERE kpi_id = $1`, peers); n != 1 {
		t.Errorf("peer KPI links = %d, want 1", n)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM knowledge_links WHERE kpi_id = ANY($1)`, []uuid.UUID{ownInB, ownPast}); n != 2 {
		t.Errorf("PIC links in B/past = %d, want 2", n)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE action = 'knowledge_link.create' AND actor_id = $1 AND entity_type = 'kpi'`, staff); n != 3 {
		t.Errorf("PIC link audit rows = %d, want 3", n)
	}
	if n := f.countRows(t, other, `SELECT count(*) FROM knowledge_links WHERE tenant_id = $1`, other); n != 0 {
		t.Errorf("other tenant links = %d", n)
	}
}

// #3: needs_checkin only for check-in KPIs (monitoring included); a manual
// monitoring KPI never needs a check-in.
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
	ckMon, manMon, ckScored := f.seedKPI(t, f.tenant, div, obj, f.admin, nil), f.seedKPI(t, f.tenant, div, obj, f.admin, nil),
		f.seedKPI(t, f.tenant, div, obj, f.admin, nil)
	f.exec(t, f.tenant, `UPDATE kpis SET target = NULL, actual_source = 'checkins', frequency = 'monthly' WHERE id = $1`, ckMon)
	f.exec(t, f.tenant, `UPDATE kpis SET target = NULL, frequency = 'monthly' WHERE id = $1`, manMon)
	f.exec(t, f.tenant, `UPDATE kpis SET actual_source = 'checkins', frequency = 'monthly' WHERE id = $1`, ckScored)

	for k, want := range map[uuid.UUID]bool{ckMon: true, ckScored: true, manMon: false} {
		if p := getKpiPerms(t, h, f.cookie, k); p.NeedsCheckin != want || p.CheckinOverdue != want {
			t.Errorf("KPI %s needs_checkin=%v overdue=%v, want %v", k, p.NeedsCheckin, p.CheckinOverdue, want)
		}
	}
	yes := kpiListIDs(t, do(h, req(http.MethodGet, "/api/v1/kpis?division_id="+div.String()+"&needs_checkin=true", f.cookie, "")))
	no := kpiListIDs(t, do(h, req(http.MethodGet, "/api/v1/kpis?division_id="+div.String()+"&needs_checkin=false", f.cookie, "")))
	if !slices.Contains(yes, ckMon.String()) || !slices.Contains(yes, ckScored.String()) || slices.Contains(yes, manMon.String()) {
		t.Errorf("needs_checkin=true = %v", yes)
	}
	if !slices.Contains(no, manMon.String()) || slices.Contains(no, ckMon.String()) {
		t.Errorf("needs_checkin=false = %v", no)
	}
}

// #4: KPI activity: its own events (incl. knowledge links), not a sibling
// KPI's; the PIC reads it; other division staff, another tenant and a
// deleted KPI → 404; cursor paging.
func TestGaps3KpiActivityReadRule(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	divA, divB := f.seedDivision(t, f.tenant, "A"), f.seedDivision(t, f.tenant, "B")
	staffB := f.addUser(t, f.tenant, "b@example.test", "staff")
	f.seedTeam(t, f.tenant, divB, "TB", staffB)
	pic := f.addUser(t, f.tenant, "pic@example.test", "staff") // no team: reads the KPI as PIC only
	year := progress.DateOf(time.Now(), progress.Location).Year()
	obj := f.seedObjective(t, f.tenant, divA, f.admin, year, "O")
	kpi := f.seedKPI(t, f.tenant, divA, obj, f.admin, &pic)
	sibling := f.seedKPI(t, f.tenant, divA, obj, f.admin, nil)
	item1, item2 := f.seedKnowledge(t, f.tenant, divA, f.admin, "One"), f.seedKnowledge(t, f.tenant, divA, f.admin, "Two")
	mustStatus(t, do(h, linkReq("kpis", kpi, f.cookie, item1)), http.StatusCreated)
	mustStatus(t, do(h, linkReq("kpis", kpi, f.cookie, item2)), http.StatusCreated)
	mustStatus(t, do(h, linkReq("kpis", sibling, f.cookie, item1)), http.StatusCreated)

	path := "/api/v1/kpis/" + kpi.String() + "/activity"
	for name, cookie := range map[string]string{"admin": f.cookie, "pic": f.login(t, pic)} {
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

// #5: new tab routes and search keys are accepted, unknown keys rejected;
// titles name the KPI (/_app/kpis/$kpiId) and the ?division= division when
// readable (null otherwise).
func TestGaps3WorkspaceTabsRoutesAndTitles(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	divA, divB := f.seedDivision(t, f.tenant, "Ops Division"), f.seedDivision(t, f.tenant, "Hidden Division")
	staff := f.addUser(t, f.tenant, "staff@example.test", "staff")
	f.seedTeam(t, f.tenant, divA, "TA", staff)
	a := f.seedTaskWork(t, f.tenant, divA, f.admin, nil)
	b := f.seedTaskWork(t, f.tenant, divB, f.admin, nil)
	sc := f.login(t, staff)

	type tab struct{ route, params, search, want string }
	tabs := map[uuid.UUID]tab{}
	add := func(route, params, search, want string) { tabs[uuid.NewV7()] = tab{route, params, search, want} }
	add("/_app/kpis/$kpiId", `{"kpiId":"`+a.kpi.String()+`"}`, `{"checkin":"edit","period":"2026-03-01","task":"new"}`, "K")
	add("/_app/kpis/$kpiId", `{"kpiId":"`+b.kpi.String()+`"}`, `{}`, "<nil>")
	add("/_app/division/import", `{}`, `{"division":"`+divA.String()+`","year":2026}`, "Ops Division")
	add("/_app/division/kpis", `{}`, `{"division":"`+divB.String()+`","view":"periods","needs_checkin":true}`, "<nil>")
	add("/_app/overview/", `{}`, `{}`, "<nil>")
	add("/_app/objectives/$objectiveId/", `{"objectiveId":"`+a.objective.String()+`"}`, `{"kpi":"`+a.kpi.String()+`","checkin":"new"}`, "O")
	add("/_app/my-work", `{}`, `{"kpi":"`+a.kpi.String()+`","checkin":"all"}`, "<nil>")
	add("/_app/division/", `{}`, `{"division":"`+divA.String()+`"}`, "Ops Division")
	var parts []string
	for id, tb := range tabs {
		parts = append(parts, wtTab(id, tb.route, tb.params, tb.search))
	}
	w := do(h, withIfMatch(http.MethodPut, wtPath, sc, wtState("null", parts...), "0"))
	put := decodeJSON[wtTitles](t, w, http.StatusOK)
	got := decodeJSON[wtTitles](t, do(h, req(http.MethodGet, wtPath, sc, "")), http.StatusOK)
	for _, body := range []wtTitles{put, got} {
		for id, tb := range tabs {
			if g := strOf(body.Titles[id.String()]); g != tb.want {
				t.Errorf("%s %s title = %q, want %q", tb.route, tb.search, g, tb.want)
			}
		}
	}
	if strings.Contains(w.Body.String(), "Hidden Division") {
		t.Error("tabs leak an unreadable division name")
	}
	stored := wtDecode(t, do(h, req(http.MethodGet, wtPath, sc, "")))
	if len(stored.Tabs) != len(tabs) {
		t.Fatalf("stored %d tabs, want %d", len(stored.Tabs), len(tabs))
	}

	id := uuid.NewV7()
	for name, body := range map[string]string{
		"unknown key on kpi":    wtState("null", wtTab(id, "/_app/kpis/$kpiId", `{"kpiId":"`+a.kpi.String()+`"}`, `{"q":"x"}`)),
		"bad checkin value":     wtState("null", wtTab(id, "/_app/kpis/$kpiId", `{"kpiId":"`+a.kpi.String()+`"}`, `{"checkin":"all"}`)),
		"bad period":            wtState("null", wtTab(id, "/_app/kpis/$kpiId", `{"kpiId":"`+a.kpi.String()+`"}`, `{"period":"2026-13-01"}`)),
		"unknown key on import": wtState("null", wtTab(id, "/_app/division/import", `{}`, `{"view":"periods"}`)),
		"needs_checkin string":  wtState("null", wtTab(id, "/_app/division/kpis", `{}`, `{"needs_checkin":"yes"}`)),
		"missing kpiId":         wtState("null", wtTab(id, "/_app/kpis/$kpiId", `{}`, `{}`)),
	} {
		w := do(h, withIfMatch(http.MethodPut, wtPath, sc, body, "1"))
		if w.Code != http.StatusUnprocessableEntity {
			t.Errorf("%s: status %d, want 422 (%s)", name, w.Code, w.Body)
		}
	}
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

// #6: task_id in checklist item entries carries the task title.
func TestGaps3ActivityTaskIDName(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	div := f.seedDivision(t, f.tenant, "Ops")
	s := f.seedTaskWork(t, f.tenant, div, f.admin, nil)
	mustStatus(t, do(h, idemReq(http.MethodPost, "/api/v1/tasks/"+s.task.String()+"/checklist", f.cookie, `{"title":"Step 2"}`)), http.StatusCreated)

	page := decodeJSON[activityNames](t, do(h, req(http.MethodGet, "/api/v1/tasks/"+s.task.String()+"/activity", f.cookie, "")), http.StatusOK)
	found := false
	for _, e := range page.Items {
		for _, c := range e.Changes {
			if e.Entity.Type == "checklist_item" && c.Field == "task_id" {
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
