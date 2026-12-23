package server_test

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"slices"
	"strconv"
	"testing"
	"time"
	"uuid"

	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/reviews"
	"github.com/palemo/palemo/v2/api/internal/tasks"
)

var hiddenFrom = []string{"outsider", "foreign"}

func (e *memberEdit) userID(who string) uuid.UUID {
	return map[string]uuid.UUID{"member": e.member, "pic": e.pic, "creator": e.creator, "support": e.support, "sup": e.sup,
		"mgr": e.mgr, "admin": e.admin, "outsider": e.outsider, "foreign": e.foreign}[who]
}

func (e *memberEdit) create(who, path, extra string) *httptest.ResponseRecorder {
	return do(e.h, withIdemKey(req(http.MethodPost, "/api/v1/"+path, e.cookies[who],
		`{"division_id":"`+e.div.String()+`","title":"T"`+extra+`}`)))
}

func dailySeries() string {
	return `,"frequency":"daily","start_date":"` + jakartaToday().AddDate(0, 0, 1).Format(time.DateOnly) + `"`
}

func reviewersBody(ids ...uuid.UUID) string { return `{"reviewer_ids":` + idList(ids...) + `}` }

func TestNobodyAddsThemselvesAsReviewer(t *testing.T) {
	t.Parallel()
	e := newMemberEdit(t)
	refused := func(name string, w *httptest.ResponseRecorder) {
		t.Helper()
		if w.Code != http.StatusUnprocessableEntity {
			t.Errorf("%s = %d %s", name, w.Code, w.Body)
			return
		}
		problemOf(t, w, http.StatusUnprocessableEntity, tasks.CodeReviewerIsSelf)
	}
	for _, who := range []string{"member", "creator", "sup", "mgr", "admin"} {
		self, parent := e.userID(who), e.task(t, "")
		mine := `,"reviewer_ids":` + idList(e.support, self)
		id := e.task(t, "")
		refused(who+" update", e.patch(t, id, who, reviewersBody(self)))
		refused(who+" update with others", e.patch(t, id, who, reviewersBody(e.support, self)))
		refused(who+" create", e.create(who, "tasks", mine))
		refused(who+" sub-task", e.create(who, "tasks", mine+`,"parent_task_id":"`+parent.String()+`"`))
		refused(who+" series", e.create(who, "recurring-series", mine+dailySeries()))
		if n := e.countRows(t, e.tenant, `SELECT count(*) FROM task_reviewers WHERE user_id = $1`, self); n != 0 {
			t.Fatalf("%s is a reviewer of %d tasks", who, n)
		}

		chooser := "admin"
		if who == "admin" {
			chooser = "mgr"
		}
		e.patchOK(t, id, chooser, reviewersBody(self))
		e.patchOK(t, id, who, reviewersBody(self, e.support))
		e.patchOK(t, id, who, reviewersBody(e.support))
		refused(who+" back after leaving", e.patch(t, id, who, reviewersBody(e.support, self)))
		e.patchOK(t, id, chooser, reviewersBody(self))
		e.patchOK(t, id, who, reviewersBody())
		refused(who+" back after default", e.patch(t, id, who, reviewersBody(self)))
	}
	for _, who := range hiddenFrom {
		problemOf(t, e.patch(t, e.task(t, ""), who, reviewersBody(e.userID(who))), http.StatusNotFound, httpx.CodeNotFound)
	}
}

