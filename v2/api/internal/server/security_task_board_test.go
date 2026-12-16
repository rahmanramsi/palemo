package server_test

import (
	"context"
	"encoding/json/v2"
	"net/http"
	"net/http/httptest"
	"slices"
	"strconv"
	"sync"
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

type boardTask struct {
	ID                     string  `json:"id"`
	Status                 string  `json:"status"`
	Version                int32   `json:"version"`
	CompletedAt            *string `json:"completed_at"`
	ReviewRequired         bool    `json:"review_required"`
	ReviewRequiredByParent bool    `json:"review_required_by_parent"`
	RevisionRequested      bool    `json:"revision_requested"`
	AwaitingApproval       bool    `json:"awaiting_approval"`
	Reviews                []struct {
		ID          string  `json:"id"`
		Status      string  `json:"status"`
		SubmitNotes *string `json:"submit_notes"`
	} `json:"reviews"`
	Permissions struct {
		CanMove                 bool     `json:"can_move"`
		CanChangeReviewRequired bool     `json:"can_change_review_required"`
		MoveTargets             []string `json:"move_targets"`
	} `json:"permissions"`
}

func moveReq(task uuid.UUID, cookie, body string) *http.Request {
	return withIdemKey(req(http.MethodPost, "/api/v1/tasks/"+task.String()+"/move", cookie, body))
}

func decodeBoardTask(t *testing.T, w interface{ Bytes() []byte }) boardTask {
	t.Helper()
	var b boardTask
	if err := json.Unmarshal(w.Bytes(), &b); err != nil {
		t.Fatalf("task body: %v (%s)", err, w.Bytes())
	}
	return b
}

func moveOK(t *testing.T, h http.Handler, task uuid.UUID, cookie, body string) boardTask {
	t.Helper()
	w := do(h, moveReq(task, cookie, body))
	if w.Code != http.StatusOK {
		t.Fatalf("move %s = %d %s", body, w.Code, w.Body)
	}
	return decodeBoardTask(t, w.Body)
}

func getTask(t *testing.T, h http.Handler, task uuid.UUID, cookie string) boardTask {
	t.Helper()
	w := do(h, req(http.MethodGet, "/api/v1/tasks/"+task.String(), cookie, ""))
	if w.Code != http.StatusOK {
		t.Fatalf("get task = %d %s", w.Code, w.Body)
	}
	return decodeBoardTask(t, w.Body)
}

func createTask(t *testing.T, h http.Handler, cookie, body string) boardTask {
	t.Helper()
	w := do(h, withIdemKey(req(http.MethodPost, "/api/v1/tasks", cookie, body)))
	if w.Code != http.StatusCreated {
		t.Fatalf("create task %s = %d %s", body, w.Code, w.Body)
	}
	return decodeBoardTask(t, w.Body)
}

func patchTask(h http.Handler, task boardTask, cookie, body string) *httptest.ResponseRecorder {
	return do(h, withIfMatch(http.MethodPatch, "/api/v1/tasks/"+task.ID, cookie, body, strconv.Itoa(int(task.Version))))
}

func addProjectPerson(t *testing.T, f *fixture, project, user uuid.UUID, role string) {
	t.Helper()
	f.db.Seed(t, f.tenant, func(tx pgx.Tx) error {
		_, err := tx.Exec(context.Background(), `INSERT INTO project_people (tenant_id, project_id, user_id, role) VALUES ($1, $2, $3, $4)`,
			f.tenant, project, user, role)
		return err
	})
}

func TestBoardMoveTaskWithoutReview(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	div := f.seedDivision(t, f.tenant, "A")
	staff := f.addUser(t, f.tenant, "staff@example.test", "staff")
	sup := f.addUser(t, f.tenant, "sup@example.test", "supervisor")
	f.seedTeam(t, f.tenant, div, "Team A", staff)
	f.seedSupervisor(t, f.tenant, div, sup, f.admin)
	staffC := f.login(t, staff)
	s := f.seedTaskWork(t, f.tenant, div, f.admin, &staff)

	got := getTask(t, h, s.task, staffC)
	if got.ReviewRequired || !got.Permissions.CanMove ||
		!slices.Equal(got.Permissions.MoveTargets, []string{tasks.StatusInProgress, tasks.StatusReview, tasks.StatusDone, tasks.StatusRejected}) {
		t.Fatalf("fresh task = %+v", got)
	}
	if got = moveOK(t, h, s.task, staffC, `{"status":"in_progress"}`); got.Status != tasks.StatusInProgress {
		t.Fatalf("status = %s", got.Status)
	}
	if got = moveOK(t, h, s.task, staffC, `{"status":"done"}`); got.Status != tasks.StatusDone || got.CompletedAt == nil {
		t.Fatalf("done = %+v", got)
	}
	if got = moveOK(t, h, s.task, staffC, `{"status":"todo"}`); got.Status != tasks.StatusTodo || got.CompletedAt != nil {
		t.Fatalf("reopened = %+v", got)
	}
	if got = moveOK(t, h, s.task, staffC, `{"status":"rejected"}`); got.Status != tasks.StatusRejected {
		t.Fatalf("rejected by hand = %+v", got)
	}
	if got = moveOK(t, h, s.task, staffC, `{"status":"todo"}`); got.Status != tasks.StatusTodo || got.CompletedAt != nil {
		t.Fatalf("reopened from rejected = %+v", got)
	}
	got = moveOK(t, h, s.task, staffC, `{"status":"review"}`)
	if got.Status != tasks.StatusReview || len(got.Reviews) != 1 || got.Reviews[0].Status != "pending" || got.Reviews[0].SubmitNotes != nil {
		t.Fatalf("ad hoc review = %+v", got)
	}

	w := do(h, withIdemKey(req(http.MethodPost, "/api/v1/reviews/"+got.Reviews[0].ID+"/notes", staffC, `{"submit_notes":"Check the totals"}`)))
	if w.Code != http.StatusOK {
		t.Fatalf("add note = %d %s", w.Code, w.Body)
	}
	problemOf(t, do(h, withIdemKey(req(http.MethodPost, "/api/v1/reviews/"+got.Reviews[0].ID+"/notes", f.login(t, sup), `{"submit_notes":"x"}`))),
		http.StatusForbidden, authz.CodeForbidden)
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM reviews WHERE id = $1 AND submit_notes = 'Check the totals'`, uuid.MustParse(got.Reviews[0].ID)); n != 1 {
		t.Fatal("note not stored")
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE entity_id = $1 AND action = 'task.move' AND actor_id = $2`, s.task, staff); n != 5 {
		t.Fatalf("task.move audit rows by staff = %d, want 5", n)
	}
}

