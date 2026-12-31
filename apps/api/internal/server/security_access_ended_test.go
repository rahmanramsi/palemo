package server_test

import (
	"net/http"
	"strings"
	"testing"
	"uuid"

	"github.com/palemo/palemo/api/internal/api/gen"
	"github.com/palemo/palemo/api/internal/api/handlers"
	"github.com/palemo/palemo/api/internal/platform/httpx"
	"github.com/palemo/palemo/api/internal/server"
)

func TestSupervisorCannotOpenAScoreByAddingThePersonToTheDivision(t *testing.T) {
	t.Parallel()
	w := newPsWorld(t)
	h := w.at(t, "2026-01-10")
	admin, supA, supB := w.cookie, w.login(t, w.supA), w.login(t, w.supB)
	outsider := w.addUser(t, w.tenant, "ps-outsider@example.test", "")
	w.addMember(t, w.tenant, w.divB, outsider, "staff")
	w.kpi(t, w.divB, w.objB, pct(90), outsider)
	followed := w.kpi(t, w.divA, w.objA, pct(1), outsider)
	w.exec(t, w.tenant, `UPDATE kpis SET tracking_only = true WHERE id = $1`, followed)
	mustStatus(t, do(h, dsIdem(http.MethodPut, "/api/v1/divisions/"+w.divA.String()+"/members/"+outsider.String(), supA, `{"role":"staff"}`)), http.StatusOK)

	listed := func(cookie string) map[uuid.UUID]bool {
		rw := do(h, req(http.MethodGet, "/api/v1/dashboard/divisions/"+w.divA.String()+"/people?year=2025", cookie, ""))
		mustStatus(t, rw, http.StatusOK)
		out := map[uuid.UUID]bool{}
		for _, r := range jsonOf[gen.PersonalScoreList](t, rw.Body.Bytes()).Items {
			out[r.Person.Id] = true
		}
		return out
	}
	stays404 := func(when string) {
		t.Helper()
		problemOf(t, do(h, req(http.MethodGet, psPath(outsider, "?year=2025"), supA, "")), http.StatusNotFound, httpx.CodeNotFound)
		problemOf(t, do(h, dsIdem(http.MethodPost, psPath(outsider, "/check"), supA, `{"year":2025,"division_id":"`+w.divA.String()+`"}`)),
			http.StatusNotFound, httpx.CodeNotFound)
		seen := listed(supA)
		if seen[outsider] {
			t.Errorf("%s: the list shows the score of a person without counted work here", when)
		}
		if !seen[w.ann] || !seen[w.ben] || !seen[w.cyd] {
			t.Errorf("%s: the list lost people with counted work: %v", when, seen)
		}
		if !listed(admin)[outsider] {
			t.Errorf("%s: the admin no longer sees the member", when)
		}
		if got := psGet(t, h, supB, outsider); len(got.Kpis) != 1 {
			t.Errorf("%s: the supervisor of the counted KPI sees %d KPIs, want 1", when, len(got.Kpis))
		}
	}
	stays404("live")
	mustStatus(t, do(h, dsIdem(http.MethodPost, psPath(outsider, "/set"), admin, psSetBody(psGet(t, h, admin, outsider), ""))), http.StatusOK)
	stays404("set")
	w.kpi(t, w.divA, w.objA, pct(10), outsider)
	stays404("set, then given a KPI here")
	mustStatus(t, do(h, dsIdem(http.MethodPost, psPath(w.ann, "/set"), admin, psSetBody(psGet(t, h, admin, w.ann), ""))), http.StatusOK)
	if got := psGet(t, h, supA, w.ann); len(got.Kpis) != 3 || !listed(supA)[w.ann] {
		t.Errorf("supervisor A sees %d KPIs of a set score with counted work here, want 3", len(got.Kpis))
	}
}

