package server_test

import (
	"context"
	"encoding/json/v2"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
	"uuid"

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/server"
)

// Workspace tabs (WT-6) core security tests: the scope is the session's
// (tenant, user) and never the request; If-Match is required (428/412); the
// route/params/search allowlist and the 8-tab limit are enforced with 422.

const wtPath = "/api/v1/me/workspace-tabs"

type wtBody struct {
	Tabs []struct {
		ID      string            `json:"id"`
		RouteID string            `json:"route_id"`
		Params  map[string]string `json:"params"`
		Search  map[string]any    `json:"search"`
		Pinned  bool              `json:"pinned"`
	} `json:"tabs"`
	ActiveTabID *string `json:"active_tab_id"`
	Limit       int     `json:"limit"`
	Version     int     `json:"version"`
}

func wtDecode(t *testing.T, w *httptest.ResponseRecorder) wtBody {
	t.Helper()
	var b wtBody
	if err := json.Unmarshal(w.Body.Bytes(), &b); err != nil {
		t.Fatalf("body: %v (%s)", err, w.Body)
	}
	return b
}

func (f *fixture) loginIn(t *testing.T, tenant, user uuid.UUID) string {
	t.Helper()
	setCookie, err := f.sess.Login(context.Background(), httptest.NewRequest(http.MethodPost, "/", nil), tenant, user)
	if err != nil {
		t.Fatal(err)
	}
	c, err := http.ParseSetCookie(setCookie)
	if err != nil {
		t.Fatal(err)
	}
	return c.Name + "=" + c.Value
}

func wtTab(id uuid.UUID, route, params, search string) string {
	return fmt.Sprintf(`{"id":%q,"route_id":%q,"params":%s,"search":%s,"pinned":false}`, id.String(), route, params, search)
}

func wtState(active string, tabs ...string) string {
	return `{"tabs":[` + strings.Join(tabs, ",") + `],"active_tab_id":` + active + `}`
}

