package server_test

import (
	"context"
	"encoding/json/v2"
	"net/http"
	"net/http/httptest"
	"slices"
	"strconv"
	"strings"
	"testing"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/reviews"
	"github.com/palemo/palemo/v2/api/internal/server"
	"github.com/palemo/palemo/v2/api/internal/tasks"
)

type cardOut struct {
	ID            string  `json:"id"`
	Status        string  `json:"status"`
	BoardColumnID *string `json:"board_column_id"`
	ArchivedAt    *string `json:"archived_at"`
	Labels        []struct {
		ID    string `json:"id"`
		Name  string `json:"name"`
		Color string `json:"color"`
	} `json:"labels"`
}

func decodeCard(t *testing.T, w interface{ Bytes() []byte }) cardOut {
	t.Helper()
	var c cardOut
	if err := json.Unmarshal(w.Bytes(), &c); err != nil {
		t.Fatalf("card body: %v (%s)", err, w.Bytes())
	}
	return c
}

func listIDsOrdered(t *testing.T, h http.Handler, cookie, query string) []string {
	t.Helper()
	w := do(h, req(http.MethodGet, "/api/v1/tasks?"+query, cookie, ""))
	if w.Code != http.StatusOK {
		t.Fatalf("list %s = %d %s", query, w.Code, w.Body)
	}
	var page struct {
		Items []struct {
			ID string `json:"id"`
		} `json:"items"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &page); err != nil {
		t.Fatal(err)
	}
	ids := make([]string, 0, len(page.Items))
	for _, it := range page.Items {
		ids = append(ids, it.ID)
	}
	return ids
}

func TestQuickAddCardInColumn(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	div := f.seedDivision(t, f.tenant, "A")
	staff := f.addUser(t, f.tenant, "staff@example.test", "staff")
	f.seedTeam(t, f.tenant, div, "Team A", staff)
	staffC := f.login(t, staff)
	base := `{"division_id":"` + div.String() + `","assignee_ids":["` + staff.String() + `"],`

	first := createTask(t, h, staffC, base+`"title":"First","status":"in_progress"}`)
	second := createTask(t, h, staffC, base+`"title":"Second","status":"in_progress"}`)
	if first.Status != tasks.StatusInProgress || second.Status != tasks.StatusInProgress {
		t.Fatalf("statuses = %s, %s", first.Status, second.Status)
	}
	if got := boardOrder(t, h, staffC, div, "in_progress"); !slices.Equal(got, []string{first.ID, second.ID}) {
		t.Fatalf("new cards not at the bottom: %v", got)
	}
	done := createTask(t, h, staffC, base+`"title":"Done now","status":"done"}`)
	if done.Status != tasks.StatusDone || done.CompletedAt == nil {
		t.Fatalf("done card = %+v", done)
	}
	reviewed := createTask(t, h, staffC, base+`"title":"Reviewed","status":"done","review_required":true}`)
	if reviewed.Status != tasks.StatusDone || !reviewed.AwaitingApproval {
		t.Fatalf("review_required card created in done = %+v", reviewed)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM reviews WHERE task_id = $1 AND status = 'pending' AND submitted_by = $2`,
		uuid.MustParse(reviewed.ID), staff); n != 1 {
		t.Fatalf("pending reviews of a card created in done = %d", n)
	}
	for _, st := range []string{tasks.StatusBacklog, tasks.StatusBlocked, tasks.StatusRejected} {
		c := createTask(t, h, staffC, base+`"title":"Card `+st+`","status":"`+st+`"}`)
		if c.Status != st || c.CompletedAt != nil {
			t.Fatalf("card created in %s = %+v", st, c)
		}
	}
	inReview := createTask(t, h, staffC, base+`"title":"Review","status":"review"}`)
	if inReview.Status != tasks.StatusReview {
		t.Fatalf("card created in review = %+v", inReview)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM reviews WHERE task_id = $1 AND status = 'pending' AND submitted_by = $2 AND assignee_id = $2`,
		uuid.MustParse(inReview.ID), staff); n != 1 {
		t.Fatalf("pending reviews of a card created in review = %d", n)
	}
	var actions string
	f.db.Seed(t, f.tenant, func(tx pgx.Tx) error {
		return tx.QueryRow(context.Background(), `SELECT string_agg(a.action, ',' ORDER BY a.id) FROM audit_events a
			WHERE a.actor_id = $2 AND (a.entity_id = $1 OR a.after->>'task_id' = $1::text)`, uuid.MustParse(inReview.ID), staff).Scan(&actions)
	})
	if actions != "task.create,review.submit" {
		t.Fatalf("audit of a card created in review = %q", actions)
	}

	self := `{"division_id":"` + div.String() + `","title":"Nobody reviews","status":"review"}`
	problemOf(t, do(h, withIdemKey(req(http.MethodPost, "/api/v1/tasks", f.cookie, self))), http.StatusUnprocessableEntity, reviews.CodeNoEligibleReviewer)
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM tasks WHERE title = 'Nobody reviews'`); n != 0 {
		t.Fatalf("task rows after no_eligible_reviewer = %d", n)
	}
}

