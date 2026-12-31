package server_test

import (
	"bytes"
	"encoding/json/v2"
	"fmt"
	"log/slog"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"testing"
	"uuid"

	"github.com/palemo/palemo/api/internal/api/handlers"
	"github.com/palemo/palemo/api/internal/platform/ratelimit"
	"github.com/palemo/palemo/api/internal/server"
)

type searchHit struct {
	ID       string `json:"id"`
	Key      string `json:"key"`
	Title    string `json:"title"`
	Name     string `json:"name"`
	Status   string `json:"status"`
	Year     int    `json:"year"`
	Division *struct {
		ID string `json:"id"`
	} `json:"division"`
}

type searchBody struct {
	Tasks     []searchHit `json:"tasks"`
	Projects  []searchHit `json:"projects"`
	Kpis      []searchHit `json:"kpis"`
	People    []searchHit `json:"people"`
	Knowledge []searchHit `json:"knowledge"`
}

func hitIDs(hits []searchHit) []string {
	out := []string{}
	for _, h := range hits {
		out = append(out, h.ID)
	}
	slices.Sort(out)
	return out
}

func searchFor(t *testing.T, h http.Handler, cookie, text string) searchBody {
	t.Helper()
	w := do(h, req(http.MethodGet, "/api/v1/search?q="+url.QueryEscape(text), cookie, ""))
	mustStatus(t, w, http.StatusOK)
	if strings.Contains(w.Body.String(), "@example.test") {
		t.Fatalf("search returned an email address: %s", w.Body)
	}
	for _, kind := range []string{"tasks", "projects", "kpis", "people", "knowledge"} {
		if !strings.Contains(w.Body.String(), `"`+kind+`":[`) {
			t.Fatalf("%s is missing: %s", kind, w.Body)
		}
	}
	var b searchBody
	if err := json.Unmarshal(w.Body.Bytes(), &b); err != nil {
		t.Fatal(err)
	}
	return b
}

func wantHits(t *testing.T, what string, got []searchHit, want ...uuid.UUID) {
	t.Helper()
	ids := []string{}
	for _, id := range want {
		ids = append(ids, id.String())
	}
	slices.Sort(ids)
	if !slices.Equal(hitIDs(got), ids) {
		t.Errorf("%s = %v, want %v", what, hitIDs(got), ids)
	}
}

func (f *fixture) seedSearchDivision(t *testing.T, tenant uuid.UUID, name string, by uuid.UUID) (uuid.UUID, taskSeed) {
	t.Helper()
	div := f.seedDivision(t, tenant, name)
	s := f.seedTaskWork(t, tenant, div, by, nil)
	f.exec(t, tenant, `UPDATE tasks SET title = 'Zebra stripes report' WHERE id = $1`, s.task)
	f.exec(t, tenant, `UPDATE projects SET name = 'Zebra crossing' WHERE id = $1`, s.project)
	f.exec(t, tenant, `UPDATE kpis SET name = 'Zebra count' WHERE id = $1`, s.kpi)
	return div, s
}

