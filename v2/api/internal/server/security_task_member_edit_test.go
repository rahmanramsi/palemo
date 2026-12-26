package server_test

import (
	"encoding/json/v2"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"slices"
	"strconv"
	"testing"
	"time"
	"uuid"

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/reviews"
	"github.com/palemo/palemo/v2/api/internal/server"
	"github.com/palemo/palemo/v2/api/internal/tasks"
)

type memberEdit struct {
	*fixture
	h                                         http.Handler
	div, divB                                 uuid.UUID
	member, pic, support, creator, sup, mgr   uuid.UUID
	outsider, foreign                         uuid.UUID
	project, project2, objective, kpi, oldKpi uuid.UUID
	project3, kpiB, projectB, tag             uuid.UUID
	cookies                                   map[string]string
}

func newMemberEdit(t *testing.T) *memberEdit {
	t.Helper()
	f := newFixture(t)
	e := &memberEdit{fixture: f, h: f.handler(t, handlers.New(f.deps()), server.Options{})}
	e.div, e.divB = f.seedDivision(t, f.tenant, "A"), f.seedDivision(t, f.tenant, "B")
	staff := func(name string, div uuid.UUID, role string) uuid.UUID {
		id := f.addUser(t, f.tenant, name+"@example.test", "staff")
		f.addMember(t, f.tenant, div, id, role)
		return id
	}
	e.member, e.pic = staff("member", e.div, "staff"), staff("pic", e.div, "staff")
	e.support, e.creator = staff("support", e.div, "staff"), staff("creator", e.div, "staff")
	e.sup, e.outsider = staff("sup", e.div, "supervisor"), staff("out", e.divB, "supervisor")
	e.mgr = f.addUser(t, f.tenant, "mgr@example.test", "manager")
	other := f.db.SeedTenant(t, "Other")
	e.foreign = f.addUser(t, other, "admin@other.test", "admin")
	e.cookies = map[string]string{"admin": f.cookie, "foreign": f.loginIn(t, other, e.foreign)}
	for name, id := range map[string]uuid.UUID{"member": e.member, "pic": e.pic, "creator": e.creator, "sup": e.sup,
		"mgr": e.mgr, "outsider": e.outsider, "support": e.support} {
		e.cookies[name] = f.login(t, id)
	}
	e.project = f.seedProject(t, f.tenant, e.div, f.admin, "P1")
	e.project2 = f.seedProject(t, f.tenant, e.div, f.admin, "P2")
	e.projectB = f.seedProject(t, f.tenant, e.divB, f.admin, "PB")
	e.project3 = f.seedProject(t, f.tenant, e.div, f.admin, "PR")
	year := jakartaToday().Year()
	e.objective = f.seedObjective(t, f.tenant, e.div, f.admin, year, "Now")
	e.kpi = f.seedKPI(t, f.tenant, e.div, e.objective, f.admin, nil)
	e.oldKpi = f.seedKPI(t, f.tenant, e.div, f.seedObjective(t, f.tenant, e.div, f.admin, year-1, "Old"), f.admin, nil)
	e.kpiB = f.seedKPI(t, f.tenant, e.divB, f.seedObjective(t, f.tenant, e.divB, f.admin, year, "B"), f.admin, nil)
	e.tag = uuid.NewV7()
	f.exec(t, f.tenant, `INSERT INTO task_labels (id, tenant_id, division_id, name, color, created_by) VALUES ($1, $2, $3, 'Tag', 'red', $4)`,
		e.tag, f.tenant, e.div, f.admin)
	return e
}

func (e *memberEdit) task(t *testing.T, set string, args ...any) uuid.UUID {
	t.Helper()
	id := uuid.NewV7()
	e.exec(t, e.tenant, `INSERT INTO tasks (id, tenant_id, division_id, project_id, title, assignee_id, created_by, number)
		VALUES ($1, $2, $3, $4, 'Work', $5, $6, (('x' || substr(md5(random()::text), 1, 13))::bit(52)::bigint + 1))`,
		id, e.tenant, e.div, e.project, e.pic, e.creator)
	if set != "" {
		e.exec(t, e.tenant, `UPDATE tasks SET `+set+` WHERE id = $1`, append([]any{id}, args...)...)
	}
	return id
}

func (e *memberEdit) version(t *testing.T, id uuid.UUID) string {
	t.Helper()
	return strconv.Itoa(e.countRows(t, e.tenant, `SELECT version FROM tasks WHERE id = $1`, id))
}

