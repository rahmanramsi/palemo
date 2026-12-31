package server_test

import (
	"encoding/json/v2"
	"fmt"
	"net/http"
	"net/url"
	"reflect"
	"slices"
	"strings"
	"testing"
	"uuid"

	"github.com/palemo/palemo/api/internal/api/gen"
	"github.com/palemo/palemo/api/internal/api/handlers"
	"github.com/palemo/palemo/api/internal/platform/httpx"
	"github.com/palemo/palemo/api/internal/server"
)

const boardPath = "/api/v1/tasks/board?"

func asJSON(t *testing.T, v any) string {
	t.Helper()
	raw, err := json.Marshal(v)
	if err != nil {
		t.Fatal(err)
	}
	return string(raw)
}

func TestTaskBoardLanesEqualTheTaskList(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	div, hidden := f.seedDivision(t, f.tenant, "A"), f.seedDivision(t, f.tenant, "B")
	staff := f.addUser(t, f.tenant, "staff@example.test", "staff")
	f.seedTeam(t, f.tenant, div, "Team A", staff)
	cookie := f.login(t, staff)
	f.seedTaskWork(t, f.tenant, hidden, f.admin, nil)
	work := f.seedTaskWork(t, f.tenant, div, f.admin, &staff)

	columns := map[string]uuid.UUID{}
	for i, category := range []string{"todo", "in_progress", "done"} {
		id := uuid.NewV7()
		columns[category] = id
		f.exec(t, f.tenant, `INSERT INTO project_board_columns (id, tenant_id, project_id, name, category, position, created_by)
			VALUES ($1, $2, $3, $4, $4, $5, $6)`, id, f.tenant, work.project, category, i, f.admin)
	}
	for i := range 4 {
		for _, status := range []string{"backlog", "todo", "in_progress", "done"} {
			pic, project := "[]", ""
			if i%2 == 0 {
				pic = `["` + staff.String() + `"]`
			}
			if i > 1 {
				project = `,"project_id":"` + work.project.String() + `"`
			}
			createTask(t, h, f.cookie, fmt.Sprintf(`{"division_id":"%s","title":"Report %s %d","status":"%s","assignee_ids":%s%s}`, div, status, i, status, pic, project))
		}
	}
	f.exec(t, f.tenant, `UPDATE tasks SET archived_at = now(), archived_by = $1 WHERE title = 'Report done 0'`, f.admin)

	statuses := []string{"backlog", "todo", "in_progress", "review", "blocked", "done", "rejected"}
	scope := "division_id=" + div.String()
	project := "&project_id=" + work.project.String()
	compare := func(name, common, lanesQuery string, lanes []string) {
		t.Helper()
		board := getJSON[gen.TaskBoard](t, h, cookie, boardPath+scope+common+lanesQuery+"&limit=2")
		if len(board.Lanes) != len(lanes) {
			t.Fatalf("%s: %d lanes, want %d", name, len(board.Lanes), len(lanes))
		}
		for i, lane := range board.Lanes {
			alone := scope + strings.ReplaceAll(common, "&open=true", "") + "&sort=board&limit=2&" + lanes[i]
			switch {
			case lane.Status == gen.TaskStatusDone || lane.Status == gen.TaskStatusRejected:
				alone += "&archived=false"
			case strings.Contains(common, "&open=true"):
				alone += "&open=true"
			}
			list := getJSON[gen.TaskList](t, h, cookie, "/api/v1/tasks?"+alone)
			if asJSON(t, lane.Items) != asJSON(t, list.Items) || !reflect.DeepEqual(lane.NextCursor, list.NextCursor) {
				t.Errorf("%s lane %s differs from GET /tasks?%s", name, lanes[i], alone)
			}
			if next, err := lane.NextCursor.Get(); err == nil {
				if page := getJSON[gen.TaskList](t, h, cookie, "/api/v1/tasks?"+alone+"&cursor="+url.QueryEscape(next)); len(page.Items) == 0 {
					t.Errorf("%s lane %s: the cursor continues with an empty page", name, lanes[i])
				}
			}
		}
	}
	byStatus := make([]string, 0, len(statuses))
	for _, s := range statuses {
		byStatus = append(byStatus, "status="+s)
	}
	all := "&" + strings.Join(byStatus, "&")
	for name, common := range map[string]string{
		"division": "&open=true", "search": "&open=true&q=repo", "mine": "&open=true&assignee_id=" + staff.String(), "nobody": "&open=true&unassigned=true",
		"followed": "&open=true&followed=true", "without a date": "&due=none", "project": project, "project filter": "&open=true" + project,
	} {
		compare(name, common, all, byStatus)
	}
	wanted := []string{"board_column_id=" + columns["done"].String(), "board_column_id=" + columns["todo"].String()}
	compare("columns", project, "&"+strings.Join(wanted, "&"), wanted)

	board := getJSON[gen.TaskBoard](t, h, cookie, boardPath+scope+"&open=true&q=repo&status=done&status=todo&status=todo")
	if got := []gen.TaskStatus{board.Lanes[0].Status, board.Lanes[1].Status}; len(board.Lanes) != 2 || !slices.Equal(got, []gen.TaskStatus{gen.TaskStatusTodo, gen.TaskStatusDone}) {
		t.Errorf("lanes = %v, want todo and done once each", got)
	}
	if len(board.Lanes[0].Items) != 4 || len(board.Lanes[1].Items) != 3 {
		t.Errorf("todo %d and done %d cards, want 4 and 3 without the archived one", len(board.Lanes[0].Items), len(board.Lanes[1].Items))
	}
	for name, query := range map[string]string{
		"no lane": "", "both kinds": project + "&status=todo&" + wanted[0], "column without a project": "&" + wanted[0],
		"repeated column": project + "&" + wanted[0] + "&" + wanted[0], "limit": "&status=todo&limit=51", "blank search": "&status=todo&q=%20",
		"two people filters": "&status=todo&unassigned=true&assignee_id=" + staff.String(),
	} {
		if w := do(h, req(http.MethodGet, boardPath+scope+query, cookie, "")); w.Code != http.StatusBadRequest {
			t.Errorf("%s = %d %s, want 400", name, w.Code, w.Body)
		}
	}
	problemOf(t, do(h, req(http.MethodGet, boardPath+scope+project+"&board_column_id="+uuid.NewV7().String(), cookie, "")), http.StatusUnprocessableEntity, httpx.CodeValidation)
	problemOf(t, do(h, req(http.MethodGet, boardPath+"division_id="+hidden.String()+"&status=todo", cookie, "")), http.StatusNotFound, httpx.CodeNotFound)
}
