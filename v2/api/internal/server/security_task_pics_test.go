package server_test

import (
	"encoding/json/v2"
	"net/http"
	"net/http/httptest"
	"slices"
	"strconv"
	"strings"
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

type picTask struct {
	ID         string  `json:"id"`
	Version    int     `json:"version"`
	Status     string  `json:"status"`
	AssigneeID *string `json:"assignee_id"`
	Assignees  []struct {
		ID        string `json:"id"`
		IsPrimary bool   `json:"is_primary"`
	} `json:"assignees"`
	Reviewers []struct {
		ID string `json:"id"`
	} `json:"reviewers"`
	ReviewerSource *string `json:"reviewer_source"`
	Reviews        []struct {
		ID    string `json:"id"`
		Scope string `json:"reviewer_scope"`
	} `json:"reviews"`
	Permissions struct {
		CanSetReviewers bool `json:"can_set_reviewers"`
		CanSubmit       bool `json:"can_submit"`
	} `json:"permissions"`
}

func decodeTask(t *testing.T, w *httptest.ResponseRecorder, want int) picTask {
	t.Helper()
	if w.Code != want {
		t.Fatalf("status = %d, want %d: %s", w.Code, want, w.Body)
	}
	var out picTask
	if err := json.Unmarshal(w.Body.Bytes(), &out); err != nil {
		t.Fatalf("decode: %v %s", err, w.Body)
	}
	return out
}

func reviewReviewerIDs(t *testing.T, h http.Handler, review, cookie string) []string {
	t.Helper()
	w := do(h, req(http.MethodGet, "/api/v1/reviews/"+review, cookie, ""))
	if w.Code != http.StatusOK {
		t.Fatalf("get review = %d %s", w.Code, w.Body)
	}
	var body struct {
		Scope     string `json:"reviewer_scope"`
		Reviewers []struct {
			ID string `json:"id"`
		} `json:"reviewers"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &body); err != nil {
		t.Fatalf("decode review: %v", err)
	}
	out := make([]string, 0, len(body.Reviewers))
	for _, r := range body.Reviewers {
		out = append(out, r.ID)
	}
	return out
}

func idList(ids ...uuid.UUID) string {
	parts := make([]string, 0, len(ids))
	for _, id := range ids {
		parts = append(parts, `"`+id.String()+`"`)
	}
	return "[" + strings.Join(parts, ",") + "]"
}

func reviewerIDs(tk picTask) []string {
	out := make([]string, 0, len(tk.Reviewers))
	for _, r := range tk.Reviewers {
		out = append(out, r.ID)
	}
	return out
}

func pendingQueueIDs(t *testing.T, h http.Handler, cookie string) []string {
	t.Helper()
	return listIDs(t, do(h, req(http.MethodGet, "/api/v1/me/reviews?status=pending", cookie, "")))
}

func TestTaskMultiplePICsAndReviewerOverride(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	div := f.seedDivision(t, f.tenant, "Ops")
	s1 := f.addUser(t, f.tenant, "s1@example.test", "staff")
	s2 := f.addUser(t, f.tenant, "s2@example.test", "staff")
	s3 := f.addUser(t, f.tenant, "s3@example.test", "staff")
	sup := f.addUser(t, f.tenant, "sup@example.test", "supervisor")
	mgr := f.addUser(t, f.tenant, "mgr@example.test", "manager")
	outsider := f.addUser(t, f.tenant, "out@example.test", "staff")
	f.seedTeam(t, f.tenant, div, "Team", s1, s2, s3)
	f.seedSupervisor(t, f.tenant, div, sup, f.admin)
	s1C, s2C, s3C, supC, mgrC := f.login(t, s1), f.login(t, s2), f.login(t, s3), f.login(t, sup), f.login(t, mgr)

	create := func(cookie, extra string) *httptest.ResponseRecorder {
		return do(h, withIdemKey(req(http.MethodPost, "/api/v1/tasks", cookie,
			`{"division_id":"`+div.String()+`","title":"Shared work"`+extra+`}`)))
	}
	problemOf(t, create(supC, `,"assignee_ids":`+idList(s1, outsider)), http.StatusUnprocessableEntity, tasks.CodeAssigneeNotInDivision)
	problemOf(t, create(supC, `,"assignee_ids":`+idList(s1, s2)+`,"reviewer_ids":`+idList(s2)), http.StatusUnprocessableEntity, tasks.CodeReviewerIsPIC)
	problemOf(t, create(supC, `,"assignee_id":"`+s2.String()+`","assignee_ids":`+idList(s1, s2)), http.StatusUnprocessableEntity, tasks.CodeAssigneeConflict)
	problemOf(t, create(s1C, `,"assignee_ids":`+idList(s1)+`,"reviewer_ids":`+idList(s3)), http.StatusForbidden, authz.CodeForbidden)
	problemOf(t, create(supC, `,"reviewer_ids":`+idList(outsider)), http.StatusUnprocessableEntity, tasks.CodeReviewerNotAllowed)

	tk := decodeTask(t, create(supC, `,"assignee_ids":`+idList(s1, s2)+`,"reviewer_ids":`+idList(s3)), http.StatusCreated)
	if len(tk.Assignees) != 2 || tk.Assignees[0].ID != s1.String() || !tk.Assignees[0].IsPrimary || tk.Assignees[1].IsPrimary ||
		tk.AssigneeID == nil || *tk.AssigneeID != s1.String() {
		t.Fatalf("assignees = %+v primary %v", tk.Assignees, tk.AssigneeID)
	}
	if tk.ReviewerSource == nil || *tk.ReviewerSource != "task" || !slices.Equal(reviewerIDs(tk), []string{s3.String()}) {
		t.Fatalf("reviewers = %v source %v", reviewerIDs(tk), tk.ReviewerSource)
	}
	taskID := uuid.MustParse(tk.ID)
	tp := "/api/v1/tasks/" + tk.ID

	for _, c := range []struct {
		user   uuid.UUID
		cookie string
	}{{s1, s1C}, {s2, s2C}} {
		ids := listIDs(t, do(h, req(http.MethodGet, "/api/v1/tasks?assignee_id="+c.user.String(), c.cookie, "")))
		if n := countOf(ids, tk.ID); n != 1 {
			t.Fatalf("my tasks has the shared task %d times: %v", n, ids)
		}
	}
	if ids := listIDs(t, do(h, req(http.MethodGet, "/api/v1/tasks?assignee_id="+s2.String(), supC, ""))); !slices.Contains(ids, tk.ID) {
		t.Fatalf("assignee filter misses the secondary PIC: %v", ids)
	}

	got := decodeTask(t, do(h, req(http.MethodGet, tp, s2C, "")), http.StatusOK)
	if got.Permissions.CanSetReviewers || !got.Permissions.CanSubmit {
		t.Fatalf("secondary PIC permissions = %+v", got.Permissions)
	}
	problemOf(t, do(h, withIfMatch(http.MethodPatch, tp, s2C, `{"reviewer_ids":[]}`, strconv.Itoa(got.Version))), http.StatusForbidden, authz.CodeForbidden)
	got = decodeTask(t, do(h, withIfMatch(http.MethodPatch, tp, s2C, `{"status":"in_progress"}`, strconv.Itoa(got.Version))), http.StatusOK)

	rv, scope := submitOK(t, h, taskID, s2C)
	if scope != string(reviews.PoolDesignated) || !slices.Equal(reviewReviewerIDs(t, h, rv, supC), []string{s3.String()}) {
		t.Fatalf("scope = %s reviewers = %v", scope, reviewReviewerIDs(t, h, rv, supC))
	}
	var me struct {
		Permissions map[string]bool `json:"permissions"`
	}
	if err := json.Unmarshal(do(h, req(http.MethodGet, "/api/v1/me", s3C, "")).Body.Bytes(), &me); err != nil || !me.Permissions["review_tasks"] {
		t.Fatalf("task reviewer review_tasks = %v (%v)", me.Permissions["review_tasks"], err)
	}
	approve := `{"decision":"approve"}`
	problemOf(t, do(h, decideReq(rv, s1C, approve)), http.StatusForbidden, authz.CodeSelfReviewForbidden)
	problemOf(t, do(h, decideReq(rv, supC, approve)), http.StatusForbidden, authz.CodeNotAReviewer)
	if !slices.Contains(pendingQueueIDs(t, h, s3C), rv) || slices.Contains(pendingQueueIDs(t, h, supC), rv) || slices.Contains(pendingQueueIDs(t, h, s1C), rv) {
		t.Fatal("pending queues do not follow the task reviewers")
	}

	got = decodeTask(t, do(h, req(http.MethodGet, tp, supC, "")), http.StatusOK)
	problemOf(t, do(h, withIfMatch(http.MethodPatch, tp, supC, `{"assignee_ids":`+idList(s1)+`}`, strconv.Itoa(got.Version))), http.StatusConflict, tasks.CodeTaskInReview)
	got = decodeTask(t, do(h, withIfMatch(http.MethodPatch, tp, supC, `{"reviewer_ids":`+idList(mgr)+`}`, strconv.Itoa(got.Version))), http.StatusOK)
	if !slices.Equal(reviewerIDs(got), []string{mgr.String()}) {
		t.Fatalf("reviewers after change = %v", reviewerIDs(got))
	}
	if !slices.Equal(reviewReviewerIDs(t, h, rv, supC), []string{mgr.String()}) {
		t.Fatalf("review reviewers after change = %v", reviewReviewerIDs(t, h, rv, supC))
	}
	problemOf(t, do(h, decideReq(rv, s3C, approve)), http.StatusForbidden, authz.CodeNotAReviewer)
	if slices.Contains(pendingQueueIDs(t, h, s3C), rv) || !slices.Contains(pendingQueueIDs(t, h, mgrC), rv) {
		t.Fatal("pending queues did not move with the reviewer change")
	}

	got = decodeTask(t, do(h, withIfMatch(http.MethodPatch, tp, supC, `{"reviewer_ids":[]}`, strconv.Itoa(got.Version))), http.StatusOK)
	if got.ReviewerSource == nil || *got.ReviewerSource != "division_supervisors" || !slices.Equal(reviewerIDs(got), []string{sup.String()}) {
		t.Fatalf("fallback reviewers = %v source %v", reviewerIDs(got), got.ReviewerSource)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM reviews WHERE id = $1 AND reviewer_pool = 'division_supervisors' AND status = 'pending'`, uuid.MustParse(rv)); n != 1 {
		t.Fatal("pending review was not rerouted to the chain")
	}
	problemOf(t, do(h, decideReq(rv, mgrC, approve)), http.StatusForbidden, authz.CodeNotAReviewer)
	if w := do(h, decideReq(rv, supC, approve)); w.Code != http.StatusOK {
		t.Fatalf("supervisor approve = %d %s", w.Code, w.Body)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE entity_id = $1 AND action = 'review.reroute'`, uuid.MustParse(rv)); n != 1 {
		t.Fatalf("review.reroute audit rows = %d", n)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE entity_id = $1 AND action = 'task.update'
		AND before->'reviewer_ids' = $2::jsonb AND after->'reviewer_ids' = $3::jsonb`, taskID, `["`+s3.String()+`"]`, `["`+mgr.String()+`"]`); n != 1 {
		t.Fatal("reviewer change not audited with before/after")
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE entity_id = $1 AND action = 'task.create'
		AND after->'assignee_ids' = $2::jsonb`, taskID, `["`+s1.String()+`","`+s2.String()+`"]`); n != 1 {
		t.Fatal("PICs not audited on create")
	}
}

func TestTaskPICChangesAndReviewerConflicts(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	div := f.seedDivision(t, f.tenant, "Ops")
	s1 := f.addUser(t, f.tenant, "s1@example.test", "staff")
	s2 := f.addUser(t, f.tenant, "s2@example.test", "staff")
	sup := f.addUser(t, f.tenant, "sup@example.test", "supervisor")
	f.seedTeam(t, f.tenant, div, "Team", s1, s2)
	f.seedSupervisor(t, f.tenant, div, sup, f.admin)
	supC := f.login(t, sup)

	tk := decodeTask(t, do(h, withIdemKey(req(http.MethodPost, "/api/v1/tasks", supC,
		`{"division_id":"`+div.String()+`","title":"T","assignee_ids":`+idList(s1)+`,"reviewer_ids":`+idList(s2)+`}`))), http.StatusCreated)
	tp := "/api/v1/tasks/" + tk.ID
	v := strconv.Itoa(tk.Version)
	problemOf(t, do(h, withIfMatch(http.MethodPatch, tp, supC, `{"assignee_ids":`+idList(s1, s2)+`}`, v)), http.StatusUnprocessableEntity, tasks.CodeReviewerIsPIC)
	tk = decodeTask(t, do(h, withIfMatch(http.MethodPatch, tp, supC, `{"assignee_ids":`+idList(s1, s2)+`,"reviewer_ids":[]}`, v)), http.StatusOK)
	tk = decodeTask(t, do(h, withIfMatch(http.MethodPatch, tp, supC, `{"assignee_id":"`+s2.String()+`"}`, strconv.Itoa(tk.Version))), http.StatusOK)
	if len(tk.Assignees) != 1 || tk.Assignees[0].ID != s2.String() || !tk.Assignees[0].IsPrimary {
		t.Fatalf("legacy assignee_id should replace the primary and keep others: %+v", tk.Assignees)
	}
	tk = decodeTask(t, do(h, withIfMatch(http.MethodPatch, tp, supC, `{"assignee_ids":[]}`, strconv.Itoa(tk.Version))), http.StatusOK)
	if len(tk.Assignees) != 0 || tk.AssigneeID != nil {
		t.Fatalf("PICs not cleared: %+v", tk.Assignees)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM task_assignees WHERE task_id = $1`, uuid.MustParse(tk.ID)); n != 0 {
		t.Fatalf("task_assignees rows = %d", n)
	}

	problemOf(t, do(h, withIfMatch(http.MethodPatch, tp, supC, `{"status":"done"}`, strconv.Itoa(tk.Version))), http.StatusUnprocessableEntity, httpx.CodeValidation)
	tk = decodeTask(t, do(h, withIfMatch(http.MethodPatch, tp, supC, `{"status":"in_progress"}`, strconv.Itoa(tk.Version))), http.StatusOK)
	if tk.Status != tasks.StatusInProgress {
		t.Fatalf("status = %s", tk.Status)
	}
}

func TestTaskPICsTenantIsolation(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	div := f.seedDivision(t, f.tenant, "Ops")
	s1 := f.addUser(t, f.tenant, "s1@example.test", "staff")
	f.seedTeam(t, f.tenant, div, "Team", s1)
	other := f.db.SeedTenant(t, "Other")
	foreign := f.addUser(t, other, "x@other.test", "manager")
	problemOf(t, do(h, withIdemKey(req(http.MethodPost, "/api/v1/tasks", f.cookie,
		`{"division_id":"`+div.String()+`","title":"T","assignee_ids":`+idList(s1, foreign)+`}`))), http.StatusUnprocessableEntity, tasks.CodeAssigneeNotInDivision)
	problemOf(t, do(h, withIdemKey(req(http.MethodPost, "/api/v1/tasks", f.cookie,
		`{"division_id":"`+div.String()+`","title":"T","reviewer_ids":`+idList(foreign)+`}`))), http.StatusUnprocessableEntity, tasks.CodeReviewerNotAllowed)

	otherDiv := f.seedDivision(t, other, "Secret")
	otherStaff := f.addUser(t, other, "s@other.test", "staff")
	f.seedTeam(t, other, otherDiv, "T", otherStaff)
	s := f.seedTaskWork(t, other, otherDiv, foreign, &otherStaff)
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM task_assignees WHERE task_id = $1`, s.task); n != 0 {
		t.Fatal("RLS leaked another tenant's task PICs")
	}
	if n := f.countRows(t, other, `SELECT count(*) FROM task_assignees WHERE task_id = $1 AND user_id = $2 AND is_primary`, s.task, otherStaff); n != 1 {
		t.Fatal("primary PIC not synced from tasks.assignee_id")
	}
	problemOf(t, do(h, withIfMatch(http.MethodPatch, "/api/v1/tasks/"+s.task.String(), f.cookie, `{"reviewer_ids":[]}`, "1")), http.StatusNotFound, httpx.CodeNotFound)
}

func TestTaskCreateWithPICsIsIdempotent(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	div := f.seedDivision(t, f.tenant, "Ops")
	s1 := f.addUser(t, f.tenant, "s1@example.test", "staff")
	s2 := f.addUser(t, f.tenant, "s2@example.test", "staff")
	f.seedTeam(t, f.tenant, div, "Team", s1, s2)
	body := `{"division_id":"` + div.String() + `","title":"T","assignee_ids":` + idList(s1, s2) + `}`
	r1 := req(http.MethodPost, "/api/v1/tasks", f.cookie, body)
	r1.Header.Set("Idempotency-Key", "pics-key-0001")
	first := decodeTask(t, do(h, r1), http.StatusCreated)
	r2 := req(http.MethodPost, "/api/v1/tasks", f.cookie, body)
	r2.Header.Set("Idempotency-Key", "pics-key-0001")
	second := decodeTask(t, do(h, r2), http.StatusCreated)
	if first.ID != second.ID {
		t.Fatal("replay created another task")
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM task_assignees WHERE task_id = $1`, uuid.MustParse(first.ID)); n != 2 {
		t.Fatalf("task_assignees rows = %d", n)
	}
	r3 := req(http.MethodPost, "/api/v1/tasks", f.cookie, `{"division_id":"`+div.String()+`","title":"T","assignee_ids":`+idList(s2)+`}`)
	r3.Header.Set("Idempotency-Key", "pics-key-0001")
	problemOf(t, do(h, r3), http.StatusUnprocessableEntity, "idempotency_key_reused")
}

