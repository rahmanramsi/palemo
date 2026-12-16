package server_test

import (
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
	"uuid"

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/server"
)

func TestWorkspaceTabsKeepOriginAreaOnRecordPagesAndRejectUnknownOrigins(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	ent := uuid.NewV7()

	origins := []string{"tasks", "division", "reviews", "workload", "overview", "overdue-tasks", "projects",
		"project-durations", "org", "users", "audit", "knowledge"}
	recordRoutes := []struct{ route, params string }{
		{"/_app/tasks/$taskId", `{"taskId":"` + ent.String() + `"}`},
		{"/_app/kpis/$kpiId", `{"kpiId":"` + ent.String() + `"}`},
		{"/_app/objectives/$objectiveId/", `{"objectiveId":"` + ent.String() + `"}`},
		{"/_app/projects/$projectId", `{"projectId":"` + ent.String() + `"}`},
		{"/_app/knowledge/$id/", `{"id":"` + ent.String() + `"}`},
		{"/_app/reviews/$reviewId", `{"reviewId":"` + ent.String() + `"}`},
	}
	version := 0
	for i, origin := range origins {
		var tabs []string
		for _, r := range recordRoutes {
			tabs = append(tabs, wtTab(uuid.NewV7(), r.route, r.params, `{"from":"`+origin+`"}`))
		}
		w := httptest.NewRecorder()
		h.ServeHTTP(w, withIfMatch(http.MethodPut, wtPath, f.cookie, wtState("null", tabs...), strconv.Itoa(version)))
		if w.Code != http.StatusOK {
			t.Fatalf("from=%s PUT = %d %s", origin, w.Code, w.Body)
		}
		b := wtDecode(t, w)
		for j, tab := range b.Tabs {
			if tab.Search["from"] != origin {
				t.Errorf("from=%s tab %d stored search = %v", origin, j, tab.Search)
			}
		}
		version = i + 1
	}

	ent2 := uuid.NewV7()
	rejected := map[string]struct{ body, field string }{
		"unknown origin on task": {wtState("null", wtTab(ent2, "/_app/tasks/$taskId", `{"taskId":"`+ent.String()+`"}`, `{"from":"secret"}`)),
			`"field":"tabs[0].search.from","code":"not_allowed"`},
		"origin not a string": {wtState("null", wtTab(ent2, "/_app/reviews/$reviewId", `{"reviewId":"`+ent.String()+`"}`, `{"from":1}`)),
			`"field":"tabs[0].search.from","code":"invalid_type"`},
		"origin on knowledge edit": {wtState("null", wtTab(ent2, "/_app/knowledge/$id/edit", `{"id":"`+ent.String()+`"}`, `{"from":"tasks"}`)),
			`"field":"tabs[0].search.from","code":"unknown_field"`},
		"retired my-work origin": {wtState("null", wtTab(ent2, "/_app/tasks/$taskId", `{"taskId":"`+ent.String()+`"}`, `{"from":"my-work"}`)),
			`"field":"tabs[0].search.from","code":"not_allowed"`},
		"origin on a list route": {wtState("null", wtTab(ent2, "/_app/reviews/", `{}`, `{"from":"tasks"}`)),
			`"field":"tabs[0].search.from","code":"unknown_field"`},
	}
	for name, c := range rejected {
		w := httptest.NewRecorder()
		h.ServeHTTP(w, withIfMatch(http.MethodPut, wtPath, f.cookie, c.body, strconv.Itoa(version)))
		if w.Code != http.StatusUnprocessableEntity || !strings.Contains(w.Body.String(), c.field) {
			t.Errorf("%s: PUT = %d %s; want 422 with %s", name, w.Code, w.Body, c.field)
		}
	}

	f.exec(t, f.tenant, `UPDATE user_workspace_tabs SET state = jsonb_set(state, '{tabs,0,search,from}', '"secret"')`)
	w := httptest.NewRecorder()
	h.ServeHTTP(w, req(http.MethodGet, wtPath, f.cookie, ""))
	if w.Code != http.StatusOK {
		t.Fatalf("GET = %d %s", w.Code, w.Body)
	}
	b := wtDecode(t, w)
	if len(b.Tabs) != len(recordRoutes) {
		t.Fatalf("GET returned %d tabs, want %d", len(b.Tabs), len(recordRoutes))
	}
	if _, kept := b.Tabs[0].Search["from"]; kept || b.Tabs[1].Search["from"] != origins[len(origins)-1] {
		t.Errorf("stored unknown origin must be dropped from search, others kept: %v / %v", b.Tabs[0].Search, b.Tabs[1].Search)
	}

	f.exec(t, f.tenant, `UPDATE user_workspace_tabs SET state = jsonb_set(jsonb_set(state, '{tabs,1,search,from}', '"my-work"'), '{tabs,2,route_id}', '"/_app/my-work"')`)
	w = httptest.NewRecorder()
	h.ServeHTTP(w, req(http.MethodGet, wtPath, f.cookie, ""))
	if w.Code != http.StatusOK {
		t.Fatalf("GET after stored my-work = %d %s", w.Code, w.Body)
	}
	b = wtDecode(t, w)
	if len(b.Tabs) != len(recordRoutes)-1 {
		t.Fatalf("stored /_app/my-work tab must be dropped: GET returned %d tabs, want %d", len(b.Tabs), len(recordRoutes)-1)
	}
	for _, tab := range b.Tabs {
		if tab.RouteID == "/_app/my-work" || tab.Search["from"] == "my-work" {
			t.Errorf("stored my-work survived: %+v", tab)
		}
	}
	if _, kept := b.Tabs[1].Search["from"]; kept || b.Tabs[2].Search["from"] != origins[len(origins)-1] {
		t.Errorf("stored my-work origin must be dropped from search, others kept: %v / %v", b.Tabs[1].Search, b.Tabs[2].Search)
	}
}