func TestTaskLabels(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	divA, divB := f.seedDivision(t, f.tenant, "A"), f.seedDivision(t, f.tenant, "B")
	staff := f.addUser(t, f.tenant, "staff@example.test", "staff")
	sup := f.addUser(t, f.tenant, "sup@example.test", "supervisor")
	f.seedTeam(t, f.tenant, divA, "Team A", staff)
	f.seedSupervisor(t, f.tenant, divA, sup, f.admin)
	staffC, supC := f.login(t, staff), f.login(t, sup)
	labelsURL := "/api/v1/divisions/" + divA.String() + "/labels"

	problemOf(t, do(h, withIdemKey(req(http.MethodPost, labelsURL, staffC, `{"name":"Urgent","color":"red"}`))), http.StatusForbidden, authz.CodeForbidden)
	mkLabel := func(div uuid.UUID, cookie, name, color string) string {
		w := do(h, withIdemKey(req(http.MethodPost, "/api/v1/divisions/"+div.String()+"/labels", cookie, `{"name":"`+name+`","color":"`+color+`"}`)))
		if w.Code != http.StatusCreated {
			t.Fatalf("create label %s = %d %s", name, w.Code, w.Body)
		}
		var l struct {
			ID string `json:"id"`
		}
		if err := json.Unmarshal(w.Body.Bytes(), &l); err != nil {
			t.Fatal(err)
		}
		return l.ID
	}
	urgent := mkLabel(divA, supC, "Urgent", "red")
	client := mkLabel(divA, supC, "Client", "blue")
	other := mkLabel(divB, f.cookie, "Other", "green")
	problemOf(t, do(h, withIdemKey(req(http.MethodPost, labelsURL, supC, `{"name":"urgent","color":"gray"}`))), http.StatusConflict, tasks.CodeLabelNameTaken)
	for i := 2; i < tasks.MaxDivisionLabels; i++ {
		mkLabel(divA, supC, "L"+strconv.Itoa(i), "gray")
	}
	problemOf(t, do(h, withIdemKey(req(http.MethodPost, labelsURL, supC, `{"name":"One more","color":"gray"}`))), http.StatusConflict, tasks.CodeLabelLimit)

	w := do(h, req(http.MethodGet, labelsURL, staffC, ""))
	if w.Code != http.StatusOK || !strings.Contains(w.Body.String(), `"can_manage":false`) || !strings.Contains(w.Body.String(), `"Urgent"`) {
		t.Fatalf("staff label list = %d %s", w.Code, w.Body)
	}

	base := `{"division_id":"` + divA.String() + `","assignee_ids":["` + staff.String() + `"],`
	a := createTask(t, h, staffC, base+`"title":"A"}`)
	b := createTask(t, h, staffC, base+`"title":"B"}`)
	setLabels := func(task, cookie, body string) *httptest.ResponseRecorder {
		return do(h, withIdemKey(req(http.MethodPost, "/api/v1/tasks/"+task+"/labels", cookie, body)))
	}
	w = setLabels(a.ID, staffC, `{"label_ids":["`+urgent+`","`+client+`","`+urgent+`"]}`)
	if w.Code != http.StatusOK {
		t.Fatalf("set labels = %d %s", w.Code, w.Body)
	}
	if c := decodeCard(t, w.Body); len(c.Labels) != 2 || c.Labels[0].Name != "Client" || c.Labels[1].Color != "red" {
		t.Fatalf("labels = %+v", c.Labels)
	}
	wantStatus(t, setLabels(b.ID, staffC, `{"label_ids":["`+other+`"]}`), http.StatusUnprocessableEntity)
	otherTenant := f.db.SeedTenant(t, "Other")
	otherAdmin := f.addUser(t, otherTenant, "admin@other.test", "admin")
	od := f.seedDivision(t, otherTenant, "Secret")
	foreign := uuid.NewV7()
	f.db.Seed(t, otherTenant, func(tx pgx.Tx) error {
		_, err := tx.Exec(context.Background(), `INSERT INTO task_labels (id, tenant_id, division_id, name, color, created_by) VALUES ($1, $2, $3, 'Foreign', 'red', $4)`,
			foreign, otherTenant, od, otherAdmin)
		return err
	})
	wantStatus(t, setLabels(b.ID, staffC, `{"label_ids":["`+foreign.String()+`"]}`), http.StatusUnprocessableEntity)
	outsider := f.addUser(t, f.tenant, "out@example.test", "staff")
	f.seedTeam(t, f.tenant, divB, "Team B", outsider)
	problemOf(t, setLabels(a.ID, f.login(t, outsider), `{"label_ids":[]}`), http.StatusNotFound, httpx.CodeNotFound)

	board := "division_id=" + divA.String() + "&status=todo&sort=board&label_id=" + urgent
	if got := listIDsOrdered(t, h, staffC, board); !slices.Equal(got, []string{a.ID}) {
		t.Fatalf("board label filter = %v", got)
	}
	if got := listIDsOrdered(t, h, staffC, "division_id="+divA.String()+"&label_id="+client); !slices.Equal(got, []string{a.ID}) {
		t.Fatalf("list label filter = %v", got)
	}
	w = do(h, req(http.MethodGet, "/api/v1/tasks?division_id="+divA.String()+"&assignee_id="+staff.String()+"&label_id="+urgent, staffC, ""))
	if w.Code != http.StatusOK || !strings.Contains(w.Body.String(), a.ID) || strings.Contains(w.Body.String(), b.ID) {
		t.Fatalf("my work label filter = %d %s", w.Code, w.Body)
	}

	w = do(h, req(http.MethodPatch, "/api/v1/labels/"+urgent, supC, `{"color":"orange"}`))
	w2 := do(h, withIfMatch(http.MethodPatch, "/api/v1/labels/"+urgent, supC, `{"color":"orange"}`, "1"))
	if w.Code != http.StatusPreconditionRequired || w2.Code != http.StatusOK || !strings.Contains(w2.Body.String(), `"orange"`) {
		t.Fatalf("update label = %d / %d %s", w.Code, w2.Code, w2.Body)
	}
	if w = do(h, req(http.MethodDelete, "/api/v1/labels/"+urgent, staffC, "")); w.Code != http.StatusForbidden {
		t.Fatalf("staff delete = %d", w.Code)
	}
	if w = do(h, req(http.MethodDelete, "/api/v1/labels/"+urgent, supC, "")); w.Code != http.StatusNoContent {
		t.Fatalf("delete label = %d %s", w.Code, w.Body)
	}
	if c := decodeCard(t, do(h, req(http.MethodGet, "/api/v1/tasks/"+a.ID, staffC, "")).Body); len(c.Labels) != 1 || c.Labels[0].ID != client {
		t.Fatalf("labels after delete = %+v", c.Labels)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE entity_id = $1 AND action IN ('label.create', 'label.update', 'label.delete') AND actor_id = $2`, divA, sup); n != tasks.MaxDivisionLabels+2 {
		t.Fatalf("label audit rows = %d", n)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE entity_id = $1 AND action = 'task.labels' AND actor_id = $2`, uuid.MustParse(a.ID), staff); n != 1 {
		t.Fatalf("task.labels audit rows = %d", n)
	}
}

