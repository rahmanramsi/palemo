package server_test

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"
	"uuid"

	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/tasks"
)

func toProject(id uuid.UUID) string { return `{"kpi_id":null,"project_id":"` + id.String() + `"}` }

func toKpi(id uuid.UUID) string { return `{"project_id":null,"kpi_id":"` + id.String() + `"}` }

func undoing(body string) string { return body[:len(body)-1] + `,"undo_context_change":true}` }

func (e *memberEdit) reviewIs(t *testing.T, id uuid.UUID, required bool, by *uuid.UUID) {
	t.Helper()
	if n := e.countRows(t, e.tenant, `SELECT count(*) FROM tasks WHERE id = $1 AND review_required = $2 AND review_required_by IS NOT DISTINCT FROM $3::uuid`,
		id, required, by); n != 1 {
		t.Fatalf("task %s: review_required is not %v by %v", id, required, by)
	}
}

func (e *memberEdit) inProject(t *testing.T, id, project uuid.UUID) {
	t.Helper()
	if n := e.countRows(t, e.tenant, `SELECT count(*) FROM tasks WHERE id = $1 AND project_id = $2 AND kpi_id IS NULL`, id, project); n != 1 {
		t.Fatalf("task %s is not in project %s", id, project)
	}
}

func (e *memberEdit) undoRefused(t *testing.T, id uuid.UUID, who, body string) {
	t.Helper()
	problemOf(t, e.patch(t, id, who, undoing(body)), http.StatusPreconditionFailed, httpx.CodeVersionMismatch)
}

func TestMovingATaskNeverChangesReview(t *testing.T) {
	t.Parallel()
	e := newMemberEdit(t)
	for name, target := range map[string]string{"project": toProject(e.project3), "KPI": toKpi(e.kpi), "nothing": `{"project_id":null,"kpi_id":null}`} {
		for _, who := range []string{"member", "pic", "creator", "sup"} {
			plain := e.task(t, "")
			marked := e.task(t, "review_required = true")
			byPIC := e.task(t, "review_required = true, review_required_by = $2", e.pic)
			for _, body := range []string{target, undoing(toProject(e.project))} {
				for _, id := range []uuid.UUID{plain, marked, byPIC} {
					e.patchOK(t, id, who, body)
				}
				e.reviewIs(t, plain, false, nil)
				e.reviewIs(t, marked, true, nil)
				e.reviewIs(t, byPIC, true, &e.pic)
			}
			e.inProject(t, plain, e.project)
			if n := e.countRows(t, e.tenant, `SELECT count(*) FROM audit_events WHERE entity_id = $1 AND action = 'task.update' AND request_id IS NOT NULL
				AND NOT after ?| ARRAY['review_required', 'review_required_by', 'review_required_by_parent']`, plain); n != 2 {
				t.Fatalf("%s as %s: audit rows = %d", name, who, n)
			}
			e.undoRefused(t, plain, who, toProject(e.project))
		}
	}
}

func TestUndoOfContextChangeRestoresSubtasks(t *testing.T) {
	t.Parallel()
	e := newMemberEdit(t)
	parent := e.task(t, "")
	plain := e.task(t, "parent_task_id = $2", parent)
	done := e.task(t, "parent_task_id = $2, status = 'done', completed_at = now()", parent)
	required := e.task(t, "parent_task_id = $2, review_required = true", parent)
	byPIC := e.task(t, "parent_task_id = $2, review_required = true, review_required_by = $3", parent, e.pic)
	touched := e.task(t, "parent_task_id = $2", parent)
	all := []uuid.UUID{parent, plain, done, required, byPIC, touched}
	e.patchOK(t, parent, "member", toProject(e.project3))
	for _, id := range all {
		e.inProject(t, id, e.project3)
	}
	e.patchOK(t, touched, "sup", `{"review_required":true}`)

	e.patchOK(t, parent, "member", undoing(toProject(e.project)))
	for _, id := range all {
		e.inProject(t, id, e.project)
	}
	for _, id := range []uuid.UUID{parent, plain, done} {
		e.reviewIs(t, id, false, nil)
	}
	e.reviewIs(t, required, true, nil)
	e.reviewIs(t, byPIC, true, &e.pic)
	e.reviewIs(t, touched, true, &e.sup)
	if n := e.countRows(t, e.tenant, `SELECT count(*) FROM audit_events WHERE entity_id = $1 AND action = 'task.update' AND actor_id = $2
		AND before->>'project_id' = $4 AND after->>'project_id' = $5 AND after->>'parent_task_id' = $3`,
		plain, e.member, parent.String(), e.project3.String(), e.project.String()); n != 1 {
		t.Fatalf("sub-task undo audit rows = %d", n)
	}
	problemOf(t, e.patch(t, plain, "member", undoing(toProject(e.project3))), http.StatusUnprocessableEntity, tasks.CodeSubtaskContextLocked)
}