func TestAnAuthorWhoLeftNoLongerReadsAPublishedItem(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.documentHandler(t)
	div, other := f.seedDivision(t, f.tenant, "A"), f.seedDivision(t, f.tenant, "B")
	author := f.addUser(t, f.tenant, "author@example.test", "")
	f.addMember(t, f.tenant, div, author, "staff")
	f.addMember(t, f.tenant, other, author, "staff")
	published, shared, draft := f.seedKnowledge(t, f.tenant, div, author, "Published"), f.seedKnowledge(t, f.tenant, div, author, "Shared"),
		f.seedKnowledge(t, f.tenant, div, author, "Draft")
	f.shareKnowledge(t, f.tenant, shared, &other, nil)
	f.exec(t, f.tenant, `UPDATE knowledge_items SET status = 'draft' WHERE id = $1`, draft)
	cookie := f.login(t, author)
	item := func(id uuid.UUID, rest string) int {
		return do(h, req(http.MethodGet, "/api/v1/knowledge/"+id.String()+rest, cookie, "")).Code
	}
	for _, id := range []uuid.UUID{published, shared, draft} {
		if got := item(id, ""); got != http.StatusOK {
			t.Fatalf("author as a member reads %s = %d", id, got)
		}
	}
	mustStatus(t, do(h, req(http.MethodDelete, "/api/v1/divisions/"+div.String()+"/members/"+author.String(), f.cookie, "")), http.StatusNoContent)
	for _, rest := range []string{"", "/document", "/document/content", "/document/versions", "/comments", "/activity"} {
		if got := item(published, rest); got != http.StatusNotFound {
			t.Errorf("removed author reads %q = %d, want 404", rest, got)
		}
	}
	base := "/api/v1/knowledge/" + published.String()
	for name, r := range map[string]*http.Request{
		"comments": idemReq(http.MethodPost, base+"/comments", cookie, `{"anchor_text":"a","group_id":"g1","text":"hi"}`),
		"renames":  withIfMatch(http.MethodPatch, base, cookie, `{"title":"Mine"}`, f.dsVer(t, "knowledge_items", published)),
		"deletes":  withIfMatch(http.MethodDelete, base, cookie, "", f.dsVer(t, "knowledge_items", published)),
	} {
		if rw := do(h, r); rw.Code != http.StatusNotFound {
			t.Errorf("removed author %s = %d %s, want 404", name, rw.Code, rw.Body)
		}
	}
	if got := item(shared, ""); got != http.StatusOK {
		t.Errorf("item shared to a current division = %d, want 200", got)
	}
	if got := item(draft, ""); got != http.StatusOK {
		t.Errorf("own draft = %d, want 200", got)
	}
}

