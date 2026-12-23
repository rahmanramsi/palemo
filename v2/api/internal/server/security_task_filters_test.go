package server_test

import (
	"encoding/base64"
	"encoding/json/v2"
	"net/http"
	"net/url"
	"slices"
	"testing"
	"time"
	"uuid"

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/progress"
	"github.com/palemo/palemo/v2/api/internal/server"
)

type filterPage struct {
	Items []struct {
		ID    string `json:"id"`
		Title string `json:"title"`
	} `json:"items"`
	NextCursor *string `json:"next_cursor"`
}

func filterList(t *testing.T, h http.Handler, cookie, path, query string) filterPage {
	t.Helper()
	w := do(h, req(http.MethodGet, path+"?"+query, cookie, ""))
	if w.Code != http.StatusOK {
		t.Fatalf("GET %s?%s = %d %s", path, query, w.Code, w.Body)
	}
	var p filterPage
	if err := json.Unmarshal(w.Body.Bytes(), &p); err != nil {
		t.Fatal(err)
	}
	return p
}

func filterTitles(p filterPage) []string {
	out := make([]string, 0, len(p.Items))
	for _, it := range p.Items {
		out = append(out, it.Title)
	}
	return out
}

func walkTitles(t *testing.T, h http.Handler, cookie, query string) []string {
	t.Helper()
	var out []string
	cursor := ""
	for range 20 {
		q := query + "&limit=1"
		if cursor != "" {
			q += "&cursor=" + url.QueryEscape(cursor)
		}
		p := filterList(t, h, cookie, "/api/v1/tasks", q)
		out = append(out, filterTitles(p)...)
		if p.NextCursor == nil {
			return out
		}
		cursor = *p.NextCursor
	}
	t.Fatalf("pagination for %s did not end", query)
	return nil
}

