package server_test

import (
	"context"
	"encoding/json/v2"
	"net/http"
	"net/http/httptest"
	"net/url"
	"slices"
	"strconv"
	"testing"
	"time"
	"uuid"

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/progress"
	"github.com/palemo/palemo/v2/api/internal/server"
)

type sortRow struct {
	ID        string    `json:"id"`
	Title     string    `json:"title"`
	Status    string    `json:"status"`
	Priority  string    `json:"priority"`
	UpdatedAt time.Time `json:"updated_at"`
	CreatedAt time.Time `json:"created_at"`
}

type sortPage struct {
	Items      []sortRow `json:"items"`
	NextCursor *string   `json:"next_cursor"`
	PrevCursor *string   `json:"prev_cursor"`
}

func sortList(t *testing.T, h http.Handler, cookie, query string) sortPage {
	t.Helper()
	w := do(h, req(http.MethodGet, "/api/v1/tasks?"+query, cookie, ""))
	if w.Code != http.StatusOK {
		t.Fatalf("GET /tasks?%s = %d %s", query, w.Code, w.Body)
	}
	var p sortPage
	if err := json.Unmarshal(w.Body.Bytes(), &p); err != nil {
		t.Fatal(err)
	}
	return p
}

func sortIDs(rs []sortRow) []string {
	out := make([]string, 0, len(rs))
	for _, r := range rs {
		out = append(out, r.ID)
	}
	return out
}

func walkSorted(t *testing.T, h http.Handler, cookie, query string, limit int) ([]sortRow, string) {
	t.Helper()
	var out []sortRow
	cursor := ""
	for range 50 {
		q := query + "&limit=" + strconv.Itoa(limit)
		if cursor != "" {
			q += "&cursor=" + url.QueryEscape(cursor)
		}
		p := sortList(t, h, cookie, q)
		out = append(out, p.Items...)
		if p.NextCursor == nil {
			if cursor == "" {
				return out, ""
			}
			return out, q
		}
		cursor = *p.NextCursor
	}
	t.Fatalf("pagination for %s did not end", query)
	return nil, ""
}

func walkBack(t *testing.T, h http.Handler, cookie, query string, limit int, lastQuery string) []sortRow {
	t.Helper()
	p := sortList(t, h, cookie, lastQuery)
	out := slices.Clone(p.Items)
	for range 50 {
		if p.PrevCursor == nil {
			return out
		}
		p = sortList(t, h, cookie, query+"&limit="+strconv.Itoa(limit)+"&cursor="+url.QueryEscape(*p.PrevCursor))
		out = append(slices.Clone(p.Items), out...)
	}
	t.Fatalf("backward pagination for %s did not end", query)
	return nil
}

var (
	statusOrder   = []string{"backlog", "todo", "in_progress", "review", "blocked", "done", "rejected"}
	priorityOrder = []string{"urgent", "high", "normal", "low"}
)

func sortedBy(sort string, a, b sortRow) bool {
	switch sort {
	case "updated":
		if !a.UpdatedAt.Equal(b.UpdatedAt) {
			return a.UpdatedAt.After(b.UpdatedAt)
		}
		return a.ID > b.ID
	case "priority":
		if pa, pb := slices.Index(priorityOrder, a.Priority), slices.Index(priorityOrder, b.Priority); pa != pb {
			return pa < pb
		}
		return a.ID < b.ID
	case "status":
		if sa, sb := slices.Index(statusOrder, a.Status), slices.Index(statusOrder, b.Status); sa != sb {
			return sa < sb
		}
		return a.ID < b.ID
	case "newest":
		if !a.CreatedAt.Equal(b.CreatedAt) {
			return a.CreatedAt.After(b.CreatedAt)
		}
		return a.ID > b.ID
	}
	return true
}