func TestSeriesReviewersFollowTheSelfRule(t *testing.T) {
	t.Parallel()
	e := newMemberEdit(t)
	s := decodeJSON[seriesBody](t, e.create("sup", "recurring-series", `,"reviewer_ids":`+idList(e.support)+dailySeries()), http.StatusCreated)
	patch := func(who, body string) *httptest.ResponseRecorder {
		v := e.countRows(t, e.tenant, `SELECT version FROM recurring_series WHERE id = $1`, s.ID)
		return do(e.h, withIfMatch(http.MethodPatch, "/api/v1/recurring-series/"+s.ID, e.cookies[who], body, strconv.Itoa(v)))
	}
	for _, who := range []string{"sup", "mgr", "admin"} {
		problemOf(t, patch(who, reviewersBody(e.userID(who))), http.StatusUnprocessableEntity, tasks.CodeReviewerIsSelf)
	}
	wantStatus(t, patch("mgr", reviewersBody(e.sup)), http.StatusOK)
	wantStatus(t, patch("sup", reviewersBody(e.sup, e.support)), http.StatusOK)
	wantStatus(t, patch("sup", `{"assignee_ids":`+idList(e.pic)+`}`), http.StatusOK)
	wantStatus(t, patch("sup", reviewersBody()), http.StatusOK)
	problemOf(t, patch("sup", reviewersBody(e.sup)), http.StatusUnprocessableEntity, tasks.CodeReviewerIsSelf)
}

func TestHandoverDoesNotMakeThePICTheReviewer(t *testing.T) {
	t.Parallel()
	e := newMemberEdit(t)
	handover := `"assignee_id":"` + e.support.String() + `"`
	id := e.task(t, "review_required = true")
	problemOf(t, e.patch(t, id, "pic", `{`+handover+`,"reviewer_ids":`+idList(e.pic)+`}`), http.StatusUnprocessableEntity, tasks.CodeReviewerIsSelf)
	if n := e.countRows(t, e.tenant, `SELECT count(*) FROM tasks WHERE id = $1 AND assignee_id = $2`, id, e.pic); n != 1 {
		t.Fatal("refused handover changed the PIC")
	}
	e.patchOK(t, id, "pic", `{"assignee_ids":`+idList(e.support)+`}`)
	problemOf(t, e.patch(t, id, "pic", reviewersBody(e.pic)), http.StatusUnprocessableEntity, tasks.CodeReviewerIsSelf)
	parent := e.task(t, "")
	problemOf(t, e.create("pic", "tasks", `,`+handover+`,"parent_task_id":"`+parent.String()+`","reviewer_ids":`+idList(e.pic)),
		http.StatusUnprocessableEntity, tasks.CodeReviewerIsSelf)
	problemOf(t, e.create("pic", "tasks", `,`+handover+`,"reviewer_ids":`+idList(e.pic)), http.StatusUnprocessableEntity, tasks.CodeReviewerIsSelf)
	rv, _ := submitOK(t, e.h, id, e.cookies["support"])
	problemOf(t, e.decide(rv, "pic"), http.StatusForbidden, authz.CodeNotAReviewer)
}

func undoDone(status string) string { return `{"status":"` + status + `","undo_move":true}` }

func TestOwnMoveToDoneCanBeUndone(t *testing.T) {
	t.Parallel()
	e := newMemberEdit(t)
	everyone := []string{"member", "pic", "creator", "sup", "mgr", "admin"}
	for _, who := range everyone {
		for _, from := range []string{"backlog", "todo", "in_progress", "blocked"} {
			id := e.task(t, "status = $2", from)
			e.moveOK(t, id, who, "done")
			for _, other := range everyone {
				if other != who {
					problemOf(t, e.post(id, other, "move", undoDone(from)), http.StatusPreconditionFailed, httpx.CodeVersionMismatch)
				}
			}
			for _, other := range hiddenFrom {
				problemOf(t, e.post(id, other, "move", undoDone(from)), http.StatusNotFound, httpx.CodeNotFound)
			}
			wantStatus(t, e.post(id, who, "move", undoDone(from)), http.StatusOK)
			if n := e.countRows(t, e.tenant, `SELECT count(*) FROM tasks WHERE id = $1 AND status = $2 AND completed_at IS NULL`, id, from); n != 1 {
				t.Errorf("%s: undo to %s did not restore the task", who, from)
			}
			if n := e.countRows(t, e.tenant, `SELECT count(*) FROM audit_events WHERE entity_id = $1 AND action = 'task.move' AND actor_id = $2`, id, e.userID(who)); n != 2 {
				t.Errorf("%s: move audit rows = %d", who, n)
			}
			problemOf(t, e.post(id, who, "move", undoDone(from)), http.StatusPreconditionFailed, httpx.CodeVersionMismatch)
		}
	}
}