func TestTaskListFiltersStayInsideTenantAndDivisionScope(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	divA, divB := f.seedDivision(t, f.tenant, "A"), f.seedDivision(t, f.tenant, "B")
	staff := f.addUser(t, f.tenant, "staff@example.test", "staff")
	f.seedTeam(t, f.tenant, divA, "Team A", staff)
	staffC := f.login(t, staff)

	other := f.db.SeedTenant(t, "Other")
	otherAdmin := f.addUser(t, other, "x@example.test", "admin")
	otherDiv := f.seedDivision(t, other, "Other A")
	foreign := f.seedTaskWork(t, other, otherDiv, otherAdmin, nil)
	hiddenB := f.seedTaskWork(t, f.tenant, divB, f.admin, nil)

	today := progress.DateOf(time.Now(), progress.Location).Format(time.DateOnly)
	mine := `"assignee_ids":["` + staff.String() + `"]`
	createTask(t, h, staffC, `{"division_id":"`+divA.String()+`","title":"Charlie open",`+mine+`}`)
	createTask(t, h, staffC, `{"division_id":"`+divA.String()+`","title":"alpha today","due_date":"`+today+`",`+mine+`}`)
	createTask(t, h, f.cookie, `{"division_id":"`+divA.String()+`","title":"Bravo nobody","assignee_ids":[]}`)

	scope := "division_id=" + divA.String()
	for _, q := range []string{"unassigned=true", "unassigned=true&sort=newest", "due=today", "due=none&sort=title", "sort=board&unassigned=true", "unassigned=true&due=today&open=true"} {
		wantStatus(t, do(h, req(http.MethodGet, "/api/v1/tasks?"+q, staffC, "")), http.StatusBadRequest)
		for _, it := range filterList(t, h, staffC, "/api/v1/tasks", scope+"&"+q).Items {
			if it.ID == hiddenB.task.String() || it.ID == foreign.task.String() {
				t.Fatalf("%s leaked task %s of another division or tenant", q, it.ID)
			}
		}
		for _, d := range []uuid.UUID{divA, divB} {
			for _, it := range filterList(t, h, f.cookie, "/api/v1/tasks", "division_id="+d.String()+"&"+q).Items {
				if it.ID == foreign.task.String() {
					t.Fatalf("admin %s leaked task of another tenant", q)
				}
			}
		}
	}
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/tasks?division_id="+divB.String()+"&unassigned=true", staffC, "")), http.StatusNotFound, httpx.CodeNotFound)
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/tasks?division_id="+otherDiv.String()+"&due=today&sort=title", f.cookie, "")), http.StatusNotFound, httpx.CodeNotFound)
	if p := filterList(t, h, staffC, "/api/v1/tasks", scope+"&project_id="+hiddenB.project.String()+"&open=true&sort=due"); len(p.Items) != 0 {
		t.Fatalf("project outside the caller's divisions = %v", filterTitles(p))
	}
	if p := filterList(t, h, f.cookie, "/api/v1/tasks", scope+"&project_id="+foreign.project.String()+"&unassigned=true"); len(p.Items) != 0 {
		t.Fatalf("project of another tenant = %v", filterTitles(p))
	}
	if p := filterList(t, h, staffC, "/api/v1/tasks", scope+"&assignee_id="+staff.String()+"&project_id="+hiddenB.project.String()); len(p.Items) != 0 {
		t.Fatalf("my tasks of an unreadable project = %v", filterTitles(p))
	}

	if got := filterTitles(filterList(t, h, staffC, "/api/v1/tasks", scope+"&unassigned=true")); !slices.Equal(got, []string{"Bravo nobody"}) {
		t.Fatalf("unassigned = %v", got)
	}
	if got := filterTitles(filterList(t, h, staffC, "/api/v1/tasks", scope+"&due=today")); !slices.Equal(got, []string{"alpha today"}) {
		t.Fatalf("due=today = %v", got)
	}
	if got := filterTitles(filterList(t, h, staffC, "/api/v1/tasks", scope+"&due=none&sort=title")); !slices.Equal(got, []string{"Bravo nobody", "Charlie open"}) {
		t.Fatalf("due=none sort=title = %v", got)
	}
	if got := walkTitles(t, h, staffC, scope+"&sort=title"); !slices.Equal(got, []string{"alpha today", "Bravo nobody", "Charlie open"}) {
		t.Fatalf("title pages = %v", got)
	}
	if got := walkTitles(t, h, staffC, scope+"&sort=newest"); !slices.Equal(got, []string{"Bravo nobody", "alpha today", "Charlie open"}) {
		t.Fatalf("newest pages = %v", got)
	}
	if got := walkTitles(t, h, staffC, scope+"&sort=due&open=true"); !slices.Equal(got, []string{"alpha today", "Charlie open", "Bravo nobody"}) {
		t.Fatalf("due pages = %v", got)
	}
	if got := filterTitles(filterList(t, h, staffC, "/api/v1/tasks", scope+"&sort=board&status=todo&unassigned=true&due=none")); !slices.Equal(got, []string{"Bravo nobody"}) {
		t.Fatalf("board lane filters = %v", got)
	}

	first := filterList(t, h, staffC, "/api/v1/tasks", scope+"&sort=title&limit=1")
	if first.NextCursor == nil {
		t.Fatal("no next cursor")
	}
	raw, err := base64.RawURLEncoding.DecodeString(*first.NextCursor)
	if err != nil {
		t.Fatal(err)
	}
	var wire map[string]any
	if err := json.Unmarshal(raw, &wire); err != nil {
		t.Fatal(err)
	}
	wire["i"] = hiddenB.task.String()
	forged, err := json.Marshal(wire)
	if err != nil {
		t.Fatal(err)
	}
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/tasks?"+scope+"&sort=title&limit=1&cursor="+base64.RawURLEncoding.EncodeToString(forged), staffC, "")),
		http.StatusBadRequest, httpx.CodeInvalidCursor)

	for _, q := range []string{
		"unassigned=true&assignee_id=" + staff.String(),
		"due=today&overdue=true",
		"sort=newest&overdue=true",
		"due=later",
		"sort=rank",
		"open=true&kpi_id=" + uuid.NewV7().String(),
	} {
		wantStatus(t, do(h, req(http.MethodGet, "/api/v1/tasks?"+scope+"&"+q, staffC, "")), http.StatusBadRequest)
	}
}