func TestSearchReturnsOnlyWhatTheCallerMayRead(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	divA, a := f.seedSearchDivision(t, f.tenant, "A", f.admin)
	divB, b := f.seedSearchDivision(t, f.tenant, "B", f.admin)
	divOld, _ := f.seedSearchDivision(t, f.tenant, "Old", f.admin)
	f.exec(t, f.tenant, `UPDATE divisions SET archived_at = now() WHERE id = $1`, divOld)
	other := f.db.SeedTenant(t, "Other")
	otherAdmin := f.addUser(t, other, "zebra@other.test", "admin")
	f.exec(t, other, `UPDATE users SET display_name = 'Zebra Foreign' WHERE id = $1`, otherAdmin)
	_, foreign := f.seedSearchDivision(t, other, "Foreign", otherAdmin)

	person := func(email, name string, div uuid.UUID, role string) uuid.UUID {
		id := f.addUser(t, f.tenant, email, "")
		f.exec(t, f.tenant, `UPDATE users SET display_name = $2 WHERE id = $1`, id, name)
		if div != uuid.Nil() {
			f.addMember(t, f.tenant, div, id, role)
		}
		return id
	}
	staffA, zebraA := person("staff-a@example.test", "Staff A", divA, "staff"), person("za@example.test", "Zebra Ana", divA, "staff")
	supB, zebraB := person("sup-b@example.test", "Sup B", divB, "supervisor"), person("zb@example.test", "Zebra Budi", divB, "staff")
	loner := person("loner@example.test", "Loner", uuid.Nil(), "")
	manager := f.addUser(t, f.tenant, "manager@example.test", "manager")

	docA, docB := f.seedKnowledge(t, f.tenant, divA, zebraA, "Zebra guide A"), f.seedKnowledge(t, f.tenant, divB, zebraB, "Zebra guide B")
	draftA := f.seedKnowledge(t, f.tenant, divA, zebraA, "Zebra draft A")
	sharedB, sharedDraftB := f.seedKnowledge(t, f.tenant, divB, zebraB, "Zebra shared B"), f.seedKnowledge(t, f.tenant, divB, zebraB, "Zebra shared draft B")
	f.exec(t, f.tenant, `UPDATE knowledge_items SET status = 'draft', published_at = NULL WHERE id = ANY($1::uuid[])`, []uuid.UUID{draftA, sharedDraftB})
	f.shareKnowledge(t, f.tenant, sharedB, &divA, nil)
	f.shareKnowledge(t, f.tenant, sharedDraftB, &divA, nil)

	got := searchFor(t, h, f.login(t, staffA), "zeBRA")
	wantHits(t, "staff tasks", got.Tasks, a.task)
	wantHits(t, "staff projects", got.Projects, a.project)
	wantHits(t, "staff KPIs", got.Kpis, a.kpi)
	wantHits(t, "staff people", got.People, zebraA)
	wantHits(t, "staff knowledge", got.Knowledge, docA, sharedB)
	if got.Tasks[0].Division == nil || got.Tasks[0].Division.ID != divA.String() || got.People[0].Division == nil || got.Kpis[0].Year == 0 {
		t.Errorf("fields = %+v", got)
	}

	wantHits(t, "author knowledge", searchFor(t, h, f.login(t, zebraA), "zebra").Knowledge, docA, draftA, sharedB)

	got = searchFor(t, h, f.login(t, supB), "zebra")
	wantHits(t, "supervisor of B tasks", got.Tasks, b.task)
	wantHits(t, "supervisor of B projects", got.Projects, b.project)
	wantHits(t, "supervisor of B KPIs", got.Kpis, b.kpi)
	wantHits(t, "supervisor of B people", got.People, zebraB)
	wantHits(t, "supervisor of B knowledge", got.Knowledge, docB, sharedB)

	for name, cookie := range map[string]string{"manager": f.login(t, manager), "admin": f.cookie} {
		got = searchFor(t, h, cookie, "zebra")
		wantHits(t, name+" tasks", got.Tasks, a.task, b.task)
		wantHits(t, name+" projects", got.Projects, a.project, b.project)
		wantHits(t, name+" KPIs", got.Kpis, a.kpi, b.kpi)
		wantHits(t, name+" people", got.People, zebraA, zebraB)
		wantHits(t, name+" knowledge", got.Knowledge, docA, docB, sharedB)
	}

	got = searchFor(t, h, f.login(t, loner), "zebra")
	if len(got.Tasks)+len(got.Projects)+len(got.Kpis)+len(got.People)+len(got.Knowledge) != 0 {
		t.Errorf("a caller without a division found %+v", got)
	}
	got = searchFor(t, h, f.loginIn(t, other, otherAdmin), "zebra")
	wantHits(t, "foreign tasks", got.Tasks, foreign.task)
	wantHits(t, "foreign people", got.People, otherAdmin)
	if len(got.Knowledge) != 0 {
		t.Errorf("foreign knowledge = %v", hitIDs(got.Knowledge))
	}
}

func TestSearchTaskKeyAndSubtasks(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	div, s := f.seedSearchDivision(t, f.tenant, "A", f.admin)
	f.exec(t, f.tenant, `UPDATE divisions SET task_prefix = 'PMS' WHERE id = $1`, div)
	f.exec(t, f.tenant, `UPDATE tasks SET number = 12 WHERE id = $1`, s.task)
	f.exec(t, f.tenant, `INSERT INTO tasks (tenant_id, division_id, project_id, title, created_by, number, parent_task_id) VALUES ($1, $2, $3, 'Zebra child', $4, 13, $5)`,
		f.tenant, div, s.project, f.admin, s.task)
	got := searchFor(t, h, f.cookie, " pms-12 ")
	wantHits(t, "by key", got.Tasks, s.task)
	if len(got.Tasks) == 1 && got.Tasks[0].Key != "PMS-12" {
		t.Errorf("key = %q", got.Tasks[0].Key)
	}
	wantHits(t, "by sub-task key", searchFor(t, h, f.cookie, "PMS-13").Tasks)
	wantHits(t, "by words", searchFor(t, h, f.cookie, "zebra rep").Tasks, s.task)
	staffB := f.addUser(t, f.tenant, "b@example.test", "staff")
	f.addMember(t, f.tenant, f.seedDivision(t, f.tenant, "B"), staffB, "staff")
	wantHits(t, "key of another division", searchFor(t, h, f.login(t, staffB), "PMS-12").Tasks)
}