func TestUndoOfDoneIsNoRightToReopen(t *testing.T) {
	t.Parallel()
	e := newMemberEdit(t)
	refused := func(name string, id uuid.UUID, body string) {
		t.Helper()
		w := e.post(id, "member", "move", body)
		if w.Code != http.StatusPreconditionFailed {
			t.Errorf("%s = %d %s", name, w.Code, w.Body)
		}
		if n := e.countRows(t, e.tenant, `SELECT count(*) FROM tasks WHERE id = $1 AND status = 'done'`, id); n != 1 {
			t.Errorf("%s reopened the task", name)
		}
	}
	mine := func() uuid.UUID {
		id := e.task(t, "status = 'in_progress'")
		e.moveOK(t, id, "member", "done")
		return id
	}

	id := mine()
	problemOf(t, e.post(id, "member", "move", `{"status":"in_progress"}`), http.StatusForbidden, authz.CodeForbidden)
	problemOf(t, e.post(id, "member", "submit", `{}`), http.StatusForbidden, authz.CodeForbidden)
	refused("another status", id, undoDone("todo"))
	refused("rejected", id, undoDone("rejected"))
	refused("no status", id, `{"after_id":null,"status":"done","undo_move":true}`)

	refused("never moved", e.task(t, "status = 'done', completed_at = now()"), undoDone("todo"))

	relabeled := mine()
	wantStatus(t, labelOp(e, t, relabeled, "sup"), http.StatusOK)
	refused("labels changed", relabeled, undoDone("in_progress"))

	archived := mine()
	wantStatus(t, e.post(archived, "sup", "archive", ""), http.StatusOK)
	refused("archived", archived, undoDone("in_progress"))

	redone := mine()
	e.moveOK(t, redone, "sup", "in_progress")
	e.moveOK(t, redone, "sup", "done")
	refused("done again by someone else", redone, undoDone("in_progress"))

	rejected := e.task(t, "")
	e.moveOK(t, rejected, "member", "rejected")
	w := e.post(rejected, "member", "move", undoDone("todo"))
	problemOf(t, w, http.StatusPreconditionFailed, httpx.CodeVersionMismatch)

	decided := e.task(t, "status = 'in_progress', review_required = true")
	e.moveOK(t, decided, "member", "done")
	rv, status := e.latestReview(t, decided)
	if status != reviews.StatusPending {
		t.Fatalf("review after done = %s", status)
	}
	wantStatus(t, e.decide(rv, "sup"), http.StatusOK)
	refused("review decided", decided, undoDone("in_progress"))
}

func TestUndoOfDoneKeepsReviewProjectAndYearRules(t *testing.T) {
	t.Parallel()
	e := newMemberEdit(t)
	id := e.task(t, "status = 'in_progress', review_required = true")
	e.moveOK(t, id, "member", "done")
	wantStatus(t, e.post(id, "member", "move", undoDone("in_progress")), http.StatusOK)
	if _, status := e.latestReview(t, id); status != "withdrawn" || !e.required(t, id) {
		t.Errorf("review after undo = %s, required = %v", status, e.required(t, id))
	}

	project := e.seedProject(t, e.tenant, e.div, e.admin, "Closing")
	inClosed := e.task(t, "status = 'in_progress', project_id = $2", project)
	e.moveOK(t, inClosed, "member", "done")
	e.exec(t, e.tenant, `UPDATE projects SET status = 'completed', completed_at = now() WHERE id = $1`, project)
	problemOf(t, e.post(inClosed, "member", "move", undoDone("in_progress")), http.StatusConflict, tasks.CodeProjectClosed)

	kpi := e.seedKPI(t, e.tenant, e.div, e.seedObjective(t, e.tenant, e.div, e.admin, jakartaToday().Year(), "Ending"), e.admin, nil)
	past := e.task(t, "status = 'in_progress', project_id = NULL, kpi_id = $2", kpi)
	e.moveOK(t, past, "member", "done")
	e.exec(t, e.tenant, `UPDATE objectives SET year = year - 1 WHERE id = (SELECT objective_id FROM kpis WHERE id = $1)`, kpi)
	problemOf(t, e.post(past, "member", "move", undoDone("in_progress")), http.StatusForbidden, authz.CodeObjectiveYearClosed)

	left := e.task(t, "status = 'in_progress'")
	e.moveOK(t, left, "member", "done")
	e.exec(t, e.tenant, `DELETE FROM division_members WHERE user_id = $1`, e.member)
	problemOf(t, e.post(left, "member", "move", undoDone("in_progress")), http.StatusNotFound, httpx.CodeNotFound)
}