func TestBoardMoveTaskWithRequiredReview(t *testing.T) {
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

	cur := getTask(t, h, s.task, f.cookie)
	if w := patchTask(h, cur, f.cookie, `{"review_required":true}`); w.Code != http.StatusOK {
		t.Fatalf("require review = %d %s", w.Code, w.Body)
	}
	got := getTask(t, h, s.task, staffC)
	if !got.ReviewRequired || got.Permissions.CanChangeReviewRequired || len(got.Permissions.MoveTargets) != 4 {
		t.Fatalf("required task = %+v", got)
	}
	problemOf(t, patchTask(h, got, staffC, `{"review_required":false}`), http.StatusForbidden, authz.CodeForbidden)
	counts := func() int {
		return f.countRows(t, f.tenant, `SELECT count(*) FROM tasks WHERE id = $1 AND task_counts_done(status, review_required, tenant_id, id)`, s.task)
	}
	queue := func() []string { return listIDs(t, do(h, req(http.MethodGet, "/api/v1/me/reviews", supC, ""))) }

	got = moveOK(t, h, s.task, staffC, `{"status":"done"}`)
	if got.Status != tasks.StatusDone || !got.AwaitingApproval || len(got.Reviews) != 1 || got.Reviews[0].Status != "pending" {
		t.Fatalf("done without approval = %+v", got)
	}
	if counts() != 0 || len(queue()) != 1 {
		t.Fatalf("unapproved done counts %d, queue %v", counts(), queue())
	}
	problemOf(t, do(h, decideReq(got.Reviews[0].ID, staffC, `{"decision":"approve"}`)), http.StatusForbidden, authz.CodeSelfReviewForbidden)
	if w := do(h, decideReq(got.Reviews[0].ID, supC, `{"decision":"approve"}`)); w.Code != http.StatusOK {
		t.Fatalf("approve done task = %d %s", w.Code, w.Body)
	}
	if got = getTask(t, h, s.task, staffC); got.Status != tasks.StatusDone || got.AwaitingApproval || counts() != 1 {
		t.Fatalf("approved = %+v, counts %d", got, counts())
	}

	if got = moveOK(t, h, s.task, staffC, `{"status":"todo"}`); got.Status != tasks.StatusTodo || got.CompletedAt != nil {
		t.Fatalf("reopened from done = %+v", got)
	}
	got = moveOK(t, h, s.task, staffC, `{"status":"review"}`)
	withdrawn := got.Reviews[0].ID
	if got = moveOK(t, h, s.task, staffC, `{"status":"in_progress"}`); got.Status != tasks.StatusInProgress || got.Reviews[0].Status != "withdrawn" {
		t.Fatalf("moved out of review = %+v", got)
	}
	problemOf(t, do(h, decideReq(withdrawn, supC, `{"decision":"approve"}`)), http.StatusConflict, reviews.CodeReviewAlreadyDecided)
	if q := queue(); len(q) != 0 {
		t.Fatalf("withdrawn review still queued: %v", q)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE entity_id = $1 AND action = 'review.withdraw' AND actor_id = $2
		AND before->>'status' = 'pending' AND after->>'status' = 'withdrawn'`, uuid.MustParse(withdrawn), staff); n != 1 {
		t.Fatalf("review.withdraw audit rows = %d", n)
	}

	moveOK(t, h, s.task, staffC, `{"status":"review"}`)
	got = moveOK(t, h, s.task, staffC, `{"status":"done"}`)
	if !got.AwaitingApproval || got.Reviews[0].Status != "pending" || len(got.Reviews) != 3 {
		t.Fatalf("review kept pending in done = %+v", got)
	}
	if w := do(h, decideReq(got.Reviews[0].ID, supC, `{"decision":"request_revision","notes":"Fix totals"}`)); w.Code != http.StatusOK {
		t.Fatalf("request revision = %d %s", w.Code, w.Body)
	}
	if got = getTask(t, h, s.task, staffC); got.Status != tasks.StatusInProgress || !got.RevisionRequested || got.CompletedAt != nil {
		t.Fatalf("after revision request = %+v", got)
	}
	got = moveOK(t, h, s.task, staffC, `{"status":"done"}`)
	if got.RevisionRequested || !got.AwaitingApproval || len(got.Reviews) != 4 || got.Reviews[0].Status != "pending" {
		t.Fatalf("done after revision = %+v", got)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE entity_id = $1 AND action = 'task.move'
		AND before->>'status' = 'done' AND after->>'status' = 'todo' AND (before->>'completed')::boolean AND NOT (after->>'completed')::boolean`, s.task); n != 1 {
		t.Fatalf("reopen audit rows = %d", n)
	}
}