func TestProjectBoardColumns(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	div := f.seedDivision(t, f.tenant, "A")
	staff := f.addUser(t, f.tenant, "staff@example.test", "staff")
	sup := f.addUser(t, f.tenant, "sup@example.test", "supervisor")
	f.seedTeam(t, f.tenant, div, "Team A", staff)
	f.seedSupervisor(t, f.tenant, div, sup, f.admin)
	staffC, supC := f.login(t, staff), f.login(t, sup)
	s := f.seedTaskWork(t, f.tenant, div, f.admin, &staff)
	addProjectPerson(t, f, s.project, staff, "member")
	url := "/api/v1/projects/" + s.project.String() + "/board-columns"

	w := do(h, req(http.MethodGet, url, staffC, ""))
	if w.Code != http.StatusOK || !strings.Contains(w.Body.String(), `"customized":false`) || !strings.Contains(w.Body.String(), `"can_manage":false`) ||
		strings.Count(w.Body.String(), `"id":null`) != 4 {
		t.Fatalf("default columns = %d %s", w.Code, w.Body)
	}
	cols := `{"columns":[{"name":"To do","category":"todo"},{"name":"Doing","category":"in_progress"},{"name":"Testing","category":"in_progress"},{"name":"In review","category":"review"},{"name":"Done","category":"done"}]}`
	problemOf(t, do(h, withIdemKey(req(http.MethodPost, url, staffC, cols))), http.StatusForbidden, authz.CodeForbidden)
	wantStatus(t, do(h, withIdemKey(req(http.MethodPost, url, supC, `{"columns":[{"name":"Only","category":"todo"}]}`))), http.StatusUnprocessableEntity)
	w = do(h, withIdemKey(req(http.MethodPost, url, supC, cols)))
	if w.Code != http.StatusOK {
		t.Fatalf("replace columns = %d %s", w.Code, w.Body)
	}
	var list struct {
		Customized bool `json:"customized"`
		Items      []struct {
			ID       string `json:"id"`
			Name     string `json:"name"`
			Category string `json:"category"`
		} `json:"items"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &list); err != nil || !list.Customized || len(list.Items) != 5 {
		t.Fatalf("columns = %+v %v", list, err)
	}
	doing, testing := list.Items[1].ID, list.Items[2].ID

	got := decodeCard(t, do(h, moveReq(s.task, staffC, `{"column_id":"`+testing+`"}`)).Body)
	if got.Status != tasks.StatusInProgress || got.BoardColumnID == nil || *got.BoardColumnID != testing {
		t.Fatalf("move to Testing = %+v", got)
	}
	inCol := func(col string) []string {
		return listIDsOrdered(t, h, staffC, "division_id="+div.String()+"&project_id="+s.project.String()+"&sort=board&board_column_id="+col)
	}
	added := createTask(t, h, staffC, `{"division_id":"`+div.String()+`","project_id":"`+s.project.String()+`","title":"Quick","status":"in_progress","assignee_ids":["`+staff.String()+`"]}`)
	if d, te := inCol(doing), inCol(testing); !slices.Equal(d, []string{added.ID}) || !slices.Equal(te, []string{s.task.String()}) {
		t.Fatalf("Doing = %v, Testing = %v", d, te)
	}
	wantStatus(t, do(h, moveReq(s.task, staffC, `{"column_id":"`+doing+`","status":"done"}`)), http.StatusUnprocessableEntity)

	reordered := `{"columns":[{"id":"` + list.Items[0].ID + `","name":"Backlog","category":"todo"},{"id":"` + doing + `","name":"Doing","category":"in_progress"},{"id":"` + list.Items[3].ID + `","name":"In review","category":"review"},{"id":"` + list.Items[4].ID + `","name":"Done","category":"done"}]}`
	if w = do(h, withIdemKey(req(http.MethodPost, url, supC, reordered))); w.Code != http.StatusOK || !strings.Contains(w.Body.String(), "Backlog") {
		t.Fatalf("rename and delete = %d %s", w.Code, w.Body)
	}
	if c := getTaskCard(t, h, s.task, staffC); c.BoardColumnID != nil || c.Status != tasks.StatusInProgress {
		t.Fatalf("card of deleted column = %+v", c)
	}
	if d := inCol(doing); !slices.Contains(d, s.task.String()) {
		t.Fatalf("card did not return to the first in_progress column: %v", d)
	}
	changed := strings.Replace(reordered, `"name":"Doing","category":"in_progress"`, `"name":"Doing","category":"done"`, 1)
	wantStatus(t, do(h, withIdemKey(req(http.MethodPost, url, supC, changed))), http.StatusUnprocessableEntity)

	if got = decodeCard(t, do(h, moveReq(s.task, staffC, `{"status":"done"}`)).Body); got.BoardColumnID != nil {
		t.Fatalf("status move kept a column: %+v", got)
	}
	other := f.db.SeedTenant(t, "Other")
	otherAdmin := f.addUser(t, other, "admin@other.test", "admin")
	od := f.seedDivision(t, other, "Secret")
	os := f.seedTaskWork(t, other, od, otherAdmin, &otherAdmin)
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/projects/"+os.project.String()+"/board-columns", f.cookie, "")), http.StatusNotFound, httpx.CodeNotFound)
	problemOf(t, do(h, moveReq(os.task, f.cookie, `{"column_id":"`+doing+`"}`)), http.StatusNotFound, httpx.CodeNotFound)
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE entity_id = $1 AND action = 'project.board_columns' AND actor_id = $2`, s.project, sup); n != 2 {
		t.Fatalf("column audit rows = %d", n)
	}
}