func (e *memberEdit) kpiPerms(t *testing.T, kpi uuid.UUID, who string) map[string]bool {
	t.Helper()
	return decodeJSON[struct {
		Permissions map[string]bool `json:"permissions"`
	}](t, do(e.h, req(http.MethodGet, "/api/v1/kpis/"+kpi.String(), e.cookies[who], "")), http.StatusOK).Permissions
}

func TestMembersCreateTasksUnderAKpi(t *testing.T) {
	t.Parallel()
	e := newMemberEdit(t)
	under := func(kpi uuid.UUID) string { return `,"kpi_id":"` + kpi.String() + `"` }
	for _, who := range []string{"member", "pic", "creator", "sup", "mgr", "admin"} {
		id := e.task(t, "project_id = NULL, kpi_id = $2, created_by = $3", e.kpi, e.admin)
		if p := e.flags(t, id, who); p["can_create_subtask"] != true {
			t.Errorf("%s flags = %v", who, p)
		}
		wantStatus(t, e.create(who, "tasks", under(e.kpi)), http.StatusCreated)
		wantStatus(t, e.create(who, "tasks", under(e.kpi)+`,"parent_task_id":"`+id.String()+`"`), http.StatusCreated)
		wantStatus(t, e.create(who, "recurring-series", under(e.kpi)+dailySeries()), http.StatusCreated)
		if n := e.countRows(t, e.tenant, `SELECT count(*) FROM audit_events a JOIN tasks t ON t.id = a.entity_id
			WHERE a.action = 'task.create' AND a.actor_id = $1 AND t.kpi_id = $2`, e.userID(who), e.kpi); n != 2 {
			t.Errorf("%s: create audit rows = %d", who, n)
		}

		staff := slices.Contains([]string{"member", "pic", "creator"}, who)
		perms := e.kpiPerms(t, e.kpi, who)
		if perms["can_create_tasks"] != true || perms["can_edit"] == staff || perms["can_update_actual"] == staff {
			t.Errorf("%s KPI permissions = %v", who, perms)
		}
		for _, body := range []string{`{"actual":5}`, `{"target":7}`} {
			v := e.countRows(t, e.tenant, `SELECT version FROM kpis WHERE id = $1`, e.kpi)
			w := do(e.h, withIfMatch(http.MethodPatch, "/api/v1/kpis/"+e.kpi.String(), e.cookies[who], body, strconv.Itoa(v)))
			if staff != (w.Code == http.StatusForbidden) {
				t.Errorf("%s KPI %s = %d", who, body, w.Code)
			}
		}

		past := e.create(who, "tasks", under(e.oldKpi))
		if e.kpiPerms(t, e.oldKpi, who)["can_create_tasks"] != (who == "admin") {
			t.Errorf("%s may create under a past-year KPI", who)
		}
		if who == "admin" {
			wantStatus(t, past, http.StatusCreated)
		} else {
			problemOf(t, past, http.StatusForbidden, authz.CodeObjectiveYearClosed)
			problemOf(t, e.create(who, "recurring-series", under(e.oldKpi)+dailySeries()), http.StatusForbidden, authz.CodeObjectiveYearClosed)
		}
		if w := e.create(who, "tasks", under(e.kpiB)); w.Code != http.StatusUnprocessableEntity {
			t.Errorf("%s create under another division's KPI = %d", who, w.Code)
		}
	}
	before := e.countRows(t, e.tenant, `SELECT count(*) FROM tasks WHERE kpi_id = $1`, e.kpi)
	for _, who := range hiddenFrom {
		for _, path := range []string{"tasks", "recurring-series"} {
			extra := under(e.kpi)
			if path == "recurring-series" {
				extra += dailySeries()
			}
			if w := e.create(who, path, extra); w.Code/100 != 4 {
				t.Errorf("%s %s = %d", who, path, w.Code)
			}
		}
	}
	if n := e.countRows(t, e.tenant, `SELECT count(*) FROM tasks WHERE kpi_id = $1`, e.kpi); n != before {
		t.Error("someone outside the division created a task under the KPI")
	}
}