func TestReviewRequiredFromParent(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	div := f.seedDivision(t, f.tenant, "A")
	staff := f.addUser(t, f.tenant, "staff@example.test", "staff")
	sup := f.addUser(t, f.tenant, "sup@example.test", "supervisor")
	f.seedTeam(t, f.tenant, div, "Team A", staff)
	f.seedSupervisor(t, f.tenant, div, sup, f.admin)
	staffC, supC := f.login(t, staff), f.login(t, sup)
	s := f.seedTaskWork(t, f.tenant, div, staff, &staff)

	pp := "/api/v1/projects/" + s.project.String()
	problemOf(t, do(h, withIfMatch(http.MethodPatch, pp, staffC, `{"review_required":true}`, "1")), http.StatusForbidden, authz.CodeForbidden)
	if w := do(h, withIfMatch(http.MethodPatch, pp, supC, `{"review_required":true}`, "1")); w.Code != http.StatusOK {
		t.Fatalf("project review = %d %s", w.Code, w.Body)
	}
	body := `{"division_id":"` + div.String() + `","project_id":"` + s.project.String() + `","title":"Child","assignee_ids":["` + staff.String() + `"]`
	got := createTask(t, h, staffC, body+`}`)
	if !got.ReviewRequired || !got.ReviewRequiredByParent || got.Permissions.CanChangeReviewRequired {
		t.Fatalf("child = %+v", got)
	}
	problemOf(t, patchTask(h, got, staffC, `{"review_required":false}`), http.StatusUnprocessableEntity, tasks.CodeReviewRequiredByParent)
	problemOf(t, patchTask(h, got, supC, `{"review_required":false}`), http.StatusUnprocessableEntity, tasks.CodeReviewRequiredByParent)
	problemOf(t, do(h, withIdemKey(req(http.MethodPost, "/api/v1/tasks", staffC, body+`,"review_required":false}`))),
		http.StatusUnprocessableEntity, tasks.CodeReviewRequiredByParent)
	if moved := moveOK(t, h, uuid.MustParse(got.ID), staffC, `{"status":"done"}`); moved.Status != tasks.StatusDone || !moved.AwaitingApproval {
		t.Fatalf("child moved to done = %+v", moved)
	}
	if old := getTask(t, h, s.task, staffC); old.ReviewRequired {
		t.Fatal("turning on the project requirement changed an existing task")
	}
}

