package server_test

import (
	"encoding/base64"
	"encoding/json/v2"
	"net/http"
	"net/url"
	"slices"
	"testing"

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/server"
)

func sortedTitles(p filterPage) []string {
	return sortedOf(filterTitles(p))
}

func TestTaskListFollowedIsTheCallersActiveFollows(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	divA, divB := f.seedDivision(t, f.tenant, "A"), f.seedDivision(t, f.tenant, "B")
	staff := f.addUser(t, f.tenant, "staff@example.test", "staff")
	peer := f.addUser(t, f.tenant, "peer@example.test", "staff")
	f.seedTeam(t, f.tenant, divA, "Team A", staff, peer)
	staffC, peerC := f.login(t, staff), f.login(t, peer)

	other := f.db.SeedTenant(t, "Other")
	otherAdmin := f.addUser(t, other, "x@example.test", "admin")
	otherDiv := f.seedDivision(t, other, "Other A")
	foreign := f.seedTaskWork(t, other, otherDiv, otherAdmin, nil)
	hiddenB := f.seedTaskWork(t, f.tenant, divB, f.admin, nil)

	div := `"division_id":"` + divA.String() + `"`
	pic := `"assignee_ids":["` + staff.String() + `"]`
	alpha := createTask(t, h, staffC, `{`+div+`,"title":"Alpha mine",`+pic+`}`)
	createTask(t, h, f.cookie, `{`+div+`,"title":"Bravo pic",`+pic+`}`)
	createTask(t, h, f.cookie, `{`+div+`,"title":"Charlie other","assignee_ids":[]}`)
	delta := createTask(t, h, f.cookie, `{`+div+`,"title":"Delta muted",`+pic+`}`)
	echo := createTask(t, h, f.cookie, `{`+div+`,"title":"Echo manual","assignee_ids":[]}`)
	createTask(t, h, peerC, `{`+div+`,"title":"Foxtrot peer","assignee_ids":["`+peer.String()+`"]}`)

	wantStatus(t, do(h, req(http.MethodDelete, "/api/v1/tasks/"+delta.ID+"/follow", staffC, "")), http.StatusOK)
	wantStatus(t, do(h, req(http.MethodPut, "/api/v1/tasks/"+echo.ID+"/follow", staffC, "")), http.StatusOK)
	if w := patchTask(h, alpha, staffC, `{"status":"in_progress"}`); w.Code != http.StatusOK {
		t.Fatalf("patch status = %d %s", w.Code, w.Body)
	}

	scope := "division_id=" + divA.String()
	mine := []string{"Alpha mine", "Bravo pic", "Echo manual"}
	for _, q := range []string{"followed=true", "followed=true&sort=due", "followed=true&sort=title", "followed=true&sort=newest", "followed=true&sort=board", "followed=true&open=true"} {
		if got := sortedTitles(filterList(t, h, staffC, "/api/v1/tasks", scope+"&"+q)); !slices.Equal(got, mine) {
			t.Fatalf("%s = %v, want %v", q, got, mine)
		}
	}
	if got := sortedTitles(filterList(t, h, f.cookie, "/api/v1/tasks", scope+"&followed=true")); !slices.Equal(got, []string{"Bravo pic", "Charlie other", "Delta muted", "Echo manual"}) {
		t.Fatalf("admin followed = %v", got)
	}
	if got := sortedTitles(filterList(t, h, f.cookie, "/api/v1/tasks", scope+"&followed=true&user_id="+staff.String()+"&follower_id="+staff.String())); slices.Contains(got, "Alpha mine") {
		t.Fatalf("another user's follows leaked through extra params: %v", got)
	}
	if got := sortedTitles(filterList(t, h, staffC, "/api/v1/tasks", scope+"&followed=false")); len(got) != 6 {
		t.Fatalf("followed=false must not filter: %v", got)
	}

	for q, want := range map[string][]string{
		"followed=true&assignee_id=" + staff.String():                        {"Alpha mine", "Bravo pic"},
		"followed=true&unassigned=true":                                      {"Echo manual"},
		"followed=true&status=todo":                                          {"Bravo pic", "Echo manual"},
		"followed=true&sort=board&status=in_progress":                        {"Alpha mine"},
		"followed=true&sort=board&status=todo&assignee_id=" + staff.String(): {"Bravo pic"},
		"followed=true&sort=board&status=todo&unassigned=true&due=none":      {"Echo manual"},
		"followed=true&q=bravo":                                              {"Bravo pic"},
		"followed=true&sort=title&due=none":                                  mine,
	} {
		if got := sortedTitles(filterList(t, h, staffC, "/api/v1/tasks", scope+"&"+q)); !slices.Equal(got, want) {
			t.Fatalf("%s = %v, want %v", q, got, want)
		}
	}

	if got := walkTitles(t, h, staffC, scope+"&followed=true&sort=title"); !slices.Equal(got, mine) {
		t.Fatalf("followed title pages = %v", got)
	}
	if got := walkTitles(t, h, staffC, scope+"&followed=true&sort=board&status=todo"); !slices.Equal(sortedOf(got), []string{"Bravo pic", "Echo manual"}) {
		t.Fatalf("followed board pages = %v", got)
	}

	first := filterList(t, h, staffC, "/api/v1/tasks", scope+"&followed=true&sort=title&limit=1")
	if first.NextCursor == nil {
		t.Fatal("no next cursor")
	}
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/tasks?"+scope+"&sort=title&limit=1&cursor="+url.QueryEscape(*first.NextCursor), staffC, "")),
		http.StatusBadRequest, httpx.CodeInvalidCursor)
	plain := filterList(t, h, staffC, "/api/v1/tasks", scope+"&sort=title&limit=1")
	if plain.NextCursor == nil {
		t.Fatal("no next cursor")
	}
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/tasks?"+scope+"&followed=true&sort=title&limit=1&cursor="+url.QueryEscape(*plain.NextCursor), staffC, "")),
		http.StatusBadRequest, httpx.CodeInvalidCursor)
	board := filterList(t, h, staffC, "/api/v1/tasks", scope+"&followed=true&sort=board&status=todo&limit=1")
	if board.NextCursor == nil {
		t.Fatal("no next board cursor")
	}
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/tasks?"+scope+"&sort=board&status=todo&limit=1&cursor="+url.QueryEscape(*board.NextCursor), staffC, "")),
		http.StatusBadRequest, httpx.CodeInvalidCursor)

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
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/tasks?"+scope+"&followed=true&sort=title&limit=1&cursor="+base64.RawURLEncoding.EncodeToString(forged), staffC, "")),
		http.StatusBadRequest, httpx.CodeInvalidCursor)

	problemOf(t, do(h, req(http.MethodGet, "/api/v1/tasks?division_id="+divB.String()+"&followed=true", staffC, "")), http.StatusNotFound, httpx.CodeNotFound)
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/tasks?division_id="+divB.String()+"&followed=true&sort=board", staffC, "")), http.StatusNotFound, httpx.CodeNotFound)
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/tasks?division_id="+otherDiv.String()+"&followed=true", f.cookie, "")), http.StatusNotFound, httpx.CodeNotFound)
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/tasks?division_id="+otherDiv.String()+"&followed=true&sort=board", f.cookie, "")), http.StatusNotFound, httpx.CodeNotFound)
	for _, it := range filterList(t, h, f.cookie, "/api/v1/tasks", "division_id="+divB.String()+"&followed=true").Items {
		if it.ID == foreign.task.String() {
			t.Fatal("followed leaked a task of another tenant")
		}
	}
	for _, q := range []string{"followed=true", "followed=" + staff.String(), "followed=yes"} {
		wantStatus(t, do(h, req(http.MethodGet, "/api/v1/tasks?"+q, staffC, "")), http.StatusBadRequest)
	}
	for _, q := range []string{"followed=" + staff.String(), "followed=yes"} {
		wantStatus(t, do(h, req(http.MethodGet, "/api/v1/tasks?"+scope+"&"+q, staffC, "")), http.StatusBadRequest)
	}
}

func sortedOf(s []string) []string {
	out := slices.Clone(s)
	slices.Sort(out)
	return out
}