func TestLeavingADivisionStopsItsTimerAndHidesItsTaskTitles(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	div, other := f.seedDivision(t, f.tenant, "A"), f.seedDivision(t, f.tenant, "B")
	member := f.addUser(t, f.tenant, "m@example.test", "")
	f.addMember(t, f.tenant, div, member, "staff")
	f.addMember(t, f.tenant, other, member, "staff")
	here, elsewhere := f.seedTaskWork(t, f.tenant, div, f.admin, &member), f.seedTaskWork(t, f.tenant, other, f.admin, &member)
	f.exec(t, f.tenant, `UPDATE tasks SET title = 'Open title' WHERE id = $1`, elsewhere.task)
	f.exec(t, f.tenant, `INSERT INTO task_assignees (tenant_id, task_id, user_id, position, is_primary)
		SELECT $1, t, $2, 0, true FROM unnest($3::uuid[]) t ON CONFLICT DO NOTHING`, f.tenant, member, []uuid.UUID{here.task, elsewhere.task})
	cookie := f.login(t, member)
	start := func(task uuid.UUID) {
		t.Helper()
		if rw := do(h, idemReq(http.MethodPost, "/api/v1/time-entries/start", cookie, `{"task_id":"`+task.String()+`"}`)); rw.Code/100 != 2 {
			t.Fatalf("start = %d %s", rw.Code, rw.Body)
		}
	}
	running := func() int {
		return f.countRows(t, f.tenant, `SELECT count(*) FROM time_entries WHERE user_id = $1 AND ended_at IS NULL`, member)
	}
	start(here.task)
	mustStatus(t, do(h, req(http.MethodDelete, "/api/v1/divisions/"+div.String()+"/members/"+member.String(), f.cookie, "")), http.StatusNoContent)
	if running() != 0 {
		t.Error("the timer on a task of the left division still runs")
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE action = 'time_entry.system_stop' AND after->>'reason' = 'division_member_removed'`); n != 1 {
		t.Errorf("audit events of the stopped timer = %d, want 1", n)
	}
	start(elsewhere.task)
	list := do(h, req(http.MethodGet, "/api/v1/me/time-entries", cookie, ""))
	mustStatus(t, list, http.StatusOK)
	if body := list.Body.String(); strings.Contains(body, "Secret task") || !strings.Contains(body, "Open title") ||
		strings.Count(body, `"started_at"`) != 2 {
		t.Errorf("own time entries after leaving: %s", body)
	}

	f.addMember(t, f.tenant, div, member, "staff")
	mustStatus(t, do(h, req(http.MethodDelete, "/api/v1/divisions/"+div.String()+"/members/"+member.String(), f.cookie, "")), http.StatusNoContent)
	if running() != 1 {
		t.Error("leaving a division stopped a timer of another division")
	}
	mustStatus(t, do(h, idemReq(http.MethodPost, "/api/v1/time-entries/stop", cookie, "")), http.StatusOK)
	f.addMember(t, f.tenant, div, member, "staff")
	f.exec(t, f.tenant, `INSERT INTO task_assignees (tenant_id, task_id, user_id, position, is_primary) VALUES ($1, $2, $3, 0, true)`, f.tenant, here.task, member)
	start(here.task)
	f.exec(t, f.tenant, `DELETE FROM division_members WHERE division_id = $1 AND user_id = $2`, div, member)
	active := do(h, req(http.MethodGet, "/api/v1/me/time-entries/active", cookie, ""))
	mustStatus(t, active, http.StatusOK)
	if strings.Contains(active.Body.String(), "Secret task") || !strings.Contains(active.Body.String(), `"started_at"`) {
		t.Errorf("active entry: %s", active.Body)
	}
	rw := do(h, idemReq(http.MethodPost, "/api/v1/time-entries/stop", cookie, ""))
	mustStatus(t, rw, http.StatusOK)
	if strings.Contains(rw.Body.String(), "Secret task") {
		t.Errorf("stopped entry shows the title: %s", rw.Body)
	}
}

func TestAuditLogHidesTitlesOfDraftsFromEveryoneButTheAuthor(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.documentHandler(t)
	div := f.seedDivision(t, f.tenant, "A")
	author := f.addUser(t, f.tenant, "author@example.test", "admin")
	cookies := map[string]string{"author": f.login(t, author), "other admin": f.cookie}
	create := func(title, status string) string {
		rw := do(h, idemReq(http.MethodPost, "/api/v1/knowledge", cookies["author"],
			`{"division_id":"`+div.String()+`","kind":"guide","title":"`+title+`","status":"`+status+`","shares":[]}`))
		mustStatus(t, rw, http.StatusCreated)
		return jsonOf[struct {
			ID string `json:"id"`
		}](t, rw.Body.Bytes()).ID
	}
	kept, deleted, published := create("Kept secret", "draft"), create("Deleted secret", "draft"), create("Early secret", "draft")
	create("Open title", "published")
	base := "/api/v1/knowledge/"
	version := func(id string) string { return f.dsVer(t, "knowledge_items", uuid.MustParse(id)) }
	mustStatus(t, do(h, withIfMatch(http.MethodDelete, base+deleted, cookies["author"], "", version(deleted))), http.StatusNoContent)
	mustStatus(t, do(h, withIfMatch(http.MethodPatch, base+published, cookies["author"], `{"title":"Final title","status":"published"}`, version(published))), http.StatusOK)

	log := func(who, query string) string {
		rw := do(h, req(http.MethodGet, "/api/v1/audit?limit=100"+query, cookies[who], ""))
		mustStatus(t, rw, http.StatusOK)
		return rw.Body.String()
	}
	for _, query := range []string{"", "&entity_type=knowledge_item", "&entity_type=knowledge_item&entity_id=" + kept, "&actor_id=" + author.String()} {
		if body := log("other admin", query); strings.Contains(body, "secret") {
			t.Errorf("audit log %q shows a draft title: %s", query, body)
		}
	}
	forOther, forAuthor := log("other admin", ""), log("author", "")
	if !strings.Contains(forOther, "Open title") || !strings.Contains(forOther, "Final title") {
		t.Error("the audit log lost titles of published items")
	}
	for _, title := range []string{"Kept secret", "Deleted secret", "Early secret", "Open title"} {
		if !strings.Contains(forAuthor, title) {
			t.Errorf("the author no longer sees %q", title)
		}
	}
	for _, e := range jsonOf[struct {
		Items []struct {
			ID string `json:"id"`
		} `json:"items"`
	}](t, []byte(forOther)).Items {
		rw := do(h, req(http.MethodGet, "/api/v1/audit/"+e.ID, cookies["other admin"], ""))
		mustStatus(t, rw, http.StatusOK)
		if strings.Contains(rw.Body.String(), "secret") {
			t.Errorf("audit event shows a draft title: %s", rw.Body)
		}
	}
}