func TestKpiMultiplePICsMayUpdateActual(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	div := f.seedDivision(t, f.tenant, "Ops")
	s1 := f.addUser(t, f.tenant, "s1@example.test", "staff")
	s2 := f.addUser(t, f.tenant, "s2@example.test", "staff")
	s3 := f.addUser(t, f.tenant, "s3@example.test", "staff")
	f.seedTeam(t, f.tenant, div, "Team", s1, s2, s3)
	obj := f.seedObjective(t, f.tenant, div, f.admin, time.Now().Year(), "O")
	kpi := f.seedKPI(t, f.tenant, div, obj, f.admin, &s1)
	kp := "/api/v1/kpis/" + kpi.String()
	v := etagOf(t, do(h, req(http.MethodGet, kp, f.cookie, "")))
	w := do(h, withIfMatch(http.MethodPatch, kp, f.cookie, `{"pic_ids":`+idList(s1, s2)+`}`, strings.Trim(v, `"`)))
	v = etagOf(t, w)
	var k struct {
		Pics []struct {
			ID        string `json:"id"`
			IsPrimary bool   `json:"is_primary"`
		} `json:"pics"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &k); err != nil || len(k.Pics) != 2 || k.Pics[0].ID != s1.String() || !k.Pics[0].IsPrimary {
		t.Fatalf("pics = %+v %v", k.Pics, err)
	}
	if w := do(h, withIfMatch(http.MethodPatch, kp, f.login(t, s2), `{"actual":5}`, strings.Trim(v, `"`))); w.Code != http.StatusOK {
		t.Fatalf("secondary PIC update actual = %d %s", w.Code, w.Body)
	}
	v = etagOf(t, do(h, req(http.MethodGet, kp, f.cookie, "")))
	problemOf(t, do(h, withIfMatch(http.MethodPatch, kp, f.login(t, s3), `{"actual":6}`, strings.Trim(v, `"`))), http.StatusForbidden, authz.CodeForbidden)
	if w := do(h, req(http.MethodGet, "/api/v1/kpis?pic_id=me", f.login(t, s2), "")); !strings.Contains(w.Body.String(), kpi.String()) {
		ids := w.Body.String()
		t.Fatalf("pic_id=me misses the secondary PIC: %v", ids)
	}
}