func getTaskCard(t *testing.T, h http.Handler, task uuid.UUID, cookie string) cardOut {
	t.Helper()
	w := do(h, req(http.MethodGet, "/api/v1/tasks/"+task.String(), cookie, ""))
	if w.Code != http.StatusOK {
		t.Fatalf("get task = %d %s", w.Code, w.Body)
	}
	return decodeCard(t, w.Body)
}

func TestArchiveCards(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	div := f.seedDivision(t, f.tenant, "A")
	staff := f.addUser(t, f.tenant, "staff@example.test", "staff")
	outsider := f.addUser(t, f.tenant, "out@example.test", "staff")
	divB := f.seedDivision(t, f.tenant, "B")
	f.seedTeam(t, f.tenant, div, "Team A", staff)
	f.seedTeam(t, f.tenant, divB, "Team B", outsider)
	staffC := f.login(t, staff)
	task := createTask(t, h, staffC, `{"division_id":"`+div.String()+`","title":"Card","assignee_ids":["`+staff.String()+`"]}`)
	id := uuid.MustParse(task.ID)
	archive := func(cookie, op string) *httptest.ResponseRecorder {
		return do(h, withIdemKey(req(http.MethodPost, "/api/v1/tasks/"+task.ID+"/"+op, cookie, "")))
	}
	problemOf(t, archive(staffC, "archive"), http.StatusConflict, reviews.CodeTaskNotClosed)
	moveOK(t, h, id, staffC, `{"status":"done"}`)
	problemOf(t, archive(f.login(t, outsider), "archive"), http.StatusNotFound, httpx.CodeNotFound)
	w := archive(staffC, "archive")
	if c := decodeCard(t, w.Body); w.Code != http.StatusOK || c.ArchivedAt == nil || c.Status != tasks.StatusDone {
		t.Fatalf("archive = %d %s", w.Code, w.Body)
	}
	if w = archive(staffC, "archive"); w.Code != http.StatusOK {
		t.Fatalf("archive again = %d", w.Code)
	}
	col := "division_id=" + div.String() + "&status=done&sort=board&archived="
	if got := listIDsOrdered(t, h, staffC, col+"false"); len(got) != 0 {
		t.Fatalf("board shows archived card: %v", got)
	}
	if got := listIDsOrdered(t, h, staffC, col+"true"); !slices.Equal(got, []string{task.ID}) {
		t.Fatalf("archive view = %v", got)
	}
	if got := listIDsOrdered(t, h, staffC, "division_id="+div.String()+"&status=done"); !slices.Equal(got, []string{task.ID}) {
		t.Fatalf("list hides archived card: %v", got)
	}
	wantStatus(t, do(h, req(http.MethodGet, "/api/v1/tasks?division_id="+div.String()+"&archived=true", staffC, "")), http.StatusBadRequest)
	if c := decodeCard(t, archive(staffC, "unarchive").Body); c.ArchivedAt != nil {
		t.Fatalf("unarchive = %+v", c)
	}
	archive(staffC, "archive")
	if got := moveOK(t, h, id, staffC, `{"status":"todo"}`); got.Status != tasks.StatusTodo {
		t.Fatalf("reopen = %+v", got)
	}
	if c := getTaskCard(t, h, id, staffC); c.ArchivedAt != nil {
		t.Fatal("reopened card stayed archived")
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE entity_id = $1 AND action IN ('task.archive', 'task.unarchive') AND actor_id = $2`, id, staff); n != 3 {
		t.Fatalf("archive audit rows = %d", n)
	}
}

func wantStatus(t *testing.T, w *httptest.ResponseRecorder, status int) {
	t.Helper()
	if w.Code != status {
		t.Fatalf("status = %d, want %d; body %s", w.Code, status, w.Body)
	}
}