func TestPICCannotDropReviewRequiredByOthers(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	div := f.seedDivision(t, f.tenant, "A")
	staff := f.addUser(t, f.tenant, "staff@example.test", "staff")
	sup := f.addUser(t, f.tenant, "sup@example.test", "supervisor")
	f.seedTeam(t, f.tenant, div, "Team A", staff)
	f.seedSupervisor(t, f.tenant, div, sup, f.admin)
	staffC, supC := f.login(t, staff), f.login(t, sup)
	base := `{"division_id":"` + div.String() + `","title":"T","assignee_ids":["` + staff.String() + `"],"review_required":true}`

	bySup := createTask(t, h, supC, base)
	if !bySup.ReviewRequired {
		t.Fatal("review_required not stored")
	}
	problemOf(t, patchTask(h, getTask(t, h, uuid.MustParse(bySup.ID), staffC), staffC, `{"review_required":false}`),
		http.StatusForbidden, authz.CodeForbidden)
	if w := patchTask(h, getTask(t, h, uuid.MustParse(bySup.ID), supC), supC, `{"review_required":false}`); w.Code != http.StatusOK {
		t.Fatalf("supervisor drops review = %d %s", w.Code, w.Body)
	}

	own := createTask(t, h, staffC, base)
	if !own.Permissions.CanChangeReviewRequired {
		t.Fatal("staff who switched review on cannot switch it off")
	}
	if w := patchTask(h, own, staffC, `{"review_required":false}`); w.Code != http.StatusOK {
		t.Fatalf("staff drops own review = %d %s", w.Code, w.Body)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE entity_id = $1 AND action = 'task.update'
		AND (before->>'review_required')::boolean AND NOT (after->>'review_required')::boolean`, uuid.MustParse(own.ID)); n != 1 {
		t.Fatalf("review_required audit rows = %d", n)
	}
}

func TestBoardMoveByTeamMembers(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	divA, divB := f.seedDivision(t, f.tenant, "A"), f.seedDivision(t, f.tenant, "B")
	staff := f.addUser(t, f.tenant, "staff@example.test", "staff")
	peer := f.addUser(t, f.tenant, "peer@example.test", "staff")
	outsider := f.addUser(t, f.tenant, "out@example.test", "staff")
	f.seedTeam(t, f.tenant, divA, "Team A", staff, peer)
	f.seedTeam(t, f.tenant, divB, "Team B", outsider)
	peerC, outC := f.login(t, peer), f.login(t, outsider)

	s := f.seedTaskWork(t, f.tenant, divA, f.admin, &staff)
	if getTask(t, h, s.task, peerC).Permissions.CanMove {
		t.Fatal("division member outside the project may move a project card")
	}
	problemOf(t, do(h, moveReq(s.task, peerC, `{"status":"in_progress"}`)), http.StatusForbidden, authz.CodeForbidden)
	addProjectPerson(t, f, s.project, peer, "member")
	if got := moveOK(t, h, s.task, peerC, `{"status":"in_progress"}`); got.Status != tasks.StatusInProgress {
		t.Fatalf("project member move = %s", got.Status)
	}

	loose := createTask(t, h, f.login(t, staff), `{"division_id":"`+divA.String()+`","title":"Loose","assignee_ids":["`+staff.String()+`"]}`)
	looseID := uuid.MustParse(loose.ID)
	if got := moveOK(t, h, looseID, peerC, `{"status":"done"}`); got.Status != tasks.StatusDone {
		t.Fatalf("division member move = %s", got.Status)
	}
	problemOf(t, do(h, moveReq(looseID, outC, `{"status":"todo"}`)), http.StatusNotFound, httpx.CodeNotFound)

	other := f.db.SeedTenant(t, "Other")
	otherAdmin := f.addUser(t, other, "admin@other.test", "admin")
	od := f.seedDivision(t, other, "Secret")
	os := f.seedTaskWork(t, other, od, otherAdmin, &otherAdmin)
	problemOf(t, do(h, moveReq(os.task, f.cookie, `{"status":"done"}`)), http.StatusNotFound, httpx.CodeNotFound)
	problemOf(t, do(h, moveReq(looseID, f.cookie, `{"after_id":"`+os.task.String()+`"}`)), http.StatusUnprocessableEntity, tasks.CodeBoardNeighborInvalid)

	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE entity_id = $1 AND action = 'task.move' AND actor_id = $2`, looseID, peer); n != 1 {
		t.Fatalf("audit by real actor = %d", n)
	}
	if n := f.countRows(t, other, `SELECT count(*) FROM tasks WHERE id = $1 AND status = 'todo'`, os.task); n != 1 {
		t.Fatal("other tenant task changed")
	}
}