func (e *memberEdit) patch(t *testing.T, id uuid.UUID, who, body string) *httptest.ResponseRecorder {
	t.Helper()
	return do(e.h, withIfMatch(http.MethodPatch, "/api/v1/tasks/"+id.String(), e.cookies[who], body, e.version(t, id)))
}

func (e *memberEdit) patchOK(t *testing.T, id uuid.UUID, who, body string) picTask {
	t.Helper()
	return decodeTask(t, e.patch(t, id, who, body), http.StatusOK)
}

func (e *memberEdit) post(id uuid.UUID, who, action, body string) *httptest.ResponseRecorder {
	return do(e.h, withIdemKey(req(http.MethodPost, "/api/v1/tasks/"+id.String()+"/"+action, e.cookies[who], body)))
}

func (e *memberEdit) required(t *testing.T, id uuid.UUID) bool {
	t.Helper()
	return e.countRows(t, e.tenant, `SELECT count(*) FROM tasks WHERE id = $1 AND review_required`, id) == 1
}

func (e *memberEdit) flags(t *testing.T, id uuid.UUID, who string) map[string]any {
	t.Helper()
	w := do(e.h, req(http.MethodGet, "/api/v1/tasks/"+id.String(), e.cookies[who], ""))
	var out struct {
		Permissions map[string]any `json:"permissions"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &out); err != nil || w.Code != http.StatusOK {
		t.Fatalf("get as %s = %d %v %s", who, w.Code, err, w.Body)
	}
	return out.Permissions
}

type memberOp struct {
	name  string
	flag  string
	set   string
	allow []string
	run   func(e *memberEdit, t *testing.T, id uuid.UUID, who string) *httptest.ResponseRecorder
}

func patchOp(body func(e *memberEdit) string) func(*memberEdit, *testing.T, uuid.UUID, string) *httptest.ResponseRecorder {
	return func(e *memberEdit, t *testing.T, id uuid.UUID, who string) *httptest.ResponseRecorder {
		t.Helper()
		return e.patch(t, id, who, body(e))
	}
}

func patchText(body string) func(*memberEdit, *testing.T, uuid.UUID, string) *httptest.ResponseRecorder {
	return patchOp(func(*memberEdit) string { return body })
}

func postOp(action, body string) func(*memberEdit, *testing.T, uuid.UUID, string) *httptest.ResponseRecorder {
	return func(e *memberEdit, _ *testing.T, id uuid.UUID, who string) *httptest.ResponseRecorder {
		return e.post(id, who, action, body)
	}
}

func labelOp(e *memberEdit, _ *testing.T, id uuid.UUID, who string) *httptest.ResponseRecorder {
	return e.post(id, who, "labels", `{"label_ids":["`+e.tag.String()+`"]}`)
}

func deleteOp(e *memberEdit, _ *testing.T, id uuid.UUID, who string) *httptest.ResponseRecorder {
	return do(e.h, req(http.MethodDelete, "/api/v1/tasks/"+id.String(), e.cookies[who], ""))
}

func parentOp(e *memberEdit, t *testing.T, id uuid.UUID, who string) *httptest.ResponseRecorder {
	t.Helper()
	return e.patch(t, id, who, `{"parent_task_id":"`+e.task(t, "").String()+`"}`)
}

func runMemberOps(t *testing.T, ops []memberOp) {
	t.Helper()
	e := newMemberEdit(t)
	for _, op := range ops {
		for _, who := range []string{"member", "pic", "creator", "sup", "mgr", "admin", "outsider", "foreign"} {
			id := e.task(t, op.set)
			hidden := who == "outsider" || who == "foreign"
			allowed := slices.Contains(op.allow, who)
			if op.flag != "" && !hidden {
				if got := e.flags(t, id, who)[op.flag]; got != allowed {
					t.Errorf("%s as %s: flag %s = %v, want %v", op.name, who, op.flag, got, allowed)
				}
			}
			w := op.run(e, t, id, who)
			switch {
			case hidden && w.Code != http.StatusNotFound:
				t.Errorf("%s as %s = %d, want 404: %s", op.name, who, w.Code, w.Body)
			case !hidden && allowed && w.Code/100 != 2:
				t.Errorf("%s as %s = %d, want success: %s", op.name, who, w.Code, w.Body)
			case !hidden && !allowed && w.Code != http.StatusForbidden:
				t.Errorf("%s as %s = %d, want 403: %s", op.name, who, w.Code, w.Body)
			}
		}
	}
}

var (
	everyMember  = []string{"member", "pic", "creator", "sup", "mgr", "admin"}
	taskManagers = []string{"creator", "sup", "mgr", "admin"}
	taskTeam     = []string{"pic", "creator", "sup", "mgr", "admin"}
)

func TestDivisionMembersChangeOpenTasks(t *testing.T) {
	t.Parallel()
	runMemberOps(t, []memberOp{
		{"title", "can_edit", "", everyMember, patchText(`{"title":"New"}`)},
		{"description", "can_edit", "", everyMember, patchText(`{"description":"Text"}`)},
		{"priority", "can_edit", "", everyMember, patchText(`{"priority":"high"}`)},
		{"dates", "can_edit", "", everyMember, patchText(`{"start_date":"2026-12-01","due_date":"2026-12-31"}`)},
		{"primary PIC", "can_edit", "", everyMember, patchOp(func(e *memberEdit) string { return `{"assignee_id":"` + e.support.String() + `"}` })},
		{"all PICs", "can_edit", "", everyMember, patchOp(func(e *memberEdit) string { return `{"assignee_ids":` + idList(e.support, e.member) + `}` })},
		{"no PIC", "can_edit", "", everyMember, patchText(`{"assignee_id":null}`)},
		{"project", "can_edit", "", everyMember, patchOp(func(e *memberEdit) string { return `{"project_id":"` + e.project2.String() + `"}` })},
		{"link KPI", "can_edit", "", everyMember, patchOp(func(e *memberEdit) string { return `{"project_id":null,"kpi_id":"` + e.kpi.String() + `"}` })},
		{"reviewers", "can_set_reviewers", "", everyMember, patchOp(func(e *memberEdit) string { return `{"reviewer_ids":` + idList(e.support) + `}` })},
		{"status", "can_change_status", "", everyMember, patchText(`{"status":"in_progress"}`)},
		{"review on", "can_change_review_required", "", everyMember, patchText(`{"review_required":true}`)},
		{"move", "can_move", "", everyMember, postOp("move", `{"status":"done"}`)},
		{"submit", "can_submit", "", everyMember, postOp("submit", `{}`)},
	})
}

func TestOtherTaskRulesStayNarrow(t *testing.T) {
	t.Parallel()
	runMemberOps(t, []memberOp{
		{"delete", "can_delete", "", taskManagers, deleteOp},
		{"set parent", "can_set_parent", "", taskManagers, parentOp},
		{"remove parent", "", "", taskManagers, patchText(`{"parent_task_id":null}`)},
		{"review off", "can_change_review_required", "review_required = true", taskManagers, patchText(`{"review_required":false}`)},
		{"labels", "can_label", "", taskTeam, labelOp},
		{"archive", "can_archive", "status = 'done', completed_at = now()", taskTeam, postOp("archive", "")},
		{"unarchive", "can_archive", "status = 'done', completed_at = now(), archived_at = now(), archived_by = created_by", taskTeam, postOp("unarchive", "")},
		{"reopen", "can_move", "status = 'done', completed_at = now()", taskTeam, postOp("move", `{"status":"todo"}`)},
		{"submit done", "can_submit", "status = 'done', completed_at = now()", taskTeam, postOp("submit", `{}`)},
		{"comment", "", "", taskTeam, postOp("comments", `{"body":"Hi"}`)},
		{"add follower", "", "", []string{"pic", "sup", "admin"}, func(e *memberEdit, _ *testing.T, id uuid.UUID, who string) *httptest.ResponseRecorder {
			return do(e.h, req(http.MethodPut, "/api/v1/tasks/"+id.String()+"/followers/"+e.support.String(), e.cookies[who], ""))
		}},
		{"timer", "can_track_time", "", []string{"pic"}, func(e *memberEdit, _ *testing.T, id uuid.UUID, who string) *httptest.ResponseRecorder {
			return do(e.h, startTimerReq(e.cookies[who], id))
		}},
		{"KPI target", "", "", []string{"sup", "mgr", "admin"}, func(e *memberEdit, t *testing.T, _ uuid.UUID, who string) *httptest.ResponseRecorder {
			t.Helper()
			v := e.countRows(t, e.tenant, `SELECT version FROM kpis WHERE id = $1`, e.kpi)
			return do(e.h, withIfMatch(http.MethodPatch, "/api/v1/kpis/"+e.kpi.String(), e.cookies[who], `{"target":5}`, strconv.Itoa(v)))
		}},
		{"objective", "", "", []string{"sup", "mgr", "admin"}, func(e *memberEdit, t *testing.T, _ uuid.UUID, who string) *httptest.ResponseRecorder {
			t.Helper()
			v := e.countRows(t, e.tenant, `SELECT version FROM objectives WHERE id = $1`, e.objective)
			return do(e.h, withIfMatch(http.MethodPatch, "/api/v1/objectives/"+e.objective.String(), e.cookies[who], `{"name":"N"}`, strconv.Itoa(v)))
		}},
	})
}

func TestRecurringSeriesRulesStayNarrow(t *testing.T) {
	t.Parallel()
	e := newMemberEdit(t)
	start := jakartaToday().AddDate(0, 0, 1).Format(time.DateOnly)
	create := func(extra string) *httptest.ResponseRecorder {
		return do(e.h, withIdemKey(req(http.MethodPost, "/api/v1/recurring-series", e.cookies["creator"],
			`{"division_id":"`+e.div.String()+`","title":"Daily","frequency":"daily","start_date":"`+start+`"`+extra+`}`)))
	}
	problemOf(t, create(`,"assignee_ids":`+idList(e.creator)+`,"reviewer_ids":`+idList(e.support)), http.StatusForbidden, authz.CodeForbidden)
	s := decodeJSON[seriesBody](t, create(`,"assignee_ids":`+idList(e.pic)), http.StatusCreated)
	path := "/api/v1/recurring-series/" + s.ID
	for _, who := range []string{"member", "pic"} {
		problemOf(t, do(e.h, withIfMatch(http.MethodPatch, path, e.cookies[who], `{"title":"X"}`, "1")), http.StatusForbidden, authz.CodeForbidden)
		problemOf(t, do(e.h, withIdemKey(req(http.MethodPost, path+"/end", e.cookies[who], ""))), http.StatusForbidden, authz.CodeForbidden)
		if got := decodeJSON[seriesBody](t, do(e.h, req(http.MethodGet, path, e.cookies[who], "")), http.StatusOK); got.CanManage {
			t.Errorf("%s can_manage", who)
		}
	}
	wantStatus(t, do(e.h, withIfMatch(http.MethodPatch, path, e.cookies["creator"], `{"title":"X"}`, "1")), http.StatusOK)
}

func TestTaskFlagsEqualBehaviourInEveryState(t *testing.T) {
	t.Parallel()
	ops := []memberOp{
		{"title", "can_edit", "", nil, patchText(`{"title":"New"}`)},
		{"status", "can_change_status", "", nil, patchText(`{"status":"blocked"}`)},
		{"reviewers", "can_set_reviewers", "", nil, patchOp(func(e *memberEdit) string { return `{"reviewer_ids":` + idList(e.support) + `}` })},
		{"move", "can_move", "", nil, postOp("move", `{"status":"blocked"}`)},
		{"submit", "can_submit", "", nil, postOp("submit", `{}`)},
		{"delete", "can_delete", "", nil, deleteOp},
		{"parent", "can_set_parent", "", nil, parentOp},
		{"labels", "can_label", "", nil, labelOp},
	}
	states := map[string]string{
		"todo": "", "review": "status = 'review'", "done": "status = 'done', completed_at = now()", "rejected": "status = 'rejected'",
		"archived": "status = 'done', completed_at = now(), archived_at = now(), archived_by = created_by",
	}
	for _, closed := range []bool{false, true} {
		t.Run(fmt.Sprintf("project_closed=%v", closed), func(t *testing.T) {
			t.Parallel()
			e := newMemberEdit(t)
			project := e.project
			if closed {
				project = e.seedProject(t, e.tenant, e.div, e.admin, "Closed")
				e.exec(t, e.tenant, `UPDATE projects SET status = 'cancelled' WHERE id = $1`, project)
			}
			for state, set := range states {
				if set != "" {
					set += ", "
				}
				set += "project_id = $2"
				stateOps := append(slices.Clone(ops), memberOp{"archive", "can_archive", "", nil, postOp("archive", "")})
				if state == "archived" {
					stateOps[len(stateOps)-1].run = postOp("unarchive", "")
				}
				for _, who := range []string{"member", "pic", "creator", "sup"} {
					for _, op := range stateOps {
						id := e.task(t, set, project)
						flag := e.flags(t, id, who)[op.flag]
						if w := op.run(e, t, id, who); flag != (w.Code/100 == 2) {
							t.Errorf("%s %s as %s: %s = %v but the call gave %d %s", state, op.name, who, op.flag, flag, w.Code, w.Body)
						}
					}
				}
			}
		})
	}
}

func TestTaskEditGuards(t *testing.T) {
	t.Parallel()
	e := newMemberEdit(t)
	id := e.task(t, "")
	path := "/api/v1/tasks/" + id.String()
	problemOf(t, do(e.h, withIfMatch(http.MethodPatch, path, e.cookies["member"], `{"title":"X"}`, "9")), http.StatusPreconditionFailed, httpx.CodeVersionMismatch)
	problemOf(t, e.patch(t, id, "member", `{"project_id":null,"kpi_id":"`+e.oldKpi.String()+`"}`), http.StatusForbidden, authz.CodeObjectiveYearClosed)
	fieldCode(t, e.patch(t, id, "member", `{"project_id":null,"kpi_id":"`+e.kpiB.String()+`"}`), "kpi_id", "not_found")
	problemOf(t, e.patch(t, id, "mgr", `{"project_id":null,"kpi_id":"`+e.kpiB.String()+`"}`), http.StatusUnprocessableEntity, tasks.CodeParentDivisionMismatch)
	fieldCode(t, e.patch(t, id, "member", `{"project_id":"`+e.projectB.String()+`"}`), "project_id", "not_found")
	old := e.task(t, "project_id = NULL, kpi_id = $2", e.oldKpi)
	problemOf(t, e.patch(t, old, "member", `{"kpi_id":null}`), http.StatusForbidden, authz.CodeObjectiveYearClosed)
	e.patchOK(t, old, "admin", `{"kpi_id":null}`)

	inReview := e.task(t, "status = 'review'")
	for _, body := range []string{`{"title":"X"}`, `{"description":"X"}`, `{"priority":"high"}`, `{"due_date":"2026-12-31"}`, `{"assignee_id":null}`,
		`{"assignee_ids":` + idList(e.member) + `}`, `{"project_id":null}`, `{"parent_task_id":null}`} {
		problemOf(t, e.patch(t, inReview, "member", body), http.StatusConflict, tasks.CodeTaskInReview)
	}
	for _, st := range []string{"status = 'done', completed_at = now()", "status = 'rejected'"} {
		closed := e.task(t, st)
		problemOf(t, e.patch(t, closed, "member", `{"title":"X"}`), http.StatusConflict, tasks.CodeTaskClosed)
		problemOf(t, e.patch(t, closed, "sup", `{"reviewer_ids":[]}`), http.StatusConflict, tasks.CodeTaskClosed)
	}

	e.exec(t, e.tenant, `UPDATE projects SET status = 'completed', completed_at = now() WHERE id = $1`, e.project2)
	problemOf(t, e.patch(t, id, "member", `{"project_id":"`+e.project2.String()+`"}`), http.StatusConflict, tasks.CodeProjectClosed)
	done := e.task(t, "status = 'done', completed_at = now(), project_id = $2", e.project2)
	problemOf(t, labelOp(e, t, done, "sup"), http.StatusConflict, tasks.CodeProjectClosed)
	problemOf(t, e.post(done, "sup", "archive", ""), http.StatusConflict, tasks.CodeProjectClosed)

	e.patchOK(t, id, "member", `{"title":"Renamed"}`)
	if n := e.countRows(t, e.tenant, `SELECT count(*) FROM audit_events WHERE entity_id = $1 AND action = 'task.update' AND actor_id = $2
		AND request_id IS NOT NULL AND before->>'title' = 'Work' AND after->>'title' = 'Renamed'`, id, e.member); n != 1 {
		t.Fatalf("title audit rows = %d", n)
	}
	e.exec(t, e.tenant, `DELETE FROM division_members WHERE user_id = $1`, e.member)
	problemOf(t, e.patch(t, id, "member", `{"title":"X"}`), http.StatusNotFound, httpx.CodeNotFound)
	problemOf(t, e.post(id, "member", "move", `{"status":"done"}`), http.StatusNotFound, httpx.CodeNotFound)
	e.exec(t, e.tenant, `UPDATE users SET deactivated_at = now() WHERE id = $1`, e.support)
	wantStatus(t, e.patch(t, id, "support", `{"title":"X"}`), http.StatusUnauthorized)
	problemOf(t, e.patch(t, id, "pic", `{"assignee_id":"`+e.support.String()+`"}`), http.StatusUnprocessableEntity, tasks.CodeAssigneeNotInDivision)
	problemOf(t, e.patch(t, id, "pic", `{"reviewer_ids":`+idList(e.member)+`}`), http.StatusUnprocessableEntity, tasks.CodeReviewerNotAllowed)
}

func TestRequiredReviewIsNotShed(t *testing.T) {
	t.Parallel()
	e := newMemberEdit(t)
	off := `{"review_required":false}`
	refused := func(id uuid.UUID, who string) {
		t.Helper()
		problemOf(t, e.patch(t, id, who, off), http.StatusForbidden, authz.CodeForbidden)
		if e.flags(t, id, who)["can_change_review_required"] != false || !e.required(t, id) {
			t.Fatalf("%s may drop the review", who)
		}
	}
	moved := e.task(t, "review_required = true, project_id = $2", e.project3)
	e.patchOK(t, moved, "member", `{"project_id":"`+e.project.String()+`"}`)
	refused(moved, "member")
	refused(moved, "pic")
	e.patchOK(t, moved, "member", `{"project_id":null,"kpi_id":"`+e.kpi.String()+`"}`)
	refused(moved, "member")

	self := e.task(t, "")
	e.patchOK(t, self, "pic", `{"review_required":true}`)
	e.patchOK(t, self, "pic", off)
	e.patchOK(t, self, "pic", `{"review_required":true}`)
	refused(self, "member")
	e.patchOK(t, self, "pic", toProject(e.project3))
	e.reviewIs(t, self, true, &e.pic)
	e.patchOK(t, self, "pic", `{"project_id":null,"review_required":false}`)
	e.reviewIs(t, self, false, nil)

	parent := e.task(t, "project_id = $2", e.project2)
	child := e.task(t, "project_id = $2, parent_task_id = $3, review_required = true, review_required_by = $4", e.project2, parent, e.pic)
	e.patchOK(t, parent, "member", toProject(e.project3))
	e.reviewIs(t, parent, false, nil)
	e.reviewIs(t, child, true, &e.pic)
	refused(child, "member")
	problemOf(t, e.patch(t, child, "member", `{"project_id":null}`), http.StatusUnprocessableEntity, tasks.CodeSubtaskContextLocked)
	e.patchOK(t, child, "creator", `{"parent_task_id":null}`)
	refused(child, "member")
	e.patchOK(t, child, "pic", off)

	swap := e.task(t, "review_required = true, project_id = $2, created_by = $3", e.project2, e.pic)
	refused(swap, "pic")
	joining := e.task(t, "review_required = true, project_id = $2", e.project2)
	problemOf(t, e.patch(t, joining, "creator", `{"review_required":false,"assignee_id":"`+e.creator.String()+`"}`), http.StatusForbidden, authz.CodeForbidden)
}

func (e *memberEdit) decide(review, who string) *httptest.ResponseRecorder {
	return do(e.h, decideReq(review, e.cookies[who], `{"decision":"approve"}`))
}

func TestNobodyDecidesOwnWorkAfterMemberEdits(t *testing.T) {
	t.Parallel()
	e := newMemberEdit(t)

	id := e.task(t, "")
	rv, _ := submitOK(t, e.h, id, e.cookies["member"])
	problemOf(t, e.patch(t, id, "pic", `{"reviewer_ids":`+idList(e.pic)+`}`), http.StatusUnprocessableEntity, tasks.CodeReviewerIsPIC)
	e.patchOK(t, id, "creator", `{"reviewer_ids":`+idList(e.member)+`}`)
	problemOf(t, e.decide(rv, "member"), http.StatusForbidden, authz.CodeSelfReviewForbidden)
	problemOf(t, e.decide(rv, "pic"), http.StatusForbidden, authz.CodeSelfReviewForbidden)
	if slices.Contains(pendingQueueIDs(t, e.h, e.cookies["member"], e.div), rv) {
		t.Fatal("the submitter has the review in the queue")
	}
	e.patchOK(t, id, "pic", `{"reviewer_ids":`+idList(e.support)+`}`)
	problemOf(t, e.decide(rv, "sup"), http.StatusForbidden, authz.CodeNotAReviewer)
	e.patchOK(t, id, "member", `{"reviewer_ids":`+idList(e.creator)+`}`)
	problemOf(t, e.decide(rv, "support"), http.StatusForbidden, authz.CodeNotAReviewer)
	if n := e.countRows(t, e.tenant, `SELECT count(*) FROM audit_events WHERE entity_id = $1 AND action = 'review.reroute' AND actor_id = $2
		AND before->'reviewer_ids' = $3::jsonb AND after->'reviewer_ids' = $4::jsonb`,
		uuid.MustParse(rv), e.member, idList(e.support), idList(e.creator)); n != 1 {
		t.Fatalf("reroute between task reviewers audited %d times", n)
	}
	e.patchOK(t, id, "member", `{"reviewer_ids":[]}`)
	if n := e.countRows(t, e.tenant, `SELECT count(*) FROM reviews WHERE id = $1 AND reviewer_pool = 'supervisors'`, uuid.MustParse(rv)); n != 1 {
		t.Fatal("back to default did not reroute")
	}
	wantStatus(t, e.decide(rv, "sup"), http.StatusOK)

	both := e.task(t, "")
	e.patchOK(t, both, "member", `{"reviewer_ids":`+idList(e.support)+`}`)
	problemOf(t, e.patch(t, both, "member", `{"assignee_id":"`+e.support.String()+`"}`), http.StatusUnprocessableEntity, tasks.CodeReviewerIsPIC)
	e.patchOK(t, both, "member", `{"reviewer_ids":`+idList(e.support, e.creator)+`}`)
	e.patchOK(t, both, "member", `{"assignee_id":"`+e.support.String()+`"}`)
	rv, scope := submitOK(t, e.h, both, e.cookies["member"])
	if scope != string(reviews.PoolDesignated) || slices.Contains(pendingQueueIDs(t, e.h, e.cookies["support"], e.div), rv) ||
		!slices.Contains(pendingQueueIDs(t, e.h, e.cookies["creator"], e.div), rv) {
		t.Fatalf("scope = %s", scope)
	}
	problemOf(t, e.decide(rv, "support"), http.StatusForbidden, authz.CodeSelfReviewForbidden)

	swapped := e.task(t, "review_required = true")
	e.patchOK(t, swapped, "creator", `{"assignee_id":"`+e.member.String()+`","reviewer_ids":`+idList(e.pic)+`}`)
	rv, _ = submitOK(t, e.h, swapped, e.cookies["pic"])
	problemOf(t, e.decide(rv, "pic"), http.StatusForbidden, authz.CodeSelfReviewForbidden)
	moved := e.post(swapped, "pic", "move", `{"status":"done"}`)
	wantStatus(t, moved, http.StatusOK)
	problemOf(t, e.decide(rv, "pic"), http.StatusForbidden, authz.CodeSelfReviewForbidden)
	problemOf(t, e.decide(rv, "member"), http.StatusForbidden, authz.CodeSelfReviewForbidden)
}

func (p picTask) picIDs() []string {
	out := make([]string, 0, len(p.Assignees))
	for _, a := range p.Assignees {
		out = append(out, a.ID)
	}
	return out
}

func TestPrimaryPICChange(t *testing.T) {
	t.Parallel()
	e := newMemberEdit(t)
	id := e.task(t, "")
	set := func(who string, body string, want ...uuid.UUID) {
		t.Helper()
		ids := make([]string, 0, len(want))
		for _, w := range want {
			ids = append(ids, w.String())
		}
		got := e.patchOK(t, id, who, body)
		if !slices.Equal(got.picIDs(), ids) || len(want) > 0 && (!got.Assignees[0].IsPrimary || *got.AssigneeID != ids[0]) {
			t.Fatalf("%s: PICs = %v, want %v", body, got.picIDs(), ids)
		}
	}
	one := func(u uuid.UUID) string { return `{"assignee_id":"` + u.String() + `"}` }
	running := func(u uuid.UUID) int {
		t.Helper()
		return e.countRows(t, e.tenant, `SELECT count(*) FROM time_entries WHERE task_id = $1 AND user_id = $2 AND ended_at IS NULL`, id, u)
	}
	set("member", `{"assignee_ids":`+idList(e.pic, e.support, e.creator)+`}`, e.pic, e.support, e.creator)
	if w := do(e.h, startTimerReq(e.cookies["pic"], id)); w.Code/100 != 2 {
		t.Fatalf("start = %d %s", w.Code, w.Body)
	}
	set("member", one(e.creator), e.creator, e.pic, e.support)
	if running(e.pic) != 1 {
		t.Fatal("the timer of a demoted PIC stopped")
	}
	if n := e.countRows(t, e.tenant, `SELECT count(*) FROM audit_events WHERE entity_id = $1 AND action = 'task.update' AND actor_id = $2
		AND before->'assignee_ids' = $3::jsonb AND after->'assignee_ids' = $4::jsonb`, id, e.member,
		idList(e.pic, e.support, e.creator), idList(e.creator, e.pic, e.support)); n != 1 {
		t.Fatalf("PIC audit rows = %d", n)
	}
	set("member", one(e.creator), e.creator, e.pic, e.support)
	set("sup", one(e.pic), e.pic, e.creator, e.support)
	set("pic", one(e.member), e.member, e.creator, e.support)
	if running(e.pic) != 0 {
		t.Fatal("the timer of a removed PIC still runs")
	}
	set("creator", `{"assignee_id":null}`)
	set("creator", one(e.support), e.support)

	full := []uuid.UUID{e.support}
	for i := range 9 {
		u := e.addUser(t, e.tenant, fmt.Sprintf("extra%d@example.test", i), "staff")
		e.addMember(t, e.tenant, e.div, u, "staff")
		full = append(full, u)
	}
	set("member", `{"assignee_ids":`+idList(full...)+`}`, full...)
	set("member", one(full[9]), append([]uuid.UUID{full[9]}, full[:9]...)...)
	set("member", one(e.pic), append([]uuid.UUID{e.pic}, full[:9]...)...)
}

func TestReviewerCandidatesEqualAcceptedPeople(t *testing.T) {
	t.Parallel()
	e := newMemberEdit(t)
	gone := e.addUser(t, e.tenant, "gone@example.test", "staff")
	e.addMember(t, e.tenant, e.div, gone, "staff")
	e.exec(t, e.tenant, `UPDATE users SET deactivated_at = now() WHERE id = $1`, gone)
	list := func(who string, limit int) (ids []string, pages int) {
		t.Helper()
		cursor := ""
		for {
			q := fmt.Sprintf("/api/v1/people?purpose=reviewer&division_id=%s&limit=%d", e.div, limit)
			if cursor != "" {
				q += "&cursor=" + url.QueryEscape(cursor)
			}
			w := do(e.h, req(http.MethodGet, q, e.cookies[who], ""))
			var page struct {
				Items []struct {
					ID string `json:"id"`
				} `json:"items"`
				Next *string `json:"next_cursor"`
			}
			if err := json.Unmarshal(w.Body.Bytes(), &page); err != nil || w.Code != http.StatusOK || len(page.Items) > limit {
				t.Fatalf("people = %d %v %s", w.Code, err, w.Body)
			}
			for _, it := range page.Items {
				ids = append(ids, it.ID)
			}
			pages++
			if page.Next == nil {
				return ids, pages
			}
			cursor = *page.Next
		}
	}
	listed, pages := list("member", 2)
	if pages < 3 {
		t.Fatalf("%d people came in %d pages", len(listed), pages)
	}
	asPIC, asReviewer := []string{}, []string{}
	for _, u := range []uuid.UUID{e.member, e.pic, e.support, e.creator, e.sup, e.mgr, e.admin, e.outsider, e.foreign, gone} {
		if e.patch(t, e.task(t, "assignee_id = NULL"), "member", `{"assignee_id":"`+u.String()+`"}`).Code == http.StatusOK {
			asPIC = append(asPIC, u.String())
		}
		if e.patch(t, e.task(t, "assignee_id = NULL"), "member", `{"reviewer_ids":`+idList(u)+`}`).Code == http.StatusOK {
			asReviewer = append(asReviewer, u.String())
		}
	}
	if slices.Contains(asReviewer, e.member.String()) {
		t.Fatal("the caller could add themselves as a reviewer")
	}
	asReviewer = append(asReviewer, e.member.String())
	slices.Sort(listed)
	slices.Sort(asPIC)
	slices.Sort(asReviewer)
	if len(listed) != 7 || !slices.Equal(listed, asPIC) || !slices.Equal(listed, asReviewer) {
		t.Fatalf("listed %v\nPIC %v\nreviewer %v", listed, asPIC, asReviewer)
	}
	for _, who := range []string{"outsider", "foreign"} {
		if ids, _ := list(who, 50); len(ids) != 0 {
			t.Fatalf("%s sees %v", who, ids)
		}
	}
}