func TestWorkspaceTabsScopedToSessionUser(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})

	// Empty singleton before the first write: 200, version 0, ETag "0".
	w := httptest.NewRecorder()
	h.ServeHTTP(w, req(http.MethodGet, wtPath, f.cookie, ""))
	if w.Code != http.StatusOK || w.Header().Get("ETag") != `"0"` {
		t.Fatalf("initial GET = %d etag %q %s", w.Code, w.Header().Get("ETag"), w.Body)
	}
	if b := wtDecode(t, w); len(b.Tabs) != 0 || b.ActiveTabID != nil || b.Limit != 8 || b.Version != 0 {
		t.Fatalf("initial body = %+v", b)
	}

	// Admin of tenant A writes one tab.
	tab, proj := uuid.NewV7(), uuid.NewV7()
	body := wtState(`"`+tab.String()+`"`, wtTab(tab, "/_app/projects/$projectId", `{"projectId":"`+proj.String()+`"}`, `{"new":"task","limit":50}`))
	w = httptest.NewRecorder()
	h.ServeHTTP(w, withIfMatch(http.MethodPut, wtPath, f.cookie, body, "0"))
	if w.Code != http.StatusOK || w.Header().Get("ETag") != `"1"` {
		t.Fatalf("first PUT = %d etag %q %s", w.Code, w.Header().Get("ETag"), w.Body)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE entity_type = 'user'`); n != 0 {
		t.Fatalf("workspace tabs must not be audited (WT-6); got %d audit rows", n)
	}

	// Another user of the same tenant and a user of another tenant see only
	// their own (empty) state and their writes never touch A's row.
	staff := f.addUser(t, f.tenant, "staff@example.test", "staff")
	other := f.db.SeedTenant(t, "Other")
	otherAdmin := f.addUser(t, other, "admin@other.test", "admin")
	for _, c := range []string{f.login(t, staff), f.loginIn(t, other, otherAdmin)} {
		w = httptest.NewRecorder()
		h.ServeHTTP(w, req(http.MethodGet, wtPath, c, ""))
		if b := wtDecode(t, w); w.Code != http.StatusOK || len(b.Tabs) != 0 || b.Version != 0 {
			t.Fatalf("other user GET = %d %s (must not see A's tabs)", w.Code, w.Body)
		}
		// A's current version "1" is stale for them (their row does not exist).
		w = httptest.NewRecorder()
		h.ServeHTTP(w, withIfMatch(http.MethodPut, wtPath, c, wtState("null"), "1"))
		if w.Code != http.StatusPreconditionFailed {
			t.Fatalf("other user PUT If-Match 1 = %d %s; want 412", w.Code, w.Body)
		}
		w = httptest.NewRecorder()
		h.ServeHTTP(w, withIfMatch(http.MethodPut, wtPath, c, wtState("null"), "0"))
		if w.Code != http.StatusOK {
			t.Fatalf("other user own first PUT = %d %s", w.Code, w.Body)
		}
	}
	// Identity members in the body are unknown fields (scope is never client-supplied).
	for _, extra := range []string{`"user_id":"` + staff.String() + `"`, `"tenant_id":"` + other.String() + `"`} {
		w = httptest.NewRecorder()
		h.ServeHTTP(w, withIfMatch(http.MethodPut, wtPath, f.cookie, `{"tabs":[],"active_tab_id":null,`+extra+`}`, "1"))
		if w.Code != http.StatusUnprocessableEntity {
			t.Fatalf("PUT with %s = %d %s; want 422", extra, w.Code, w.Body)
		}
	}

	// A still has exactly its own tab, version 1.
	w = httptest.NewRecorder()
	h.ServeHTTP(w, req(http.MethodGet, wtPath, f.cookie, ""))
	b := wtDecode(t, w)
	if w.Code != http.StatusOK || w.Header().Get("ETag") != `"1"` || len(b.Tabs) != 1 || b.Tabs[0].Params["projectId"] != proj.String() ||
		b.ActiveTabID == nil || *b.ActiveTabID != tab.String() {
		t.Fatalf("A GET = %d %s", w.Code, w.Body)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM user_workspace_tabs`); n != 2 {
		t.Fatalf("tenant A rows = %d; want 2 (admin, staff)", n)
	}
	if n := f.countRows(t, other, `SELECT count(*) FROM user_workspace_tabs`); n != 1 {
		t.Fatalf("tenant B rows = %d; want 1", n)
	}
}

func TestWorkspaceTabsPreconditions(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})

	// Missing If-Match → 428.
	w := httptest.NewRecorder()
	h.ServeHTTP(w, req(http.MethodPut, wtPath, f.cookie, wtState("null")))
	if w.Code != http.StatusPreconditionRequired {
		t.Fatalf("no If-Match = %d %s; want 428", w.Code, w.Body)
	}
	// Malformed If-Match → 400.
	r := req(http.MethodPut, wtPath, f.cookie, wtState("null"))
	r.Header.Set("If-Match", "*")
	w = httptest.NewRecorder()
	h.ServeHTTP(w, r)
	if w.Code != http.StatusBadRequest {
		t.Fatalf("If-Match * = %d %s; want 400", w.Code, w.Body)
	}
	// First write needs "0"; any other version is stale.
	w = httptest.NewRecorder()
	h.ServeHTTP(w, withIfMatch(http.MethodPut, wtPath, f.cookie, wtState("null"), "1"))
	if w.Code != http.StatusPreconditionFailed {
		t.Fatalf("first PUT If-Match 1 = %d %s; want 412", w.Code, w.Body)
	}
	for i, want := range []string{"0", "1"} {
		w = httptest.NewRecorder()
		h.ServeHTTP(w, withIfMatch(http.MethodPut, wtPath, f.cookie, wtState("null"), want))
		if w.Code != http.StatusOK || w.Header().Get("ETag") != fmt.Sprintf(`"%d"`, i+1) {
			t.Fatalf("PUT If-Match %s = %d etag %q %s", want, w.Code, w.Header().Get("ETag"), w.Body)
		}
	}
	// Stale (a second window still holding "1", or "0" once the row exists) → 412.
	for _, stale := range []string{"0", "1"} {
		w = httptest.NewRecorder()
		h.ServeHTTP(w, withIfMatch(http.MethodPut, wtPath, f.cookie, wtState("null"), stale))
		if w.Code != http.StatusPreconditionFailed {
			t.Fatalf("stale If-Match %s = %d %s; want 412", stale, w.Code, w.Body)
		}
	}
}