func boardOrder(t *testing.T, h http.Handler, cookie string, div uuid.UUID, status string) []string {
	t.Helper()
	w := do(h, req(http.MethodGet, "/api/v1/tasks?division_id="+div.String()+"&status="+status+"&sort=board", cookie, ""))
	if w.Code != http.StatusOK {
		t.Fatalf("board column = %d %s", w.Code, w.Body)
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

func TestBoardCardOrder(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	div := f.seedDivision(t, f.tenant, "A")
	staff := f.addUser(t, f.tenant, "staff@example.test", "staff")
	f.seedTeam(t, f.tenant, div, "Team A", staff)
	staffC := f.login(t, staff)
	mk := func(title string) string {
		return createTask(t, h, staffC, `{"division_id":"`+div.String()+`","title":"`+title+`","assignee_ids":["`+staff.String()+`"]}`).ID
	}
	a, b, c := mk("A"), mk("B"), mk("C")
	if got := boardOrder(t, h, staffC, div, "todo"); !slices.Equal(got, []string{a, b, c}) {
		t.Fatalf("initial order = %v", got)
	}
	before := getTask(t, h, uuid.MustParse(c), staffC).Version
	if got := moveOK(t, h, uuid.MustParse(c), staffC, `{"after_id":"`+a+`","before_id":"`+b+`"}`); got.Version != before {
		t.Fatal("reordering changed the version")
	}
	if got := boardOrder(t, h, staffC, div, "todo"); !slices.Equal(got, []string{a, c, b}) {
		t.Fatalf("after move = %v", got)
	}
	moveOK(t, h, uuid.MustParse(b), staffC, `{"before_id":"`+a+`"}`)
	if got := boardOrder(t, h, staffC, div, "todo"); !slices.Equal(got, []string{b, a, c}) {
		t.Fatalf("after move to top = %v", got)
	}
	moveOK(t, h, uuid.MustParse(b), staffC, `{"status":"in_progress","after_id":"`+c+`"}`)
	if got := boardOrder(t, h, staffC, div, "todo"); !slices.Equal(got, []string{a, c}) {
		t.Fatalf("todo after column change = %v", got)
	}
	problemOf(t, do(h, moveReq(uuid.MustParse(a), staffC, `{"after_id":"`+a+`"}`)), http.StatusUnprocessableEntity, tasks.CodeBoardNeighborInvalid)
	problemOf(t, do(h, moveReq(uuid.MustParse(b), staffC, `{"after_id":"`+c+`","before_id":"`+a+`"}`)), http.StatusUnprocessableEntity, tasks.CodeBoardNeighborInvalid)

	var ids []string
	for i := range 8 {
		ids = append(ids, mk("N"+strconv.Itoa(i)))
	}
	var wg sync.WaitGroup
	codes := make([]int, len(ids))
	for i, id := range ids {
		wg.Go(func() {
			codes[i] = do(h, moveReq(uuid.MustParse(id), staffC, `{"after_id":"`+a+`"}`)).Code
		})
	}
	wg.Wait()
	for i, code := range codes {
		if code != http.StatusOK {
			t.Fatalf("concurrent move %d = %d", i, code)
		}
	}
	if n := f.countRows(t, f.tenant, `SELECT count(DISTINCT board_rank) FROM tasks WHERE division_id = $1`, div); n != 11 {
		t.Fatalf("distinct ranks = %d, want 11", n)
	}
	got := boardOrder(t, h, staffC, div, "todo")
	if len(got) != 10 || got[0] != a || got[9] != c {
		t.Fatalf("order after concurrent moves = %v", got)
	}
}

func TestBoardMoveRacesReviewDecision(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	div := f.seedDivision(t, f.tenant, "A")
	staff := f.addUser(t, f.tenant, "staff@example.test", "staff")
	sup := f.addUser(t, f.tenant, "sup@example.test", "supervisor")
	f.seedTeam(t, f.tenant, div, "Team A", staff)
	f.seedSupervisor(t, f.tenant, div, sup, f.admin)
	staffC, supC := f.login(t, staff), f.login(t, sup)
	for range 4 {
		s := f.seedTaskWork(t, f.tenant, div, f.admin, &staff)
		rv := moveOK(t, h, s.task, staffC, `{"status":"review"}`).Reviews[0].ID
		var wg sync.WaitGroup
		var decide, move int
		wg.Go(func() { decide = do(h, decideReq(rv, supC, `{"decision":"request_revision","notes":"fix"}`)).Code })
		wg.Go(func() { move = do(h, moveReq(s.task, staffC, `{"status":"done"}`)).Code })
		wg.Wait()
		if move != http.StatusOK {
			t.Fatalf("move = %d", move)
		}
		got := getTask(t, h, s.task, staffC)
		if got.Status != tasks.StatusDone {
			t.Fatalf("status after the race = %s", got.Status)
		}
		switch decide {
		case http.StatusOK:
			if n := f.countRows(t, f.tenant, `SELECT count(*) FROM reviews WHERE id = $1 AND status = 'revision_requested'`, uuid.MustParse(rv)); n != 1 {
				t.Fatal("decision won but the review is not revision_requested")
			}
		case http.StatusConflict:
			if n := f.countRows(t, f.tenant, `SELECT count(*) FROM reviews WHERE id = $1 AND status = 'withdrawn'`, uuid.MustParse(rv)); n != 1 {
				t.Fatal("move won but the review was not withdrawn")
			}
		default:
			t.Fatalf("decision = %d", decide)
		}
		if n := f.countRows(t, f.tenant, `SELECT count(*) FROM reviews WHERE task_id = $1 AND status = 'pending'`, s.task); n != 0 {
			t.Fatal("pending review left behind")
		}
	}
}