func TestTaskListSortsPageAndCountMatches(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	divA, divB := f.seedDivision(t, f.tenant, "A"), f.seedDivision(t, f.tenant, "B")
	staff := f.addUser(t, f.tenant, "staff@example.test", "staff")
	f.seedTeam(t, f.tenant, divA, "Team A", staff)
	staffC := f.login(t, staff)
	projA := f.seedProject(t, f.tenant, divA, f.admin, "Project A")
	projB := f.seedProject(t, f.tenant, divB, f.admin, "Project B")
	hiddenB := createTask(t, h, f.cookie, `{"division_id":"`+divB.String()+`","title":"B task","project_id":"`+projB.String()+`"}`)

	today := progress.DateOf(time.Now(), progress.Location)
	past := today.AddDate(0, 0, -3).Format(time.DateOnly)
	mine := `"assignee_ids":["` + staff.String() + `"]`
	statuses := []string{"todo", "in_progress", "backlog", "blocked", "done", "rejected", "todo", "blocked", "in_progress", "todo"}
	priorities := []string{"normal", "urgent", "low", "high", "normal", "urgent", "high", "low", "normal", "urgent"}
	var created []boardTask
	for i, st := range statuses {
		body := `{"division_id":"` + divA.String() + `","title":"T` + strconv.Itoa(i) + `","status":"` + st + `","priority":"` + priorities[i] + `"`
		if i%3 == 0 {
			body += `,"project_id":"` + projA.String() + `"`
		}
		if i%2 == 0 {
			body += `,` + mine
		} else {
			body += `,"assignee_ids":[]`
		}
		if i%4 == 1 {
			body += `,"due_date":"` + past + `"`
		}
		cookie := f.cookie
		if i%2 == 0 {
			cookie = staffC
		}
		created = append(created, createTask(t, h, cookie, body+`}`))
	}
	sub := createTask(t, h, f.cookie, `{"division_id":"`+divA.String()+`","title":"Sub","parent_task_id":"`+created[1].ID+`","assignee_ids":["`+staff.String()+`"]}`)
	f.exec(t, f.tenant, `UPDATE tasks SET title = title WHERE id = ANY($1::uuid[])`, []string{created[2].ID, created[5].ID, created[7].ID})
	f.exec(t, f.tenant, `UPDATE tasks SET title = title WHERE id = $1`, created[0].ID)

	scope := "division_id=" + divA.String()
	combos := []string{
		"",
		"status=todo&status=in_progress",
		"status=todo&status=todo&status=done",
		"no_project=true",
		"no_project=true&status=todo&status=blocked&status=review",
		"followed=true",
		"assignee_id=" + staff.String(),
		"assignee_id=" + staff.String() + "&status=backlog&status=todo&status=in_progress&status=review&status=blocked",
		"project_id=" + projA.String(),
		"project_id=" + projA.String() + "&status=todo&status=done",
		"unassigned=true",
		"open=true",
		"due=none",
		"due=overdue",
		"standalone=true",
		"q=T1",
	}
	for _, sort := range []string{"updated", "priority", "status", "newest", "title", "due", ""} {
		for _, combo := range combos {
			query := scope
			if combo != "" {
				query += "&" + combo
			}
			if sort != "" {
				query += "&sort=" + sort
			}
			full := sortList(t, h, staffC, query+"&limit=100").Items
			if slices.Contains(sortIDs(full), sub.ID) || slices.Contains(sortIDs(full), hiddenB.ID) {
				t.Fatalf("%s lists a sub-task or another division's task", query)
			}
			for i := 1; i < len(full) && sort != "" && sort != "title" && sort != "due"; i++ {
				if !sortedBy(sort, full[i-1], full[i]) {
					t.Fatalf("%s: %+v before %+v", query, full[i-1], full[i])
				}
			}
			paged, lastQ := walkSorted(t, h, staffC, query, 2)
			if !slices.Equal(sortIDs(paged), sortIDs(full)) {
				t.Fatalf("%s: pages %v, single page %v", query, sortIDs(paged), sortIDs(full))
			}
			if lastQ != "" {
				if back := walkBack(t, h, staffC, query, 2, lastQ); !slices.Equal(sortIDs(back), sortIDs(full)) {
					t.Fatalf("%s: backward pages %v, single page %v", query, sortIDs(back), sortIDs(full))
				}
			}
		}
	}

	if got := sortIDs(sortList(t, h, staffC, scope+"&sort=updated&limit=100").Items); got[0] != created[0].ID {
		t.Fatalf("sort=updated starts with %s, want the last changed task %s", got[0], created[0].ID)
	}
	if n := len(sortList(t, h, staffC, scope+"&limit=100").Items); n != len(created) {
		t.Fatalf("count = %d, want %d parent tasks", n, len(created))
	}
	if n := len(sortList(t, h, staffC, scope+"&status=todo&status=in_progress"+"&limit=100").Items); n != 5 {
		t.Fatalf("count todo+in_progress = %d, want 5", n)
	}
	if n := len(sortList(t, h, staffC, scope+"&no_project=true"+"&limit=100").Items); n != 6 {
		t.Fatalf("count no_project = %d, want 6", n)
	}

	lane := sortIDs(sortList(t, h, staffC, scope+"&sort=board&status=todo&status=blocked&limit=100").Items)
	if len(lane) != 5 {
		t.Fatalf("board todo+blocked = %d tasks, want 5", len(lane))
	}
	if got := sortIDs(sortList(t, h, staffC, scope+"&sort=board&no_project=true&limit=100").Items); len(got) != 6 {
		t.Fatalf("board no_project = %d tasks, want 6", len(got))
	}
	children := sortList(t, h, f.cookie, scope+"&parent_id="+created[1].ID+"&status=todo&status=done&sort=updated").Items
	if !slices.Equal(sortIDs(children), []string{sub.ID}) {
		t.Fatalf("parent_id with multi-status and sort=updated = %v", sortIDs(children))
	}

	first := sortList(t, h, staffC, scope+"&sort=updated&limit=1")
	wantStatus(t, do(h, req(http.MethodGet, "/api/v1/tasks?"+scope+"&sort=priority&limit=1&cursor="+url.QueryEscape(*first.NextCursor), staffC, "")), http.StatusBadRequest)
	wantStatus(t, do(h, req(http.MethodGet, "/api/v1/tasks?"+scope+"&sort=updated&status=todo&limit=1&cursor="+url.QueryEscape(*first.NextCursor), staffC, "")), http.StatusBadRequest)
	wantStatus(t, do(h, req(http.MethodGet, "/api/v1/tasks?"+scope+"&sort=updated&no_project=true&limit=1&cursor="+url.QueryEscape(*first.NextCursor), staffC, "")), http.StatusBadRequest)

	for _, q := range []string{
		"sort=created", "limit=0", "limit=101", "limit=x", "status=open", "status=todo&status=nope",
		"no_project=true&project_id=" + projA.String(),
		"no_project=true&sort=board&board_column_id=" + uuid.NewV7().String(),
		"no_project=yes",
		"parent_id=" + created[1].ID + "&no_project=true",
		"sort=updated&overdue=true",
	} {
		problemOf(t, do(h, req(http.MethodGet, "/api/v1/tasks?"+scope+"&"+q, staffC, "")), http.StatusBadRequest, httpx.CodeInvalidParameter)
	}
	for _, q := range []string{
		"status=open", "no_project=true&project_id=" + projA.String(), "due=later", "unassigned=true&assignee_id=" + staff.String(),
		"overdue=true&kpi_id=" + uuid.NewV7().String(), "q=", "label_id=nope",
	} {
		problemOf(t, do(h, req(http.MethodGet, "/api/v1/tasks?"+scope+"&"+q, staffC, "")), http.StatusBadRequest, httpx.CodeInvalidParameter)
	}
	wantStatus(t, do(h, req(http.MethodGet, "/api/v1/tasks", staffC, "")), http.StatusBadRequest)

	problemOf(t, do(h, req(http.MethodGet, "/api/v1/tasks?division_id="+divB.String(), staffC, "")), http.StatusNotFound, httpx.CodeNotFound)
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/tasks?division_id="+divB.String()+"&sort=updated", staffC, "")), http.StatusNotFound, httpx.CodeNotFound)
	if n := len(sortList(t, h, f.cookie, "division_id="+divB.String()+"&limit=100").Items); n != 1 {
		t.Fatalf("admin count in B = %d, want 1", n)
	}
	if n := len(sortList(t, h, staffC, scope+"&project_id="+projB.String()+"&limit=100").Items); n != 0 {
		t.Fatalf("count of another division's project = %d", n)
	}

	other := f.db.SeedTenant(t, "Other")
	otherAdmin := f.addUser(t, other, "x@example.test", "admin")
	otherDiv := f.seedDivision(t, other, "Other A")
	f.seedTaskWork(t, other, otherDiv, otherAdmin, nil)
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/tasks?division_id="+otherDiv.String(), f.cookie, "")), http.StatusNotFound, httpx.CodeNotFound)
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/tasks?division_id="+otherDiv.String()+"&sort=status", f.cookie, "")), http.StatusNotFound, httpx.CodeNotFound)
	otherC := f.loginIn(t, other, otherAdmin)
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/tasks?"+scope, otherC, "")), http.StatusNotFound, httpx.CodeNotFound)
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