func TestWorkspaceTabsValidation(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	id, ent := uuid.NewV7(), uuid.NewV7()

	tabs9 := make([]string, 9)
	for i := range tabs9 {
		tabs9[i] = wtTab(uuid.NewV7(), "/_app/", `{}`, `{}`)
	}
	cases := map[string]string{
		"9 tabs":                wtState("null", tabs9...),
		"route not allowed":     wtState("null", wtTab(id, "/login", `{}`, `{}`)),
		"route outside app":     wtState("null", wtTab(id, "/onboarding/workspace", `{}`, `{}`)),
		"unknown param":         wtState("null", wtTab(id, "/_app/tasks/$taskId", `{"taskId":"`+ent.String()+`","x":"`+ent.String()+`"}`, `{}`)),
		"missing param":         wtState("null", wtTab(id, "/_app/tasks/$taskId", `{}`, `{}`)),
		"param on static route": wtState("null", wtTab(id, "/_app/", `{"taskId":"`+ent.String()+`"}`, `{}`)),
		"param not uuid":        wtState("null", wtTab(id, "/_app/tasks/$taskId", `{"taskId":"../users"}`, `{}`)),
		"free-text search q":    wtState("null", wtTab(id, "/_app/projects/", `{}`, `{"q":"Budi salary"}`)),
		"division q not stored": wtState("null", wtTab(id, "/_app/division/", `{}`, `{"q":"Finance"}`)),
		"catch-all route":       wtState("null", wtTab(id, "/_app/$", `{}`, `{}`)),
		"task edit enum":        wtState("null", wtTab(id, "/_app/tasks/$taskId", `{"taskId":"`+ent.String()+`"}`, `{"edit":"project"}`)),
		"template missing id":   wtState("null", wtTab(id, "/_app/projects/templates/$templateId/edit", `{}`, `{}`)),
		"search enum":           wtState("null", wtTab(id, "/_app/projects/", `{}`, `{"status":"secret"}`)),
		"search uuid":           wtState("null", wtTab(id, "/_app/projects/", `{}`, `{"division_id":"nope"}`)),
		"search limit range":    wtState("null", wtTab(id, "/_app/projects/", `{}`, `{"limit":1000}`)),
		"search object value":   wtState("null", wtTab(id, "/_app/projects/", `{}`, `{"status":{"a":1}}`)),
		"search date":           wtState("null", wtTab(id, "/_app/audit", `{}`, `{"from":"2026-13-40"}`)),
		"search cursor":         wtState("null", wtTab(id, "/_app/audit", `{}`, `{"cursor":"<script>"}`)),
		"duplicate tab id":      wtState("null", wtTab(id, "/_app/", `{}`, `{}`), wtTab(id, "/_app/users", `{}`, `{}`)),
		"active not in tabs":    wtState(`"`+ent.String()+`"`, wtTab(id, "/_app/", `{}`, `{}`)),
		"tab id not uuid":       `{"tabs":[{"id":"x","route_id":"/_app/","params":{},"search":{},"pinned":false}],"active_tab_id":null}`,
		"unknown tab member":    `{"tabs":[{"id":"` + id.String() + `","route_id":"/_app/","params":{},"search":{},"pinned":false,"title":"Budi"}],"active_tab_id":null}`,
		"active missing":        `{"tabs":[]}`,
	}
	wantField := map[string]string{
		"9 tabs":                `"field":"tabs","code":"too_many"`,
		"route not allowed":     `"field":"tabs[0].route_id"`,
		"route outside app":     `"field":"tabs[0].route_id"`,
		"unknown param":         `"field":"tabs[0].params.x"`,
		"missing param":         `"field":"tabs[0].params.taskId","code":"required"`,
		"param on static route": `"field":"tabs[0].params.taskId","code":"unknown_field"`,
		"param not uuid":        `tabs[0].params`,
		"free-text search q":    `"field":"tabs[0].search.q","code":"unknown_field"`,
		"division q not stored": `"field":"tabs[0].search.q","code":"unknown_field"`,
		"catch-all route":       `"field":"tabs[0].route_id"`,
		"task edit enum":        `"field":"tabs[0].search.edit","code":"not_allowed"`,
		"template missing id":   `"field":"tabs[0].params.templateId","code":"required"`,
		"search enum":           `"field":"tabs[0].search.status","code":"not_allowed"`,
		"search uuid":           `"field":"tabs[0].search.division_id","code":"invalid_format"`,
		"search limit range":    `"field":"tabs[0].search.limit","code":"out_of_range"`,
		"search object value":   `"field":"tabs[0].search.status","code":"invalid_type"`,
		"search date":           `"field":"tabs[0].search.from","code":"invalid_format"`,
		"search cursor":         `"field":"tabs[0].search.cursor","code":"invalid_format"`,
		"duplicate tab id":      `"field":"tabs[1].id","code":"not_allowed"`,
		"active not in tabs":    `"field":"active_tab_id","code":"not_allowed"`,
		"tab id not uuid":       `tabs[0].id`,
		"unknown tab member":    `tabs[0].title`,
		"active missing":        `"field":"active_tab_id","code":"required"`,
	}
	for name, body := range cases {
		w := httptest.NewRecorder()
		h.ServeHTTP(w, withIfMatch(http.MethodPut, wtPath, f.cookie, body, "0"))
		if w.Code != http.StatusUnprocessableEntity || !strings.Contains(w.Body.String(), wantField[name]) || wantField[name] == "" {
			t.Errorf("%s: PUT = %d %s; want 422 with %s", name, w.Code, w.Body, wantField[name])
		}
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM user_workspace_tabs`); n != 0 {
		t.Fatalf("rejected PUTs wrote %d rows", n)
	}

	// Body over the limit → 413 (the global JSON body limit; 64 KiB in production).
	w := httptest.NewRecorder()
	h.ServeHTTP(w, withIfMatch(http.MethodPut, wtPath, f.cookie, `{"tabs":[],"active_tab_id":null,"x":"`+strings.Repeat("a", maxBody)+`"}`, "0"))
	if w.Code != http.StatusRequestEntityTooLarge {
		t.Fatalf("oversized PUT = %d; want 413", w.Code)
	}

	// The full 8 tabs with every value form are accepted and returned as sent.
	tabs8 := []string{
		wtTab(uuid.NewV7(), "/_app/", `{}`, `{}`),
		wtTab(uuid.NewV7(), "/_app/my-work", `{}`, `{"due":"week","division_id":"`+ent.String()+`"}`),
		wtTab(uuid.NewV7(), "/_app/workload", `{}`, `{"week":"2026-W50"}`),
		wtTab(uuid.NewV7(), "/_app/overview/", `{}`, `{"year":2026}`),
		wtTab(uuid.NewV7(), "/_app/users", `{}`, `{"ecopa_linked":true,"role":"staff","cursor":"eyJ2IjoxfQ","limit":10}`),
		wtTab(uuid.NewV7(), "/_app/audit", `{}`, `{"entity_type":"task","from":"2026-12-01","to":"2026-12-12"}`),
		wtTab(uuid.NewV7(), "/_app/objectives/$objectiveId/kpis/$kpiId/edit", `{"objectiveId":"`+ent.String()+`","kpiId":"`+id.String()+`"}`, `{}`),
		wtTab(id, "/_app/knowledge/$id/", `{"id":"`+ent.String()+`"}`, `{}`),
	}
	w = httptest.NewRecorder()
	h.ServeHTTP(w, withIfMatch(http.MethodPut, wtPath, f.cookie, wtState(`"`+id.String()+`"`, tabs8...), "0"))
	if w.Code != http.StatusOK {
		t.Fatalf("8 tabs PUT = %d %s", w.Code, w.Body)
	}
	b := wtDecode(t, w)
	if len(b.Tabs) != 8 || b.Tabs[3].Search["year"] != float64(2026) || b.Tabs[4].Search["ecopa_linked"] != true || b.Version != 1 {
		t.Fatalf("8 tabs body = %s", w.Body)
	}
	// Route ids added for the IA changes (and the legacy /_app/platform/ecopa) are accepted
	// with their params and search keys.
	tabsIA := []string{
		wtTab(uuid.NewV7(), "/_app/settings", `{}`, `{}`),
		wtTab(uuid.NewV7(), "/_app/org/settings", `{}`, `{}`),
		wtTab(uuid.NewV7(), "/_app/platform/ecopa/sync", `{}`, `{"cursor":"eyJ2IjoxfQ","limit":20}`),
		wtTab(uuid.NewV7(), "/_app/projects/templates/$templateId/", `{"templateId":"`+ent.String()+`"}`, `{"tasks":"all"}`),
		wtTab(uuid.NewV7(), "/_app/projects/$projectId_/edit", `{"projectId":"`+ent.String()+`"}`, `{}`),
		wtTab(uuid.NewV7(), "/_app/tasks/$taskId", `{"taskId":"`+ent.String()+`"}`, `{"edit":"planning"}`),
		wtTab(uuid.NewV7(), "/_app/division/members", `{}`, `{"division":"`+ent.String()+`","year":2026,"about":"mission"}`),
		wtTab(uuid.NewV7(), "/_app/platform/ecopa", `{}`, `{}`),
	}
	w = httptest.NewRecorder()
	h.ServeHTTP(w, withIfMatch(http.MethodPut, wtPath, f.cookie, wtState("null", tabsIA...), "1"))
	if w.Code != http.StatusOK {
		t.Fatalf("IA tabs PUT = %d %s", w.Code, w.Body)
	}
	version := wtDecode(t, w).Version
	for _, tc := range []struct{ route, params, search string }{
		{"/_app/platform/ecopa/", `{}`, `{}`},
		{"/_app/projects/templates/$templateId/edit", `{"templateId":"` + ent.String() + `"}`, `{}`},
		{"/_app/overview/", `{}`, `{"cursor":"eyJ2IjoxfQ","limit":50,"year":2026}`},
		{"/_app/division/", `{}`, `{"year":2026,"about":"edit","risk":"late","mission":"` + ent.String() + `","rename":"division","supervisors":"edit"}`},
		{"/_app/org/divisions/$divisionId/", `{"divisionId":"` + ent.String() + `"}`, `{"supervisors":"edit","about":"mission","rename":"division"}`},
		{"/_app/objectives/$objectiveId/", `{"objectiveId":"` + ent.String() + `"}`, `{"kpis":"all"}`},
		{"/_app/projects/$projectId", `{"projectId":"` + ent.String() + `"}`, `{"tasks":"all"}`},
	} {
		w = httptest.NewRecorder()
		h.ServeHTTP(w, withIfMatch(http.MethodPut, wtPath, f.cookie, wtState("null", wtTab(uuid.NewV7(), tc.route, tc.params, tc.search)), strconv.Itoa(int(version))))
		if w.Code != http.StatusOK {
			t.Fatalf("%s PUT = %d %s", tc.route, w.Code, w.Body)
		}
		version = wtDecode(t, w).Version
	}
}