func TestUndoOfContextChangeOnlyByItsMakerWhileUnchanged(t *testing.T) {
	t.Parallel()
	e := newMemberEdit(t)
	back := toProject(e.project)
	moved := func(who string) uuid.UUID {
		t.Helper()
		id := e.task(t, "")
		e.patchOK(t, id, who, toProject(e.project3))
		return id
	}

	others := moved("sup")
	for _, who := range []string{"member", "pic", "mgr", "admin"} {
		e.undoRefused(t, others, who, back)
	}
	for _, who := range []string{"outsider", "foreign"} {
		problemOf(t, e.patch(t, others, who, undoing(back)), http.StatusNotFound, httpx.CodeNotFound)
	}
	e.inProject(t, others, e.project3)

	for name, change := range map[string]func(id uuid.UUID) *httptest.ResponseRecorder{
		"title": func(id uuid.UUID) *httptest.ResponseRecorder { return e.patch(t, id, "sup", `{"title":"X"}`) },
		"review": func(id uuid.UUID) *httptest.ResponseRecorder {
			return e.patch(t, id, "sup", `{"review_required":true}`)
		},
		"status": func(id uuid.UUID) *httptest.ResponseRecorder {
			return e.post(id, "sup", "move", `{"status":"blocked"}`)
		},
	} {
		id := moved("member")
		stale := e.version(t, id)
		wantStatus(t, change(id), http.StatusOK)
		e.undoRefused(t, id, "member", back)
		problemOf(t, do(e.h, withIfMatch(http.MethodPatch, "/api/v1/tasks/"+id.String(), e.cookies["member"], undoing(back), stale)),
			http.StatusPreconditionFailed, httpx.CodeVersionMismatch)
		if e.required(t, id) != (name == "review") {
			t.Fatalf("%s: review changed", name)
		}
	}

	elsewhere := moved("member")
	for _, target := range []string{toProject(e.project2), toKpi(e.kpi), toProject(e.project3)} {
		e.undoRefused(t, elsewhere, "member", target)
	}

	notAMove := e.task(t, "")
	e.undoRefused(t, notAMove, "member", back)
	e.patchOK(t, notAMove, "member", `{"title":"X"}`)
	e.undoRefused(t, notAMove, "member", back)

	combined := moved("member")
	for _, extra := range []string{`"review_required":false`, `"parent_task_id":null`} {
		fieldCode(t, e.patch(t, combined, "member", undoing(back[:len(back)-1]+`,`+extra+`}`)), "undo_context_change", "not_allowed")
	}
	e.inProject(t, combined, e.project3)
}