func TestDeletingATaskUnderAKpiFollowsTheTaskRule(t *testing.T) {
	t.Parallel()
	e := newMemberEdit(t)
	for _, year := range []string{"open", "past"} {
		kpi := e.kpi
		if year == "past" {
			kpi = e.oldKpi
		}
		for _, who := range []string{"member", "pic", "creator", "sup", "mgr", "admin", "outsider", "foreign"} {
			id := e.task(t, "project_id = NULL, kpi_id = $2", kpi)
			want, code := http.StatusNoContent, ""
			switch {
			case slices.Contains(hiddenFrom, who):
				want, code = http.StatusNotFound, httpx.CodeNotFound
			case who == "member" || who == "pic":
				want, code = http.StatusForbidden, authz.CodeForbidden
			case year == "past" && who != "admin":
				want, code = http.StatusForbidden, authz.CodeObjectiveYearClosed
			}
			if want != http.StatusNotFound {
				if got := e.flags(t, id, who)["can_delete"]; got != (want == http.StatusNoContent) {
					t.Errorf("%s %s: can_delete = %v", year, who, got)
				}
			}
			w := deleteOp(e, t, id, who)
			if w.Code != want {
				t.Errorf("%s %s: delete = %d, want %d", year, who, w.Code, want)
			} else if code != "" {
				problemOf(t, w, want, code)
			}
		}
	}
}

func TestMemberTasksCountForTaskMeasuredKpis(t *testing.T) {
	t.Parallel()
	e := newMemberEdit(t)
	type kpiBody struct {
		Actual     *float64 `json:"actual"`
		TasksDone  int      `json:"tasks_done"`
		TasksTotal int      `json:"tasks_total"`
	}
	for source, want := range map[string][3]float64{"tasks_done": {1, 1, 0}, "tasks_done_percent": {50, 100, 0}} {
		kpi := e.seedKPI(t, e.tenant, e.div, e.objective, e.admin, nil)
		e.exec(t, e.tenant, `UPDATE kpis SET actual_source = $2, actual = NULL WHERE id = $1`, kpi, source)
		read := func(step string, want float64) {
			t.Helper()
			got := decodeJSON[kpiBody](t, do(e.h, req(http.MethodGet, "/api/v1/kpis/"+kpi.String(), e.cookies["member"], "")), http.StatusOK)
			if got.Actual == nil && want != 0 || got.Actual != nil && *got.Actual != want {
				t.Errorf("%s %s: %+v, want %v", source, step, fmt.Sprint(got.Actual, got.TasksDone, got.TasksTotal), want)
			}
		}
		create := func(status string) string {
			return decodeJSON[struct {
				ID string `json:"id"`
			}](t, e.create("member", "tasks", `,"kpi_id":"`+kpi.String()+`","status":"`+status+`"`), http.StatusCreated).ID
		}
		done, open := create("done"), create("todo")
		read("one of two done", want[0])
		wantStatus(t, deleteOp(e, t, uuid.MustParse(open), "member"), http.StatusNoContent)
		read("open task deleted", want[1])
		wantStatus(t, deleteOp(e, t, uuid.MustParse(done), "member"), http.StatusNoContent)
		read("done task deleted", want[2])
	}
}