func TestSearchLimits(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	limiter := ratelimit.New(ratelimit.Options{})
	h := f.handler(t, handlers.New(f.deps()), server.Options{Limiter: limiter})
	div, s := f.seedSearchDivision(t, f.tenant, "A", f.admin)
	for i := range 7 {
		f.exec(t, f.tenant, `INSERT INTO tasks (tenant_id, division_id, title, status, completed_at, created_by, number) VALUES ($1, $2, $3, 'done', now(), $4, $5)`,
			f.tenant, div, fmt.Sprintf("Zebra %d", i), f.admin, 100+i)
		f.exec(t, f.tenant, `INSERT INTO projects (tenant_id, division_id, name, start_date, finish_date, created_by) VALUES ($1, $2, $3, current_date, current_date, $4)`,
			f.tenant, div, fmt.Sprintf("Zebra %d", i), f.admin)
	}
	got := searchFor(t, h, f.cookie, "zebra")
	if len(got.Tasks) != 5 || len(got.Projects) != 5 || got.Tasks[0].ID != s.task.String() {
		t.Errorf("tasks %d, projects %d, first task %s; want 5, 5 and the open task", len(got.Tasks), len(got.Projects), got.Tasks[0].ID)
	}
	for _, bad := range []string{"", "a", "  a  ", strings.Repeat("a", 101), "a\x00b"} {
		w := do(h, req(http.MethodGet, "/api/v1/search?q="+url.QueryEscape(bad), f.cookie, ""))
		problemOf(t, w, http.StatusBadRequest, "invalid_parameter")
	}
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/search", f.cookie, "")), http.StatusBadRequest, "invalid_parameter")
	for _, odd := range []string{"%%", "__", `\\`, "'; --", "🦓🦓", strings.Repeat("é", 100), "a & | !", `"open`} {
		searchFor(t, h, f.cookie, odd)
	}
	if w := do(h, req(http.MethodGet, "/api/v1/search?q=zebra", "", "")); w.Code != http.StatusUnauthorized {
		t.Errorf("without a session = %d", w.Code)
	}
	limited := false
	for range ratelimit.Search.Quota + 1 {
		if do(h, req(http.MethodGet, "/api/v1/search?q=zz", f.cookie, "")).Code == http.StatusTooManyRequests {
			limited = true
			break
		}
	}
	if !limited {
		t.Error("search is not rate limited")
	}
}

func TestSearchKnowledgeFindsOwnItemsBehindACommonWord(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	divA, divB := f.seedDivision(t, f.tenant, "A"), f.seedDivision(t, f.tenant, "B")
	staffA := f.addUser(t, f.tenant, "a@example.test", "")
	f.addMember(t, f.tenant, divA, staffA, "staff")
	f.exec(t, f.tenant, `INSERT INTO knowledge_items (tenant_id, division_id, author_id, kind, title, document_text)
		SELECT $1, $2, $3, 'guide', 'Note ' || n, 'quagga' FROM generate_series(1, 5001) n`, f.tenant, divB, f.admin)
	withWord := func(div, author uuid.UUID, title string) uuid.UUID {
		id := f.seedKnowledge(t, f.tenant, div, author, title)
		f.exec(t, f.tenant, `UPDATE knowledge_items SET document_text = 'quagga' WHERE id = $1`, id)
		return id
	}
	own, titled := withWord(divA, f.admin, "Own"), f.seedKnowledge(t, f.tenant, divA, f.admin, "Quagga title")
	shared, hidden := withWord(divB, f.admin, "Shared"), withWord(divA, f.admin, "Draft of another")
	sharedDraft := withWord(divB, f.admin, "Shared draft")
	f.shareKnowledge(t, f.tenant, shared, &divA, nil)
	f.shareKnowledge(t, f.tenant, sharedDraft, &divA, nil)
	f.exec(t, f.tenant, `UPDATE knowledge_items SET status = 'draft', published_at = NULL WHERE id = ANY($1::uuid[])`, []uuid.UUID{hidden, sharedDraft})
	other := f.db.SeedTenant(t, "Other")
	otherDiv, otherAdmin := f.seedDivision(t, other, "Foreign"), f.addUser(t, other, "x@other.test", "admin")
	f.seedKnowledge(t, other, otherDiv, otherAdmin, "Quagga foreign")

	got := searchFor(t, h, f.login(t, staffA), "quagga").Knowledge
	wantHits(t, "knowledge", got, own, titled, shared)
	if got[0].ID != titled.String() {
		t.Errorf("first = %s, want the title match", got[0].Title)
	}
}

func TestSearchTextIsNotLogged(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	var log bytes.Buffer
	deps := f.deps()
	deps.Logger = slog.New(slog.NewTextHandler(&log, &slog.HandlerOptions{Level: slog.LevelDebug}))
	h, err := server.NewHandler(server.Options{Logger: deps.Logger, DB: f.db.App, MaxBodyBytes: maxBody, API: handlers.New(deps),
		Sessions: f.sess, Idempotency: deps.Idempotency})
	if err != nil {
		t.Fatal(err)
	}
	searchFor(t, h, f.cookie, "confidentialword")
	do(h, req(http.MethodGet, "/api/v1/search?q=confidentialword%00", f.cookie, ""))
	if !strings.Contains(log.String(), "/api/v1/search") {
		t.Fatalf("the request was not logged at all: %s", log.String())
	}
	if strings.Contains(log.String(), "confidentialword") {
		t.Errorf("the search text is in the log: %s", log.String())
	}
}