func TestContextUndoKeepsEveryOtherRule(t *testing.T) {
	t.Parallel()
	e := newMemberEdit(t)
	both := `{"project_id":"` + e.project.String() + `","kpi_id":"` + e.kpi.String() + `"}`
	id := e.task(t, "")
	problemOf(t, e.patch(t, id, "member", both), http.StatusUnprocessableEntity, tasks.CodeTaskParentConflict)
	e.patchOK(t, id, "member", toProject(e.project3))
	problemOf(t, e.patch(t, id, "member", undoing(both)), http.StatusUnprocessableEntity, tasks.CodeTaskParentConflict)
	e.undoRefused(t, id, "member", toKpi(e.kpiB))
	e.undoRefused(t, id, "member", toProject(e.projectB))
	e.inProject(t, id, e.project3)

	closing := e.task(t, "")
	e.patchOK(t, closing, "member", toProject(e.project3))
	e.exec(t, e.tenant, `UPDATE projects SET status = 'cancelled' WHERE id = $1`, e.project)
	problemOf(t, e.patch(t, closing, "member", undoing(toProject(e.project))), http.StatusConflict, tasks.CodeProjectClosed)
	e.exec(t, e.tenant, `UPDATE projects SET status = 'active' WHERE id = $1`, e.project)

	inReview := e.task(t, "")
	e.patchOK(t, inReview, "member", toProject(e.project3))
	wantStatus(t, e.post(inReview, "member", "submit", `{}`), http.StatusOK)
	problemOf(t, e.patch(t, inReview, "member", undoing(toProject(e.project))), http.StatusConflict, tasks.CodeTaskInReview)

	ended := e.task(t, "project_id = NULL, kpi_id = $2", e.kpi)
	e.patchOK(t, ended, "member", toProject(e.project))
	e.exec(t, e.tenant, `UPDATE kpis SET objective_id = (SELECT objective_id FROM kpis WHERE id = $2) WHERE id = $1`, e.kpi, e.oldKpi)
	problemOf(t, e.patch(t, ended, "member", undoing(toKpi(e.kpi))), http.StatusForbidden, authz.CodeObjectiveYearClosed)

	gone := e.task(t, "")
	e.patchOK(t, gone, "member", toProject(e.project3))
	e.exec(t, e.tenant, `DELETE FROM division_members WHERE user_id = $1`, e.member)
	problemOf(t, e.patch(t, gone, "member", undoing(toProject(e.project))), http.StatusNotFound, httpx.CodeNotFound)
}

func TestContextAndReviewFlagsEqualBehaviour(t *testing.T) {
	t.Parallel()
	e := newMemberEdit(t)
	parent := e.task(t, "")
	contexts := map[string]string{
		"project": "", "sub-task": "parent_task_id = '" + parent.String() + "'",
		"kpi": "project_id = NULL, kpi_id = '" + e.kpi.String() + "'", "past year": "project_id = NULL, kpi_id = '" + e.oldKpi.String() + "'",
	}
	statuses := []string{"status = 'todo'", "status = 'review'", "status = 'done', completed_at = now()", "status = 'rejected'"}
	reviews := []string{"", "review_required = true", "review_required = true, review_required_by = '" + e.pic.String() + "'"}
	for name, set := range contexts {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			for _, status := range statuses {
				for i, review := range reviews {
					full := status
					for _, part := range []string{set, review} {
						if part != "" {
							full += ", " + part
						}
					}
					for _, who := range []string{"member", "pic", "creator", "sup", "admin"} {
						label := fmt.Sprintf("%s, %s as %s", status, review, who)
						id := e.task(t, full)
						flags := e.flags(t, id, who)
						w := e.patch(t, id, who, fmt.Sprintf(`{"review_required":%v}`, i == 0))
						if flag := flags["can_change_review_required"]; flag != (w.Code == http.StatusOK) {
							t.Errorf("%s: can_change_review_required = %v but the call gave %d %s", label, flag, w.Code, w.Body)
						}
						if i > 0 {
							continue
						}
						id = e.task(t, full)
						w = e.patch(t, id, who, toProject(e.project2))
						if flag := flags["can_change_context"]; flag != (w.Code == http.StatusOK) {
							t.Errorf("%s: can_change_context = %v but the call gave %d %s", label, flag, w.Code, w.Body)
						}
					}
				}
			}
		})
	}
}