func TestProjectPICFlag(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	div := f.seedDivision(t, f.tenant, "Ops")
	s1 := f.addUser(t, f.tenant, "s1@example.test", "staff")
	sup := f.addUser(t, f.tenant, "sup@example.test", "supervisor")
	f.seedTeam(t, f.tenant, div, "Team", s1)
	f.seedSupervisor(t, f.tenant, div, sup, f.admin)
	pr := f.seedProject(t, f.tenant, div, sup, "P")
	pp := "/api/v1/projects/" + pr.String()
	v := strings.Trim(etagOf(t, do(h, req(http.MethodGet, pp, f.cookie, ""))), `"`)
	problemOf(t, do(h, withIfMatch(http.MethodPut, pp+"/people", f.cookie,
		`{"people":[{"user_id":"`+sup.String()+`","role":"reviewer","is_pic":true}]}`, v)), http.StatusUnprocessableEntity, httpx.CodeValidation)
	w := do(h, withIfMatch(http.MethodPut, pp+"/people", f.cookie,
		`{"people":[{"user_id":"`+s1.String()+`","role":"member","is_pic":true},{"user_id":"`+sup.String()+`","role":"reviewer"}]}`, v))
	var d struct {
		Pics []struct {
			ID string `json:"id"`
		} `json:"pics"`
	}
	if w.Code != http.StatusOK || json.Unmarshal(w.Body.Bytes(), &d) != nil || len(d.Pics) != 1 || d.Pics[0].ID != s1.String() {
		t.Fatalf("set people = %d %s", w.Code, w.Body)
	}
	if !strings.Contains(do(h, req(http.MethodGet, "/api/v1/projects?division_id="+div.String(), f.cookie, "")).Body.String(), `"pics":[{"id":"`+s1.String()) {
		t.Fatal("project list does not carry PICs")
	}
}

func countOf(ids []string, id string) int {
	n := 0
	for _, x := range ids {
		if x == id {
			n++
		}
	}
	return n
}
