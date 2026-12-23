package server_test

import (
	"context"
	"encoding/json/v2"
	"errors"
	"net/http"
	"slices"
	"strings"
	"testing"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/reviews"
	"github.com/palemo/palemo/v2/api/internal/server"
	"github.com/palemo/palemo/v2/api/internal/tasks"
)

func submitReq(task uuid.UUID, cookie string) *http.Request {
	return withIdemKey(req(http.MethodPost, "/api/v1/tasks/"+task.String()+"/submit", cookie, `{"notes":"ready"}`))
}

func decideReq(review, cookie, body string) *http.Request {
	return withIdemKey(req(http.MethodPost, "/api/v1/reviews/"+review+"/decision", cookie, body))
}

func submitOK(t *testing.T, h http.Handler, task uuid.UUID, cookie string) (id, scope string) {
	t.Helper()
	w := do(h, submitReq(task, cookie))
	if w.Code != http.StatusOK {
		t.Fatalf("submit = %d %s", w.Code, w.Body)
	}
	var body struct {
		Status  string `json:"status"`
		Reviews []struct {
			ID    string `json:"id"`
			Scope string `json:"reviewer_scope"`
		} `json:"reviews"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &body); err != nil || body.Status != tasks.StatusReview || len(body.Reviews) == 0 {
		t.Fatalf("submit body: %v %s", err, w.Body)
	}
	return body.Reviews[0].ID, body.Reviews[0].Scope
}

func TestReviewSelfReviewForbidden(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	div := f.seedDivision(t, f.tenant, "A")
	staff := f.addUser(t, f.tenant, "staff@example.test", "staff")
	sup1 := f.addUser(t, f.tenant, "sup1@example.test", "supervisor")
	sup2 := f.addUser(t, f.tenant, "sup2@example.test", "supervisor")
	mgr1 := f.addUser(t, f.tenant, "mgr1@example.test", "manager")
	mgr2 := f.addUser(t, f.tenant, "mgr2@example.test", "manager")
	f.seedTeam(t, f.tenant, div, "Team A", staff, mgr1)
	f.addMember(t, f.tenant, div, sup1, "supervisor")
	f.addMember(t, f.tenant, div, sup2, "supervisor")
	staffC, sup1C, sup2C, mgr1C := f.login(t, staff), f.login(t, sup1), f.login(t, sup2), f.login(t, mgr1)
	approve := `{"decision":"approve"}`

	s := f.seedTaskWork(t, f.tenant, div, f.admin, &staff)
	rv, scope := submitOK(t, h, s.task, staffC)
	if scope != string(reviews.PoolSupervisors) {
		t.Fatalf("scope = %s", scope)
	}
	problemOf(t, do(h, decideReq(rv, staffC, approve)), http.StatusForbidden, authz.CodeSelfReviewForbidden)

	s2 := f.seedTaskWork(t, f.tenant, div, f.admin, &staff)
	rv2, _ := submitOK(t, h, s2.task, sup1C)
	problemOf(t, do(h, decideReq(rv2, sup1C, approve)), http.StatusForbidden, authz.CodeSelfReviewForbidden)
	if w := do(h, decideReq(rv2, sup2C, approve)); w.Code != http.StatusOK {
		t.Fatalf("other supervisor approve = %d %s", w.Code, w.Body)
	}

	s3 := f.seedTaskWork(t, f.tenant, div, f.admin, &sup1)
	rv3, scope3 := submitOK(t, h, s3.task, mgr1C)
	if scope3 != string(reviews.PoolManagers) {
		t.Fatalf("scope = %s", scope3)
	}
	problemOf(t, do(h, decideReq(rv3, mgr1C, approve)), http.StatusForbidden, authz.CodeSelfReviewForbidden)
	problemOf(t, do(h, decideReq(rv3, sup1C, approve)), http.StatusForbidden, authz.CodeSelfReviewForbidden)
	_ = mgr2

	s4 := f.seedTaskWork(t, f.tenant, div, f.admin, &mgr1)
	f.db.Seed(t, f.tenant, func(tx pgx.Tx) error {
		_, err := tx.Exec(context.Background(), `INSERT INTO project_people (tenant_id, project_id, user_id, role) VALUES ($1, $2, $3, 'reviewer')`,
			f.tenant, s4.project, mgr1)
		return err
	})
	rv4, scope4 := submitOK(t, h, s4.task, mgr1C)
	if scope4 != string(reviews.PoolAdmins) {
		t.Fatalf("scope = %s", scope4)
	}
	problemOf(t, do(h, decideReq(rv4, mgr1C, approve)), http.StatusForbidden, authz.CodeSelfReviewForbidden)
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM reviews WHERE status = 'pending' AND id = ANY($1::uuid[])`,
		[]string{rv, rv3, rv4}); n != 3 {
		t.Fatalf("pending reviews = %d, want 3 (a refused decision changed a review)", n)
	}
}

func TestReviewNotAReviewer(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	divA, divB := f.seedDivision(t, f.tenant, "A"), f.seedDivision(t, f.tenant, "B")
	staff := f.addUser(t, f.tenant, "staff@example.test", "staff")
	peer := f.addUser(t, f.tenant, "peer@example.test", "staff")
	supA := f.addUser(t, f.tenant, "supa@example.test", "supervisor")
	supB := f.addUser(t, f.tenant, "supb@example.test", "supervisor")
	supBMember := f.addUser(t, f.tenant, "supbm@example.test", "supervisor")
	mgr := f.addUser(t, f.tenant, "mgr@example.test", "manager")
	f.seedTeam(t, f.tenant, divA, "Team A", staff, peer, supBMember)
	f.addMember(t, f.tenant, divA, supA, "supervisor")
	f.addMember(t, f.tenant, divB, supB, "supervisor")
	f.addMember(t, f.tenant, divB, supBMember, "supervisor")

	s := f.seedTaskWork(t, f.tenant, divA, f.admin, &staff)
	rv, _ := submitOK(t, h, s.task, f.login(t, staff))
	approve := `{"decision":"approve"}`
	for _, u := range []uuid.UUID{peer, supBMember, mgr, f.admin} {
		problemOf(t, do(h, decideReq(rv, f.login(t, u), approve)), http.StatusForbidden, authz.CodeNotAReviewer)
	}
	supBC := f.login(t, supB)
	problemOf(t, do(h, decideReq(rv, supBC, approve)), http.StatusNotFound, "not_found")
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/reviews/"+rv, supBC, "")), http.StatusNotFound, "not_found")
	if ids := listIDs(t, do(h, req(http.MethodGet, "/api/v1/me/reviews?division_id="+divB.String(), supBC, ""))); len(ids) != 0 {
		t.Fatalf("supervisor of B queue = %v", ids)
	}
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/me/reviews?division_id="+divA.String(), supBC, "")), http.StatusNotFound, "not_found")
	if got := listIDs(t, do(h, req(http.MethodGet, "/api/v1/me/reviews?division_id="+divA.String(), f.login(t, supA), ""))); !slices.Equal(got, []string{rv}) {
		t.Fatalf("supervisor of A queue = %v, want [%s]", got, rv)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM reviews WHERE id = $1 AND status = 'pending'`, uuid.MustParse(rv)); n != 1 {
		t.Fatal("a refused decision changed the review")
	}
}

func TestReviewHistoryAppendOnly(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	div := f.seedDivision(t, f.tenant, "A")
	staff := f.addUser(t, f.tenant, "staff@example.test", "staff")
	sup := f.addUser(t, f.tenant, "sup@example.test", "supervisor")
	f.seedTeam(t, f.tenant, div, "Team A", staff)
	f.addMember(t, f.tenant, div, sup, "supervisor")
	staffC, supC := f.login(t, staff), f.login(t, sup)
	s := f.seedTaskWork(t, f.tenant, div, f.admin, &staff)

	rv1, _ := submitOK(t, h, s.task, staffC)
	problemOf(t, do(h, decideReq(rv1, supC, `{"decision":"request_revision","notes":"  "}`)), http.StatusUnprocessableEntity, reviews.CodeReviewNotesRequired)
	if w := do(h, decideReq(rv1, supC, `{"decision":"request_revision","notes":"Fix the totals"}`)); w.Code != http.StatusOK {
		t.Fatalf("request_revision = %d %s", w.Code, w.Body)
	}
	problemOf(t, do(h, decideReq(rv1, supC, `{"decision":"approve"}`)), http.StatusConflict, reviews.CodeReviewAlreadyDecided)
	const first = `SELECT count(*) FROM reviews WHERE id = $1 AND submission_no = 1 AND status = 'revision_requested'
		AND notes = 'Fix the totals' AND decided_by = $2 AND decided_at IS NOT NULL`
	if n := f.countRows(t, f.tenant, first, uuid.MustParse(rv1), sup); n != 1 {
		t.Fatal("first review not recorded as revision_requested")
	}

	rv2, _ := submitOK(t, h, s.task, staffC)
	etag := do(h, req(http.MethodGet, "/api/v1/tasks/"+s.task.String(), supC, "")).Header().Get("ETag")
	problemOf(t, do(h, withIfMatch(http.MethodPatch, "/api/v1/tasks/"+s.task.String(), supC, `{"title":"Changed"}`,
		strings.Trim(etag, `"`))), http.StatusConflict, tasks.CodeTaskInReview)
	if w := do(h, decideReq(rv2, supC, `{"decision":"approve"}`)); w.Code != http.StatusOK {
		t.Fatalf("approve = %d %s", w.Code, w.Body)
	}
	if n := f.countRows(t, f.tenant, first, uuid.MustParse(rv1), sup); n != 1 {
		t.Fatal("first review was overwritten")
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM tasks WHERE id = $1 AND status = 'done' AND completed_at IS NOT NULL`, s.task); n != 1 {
		t.Fatal("approved task is not done")
	}
	w := do(h, req(http.MethodGet, "/api/v1/tasks/"+s.task.String(), staffC, ""))
	var detail struct {
		Reviews []struct {
			ID           string `json:"id"`
			SubmissionNo int    `json:"submission_no"`
			Status       string `json:"status"`
		} `json:"reviews"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &detail); err != nil || len(detail.Reviews) != 2 ||
		detail.Reviews[0].ID != rv2 || detail.Reviews[0].Status != "approved" || detail.Reviews[1].SubmissionNo != 1 {
		t.Fatalf("task history: %v %s", err, w.Body)
	}
	if ids := listIDs(t, do(h, req(http.MethodGet, "/api/v1/me/reviews?status=decided&division_id="+div.String(), supC, ""))); !slices.Equal(ids, sortedStrings(uuid.MustParse(rv1), uuid.MustParse(rv2))) {
		t.Fatalf("decided queue = %v", ids)
	}

	ctx := context.Background()
	err := pgx.BeginFunc(ctx, f.db.App, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `SELECT set_config('app.tenant_id', $1, true)`, f.tenant.String()); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `UPDATE reviews SET status = 'approved', notes = NULL WHERE id = $1`, uuid.MustParse(rv1))
		return err
	})
	if pgErr, ok := errors.AsType[*pgconn.PgError](err); !ok || pgErr.Code != "23000" {
		t.Fatalf("direct update of a decided review: err = %v, want integrity_constraint_violation 23000", err)
	}
	if n := f.countRows(t, f.tenant, first, uuid.MustParse(rv1), sup); n != 1 {
		t.Fatal("first review changed")
	}
}

func TestReviewApprovePastYearKpi(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	div := f.seedDivision(t, f.tenant, "A")
	staff := f.addUser(t, f.tenant, "staff@example.test", "staff")
	sup := f.addUser(t, f.tenant, "sup@example.test", "supervisor")
	f.seedTeam(t, f.tenant, div, "Team A", staff)
	f.addMember(t, f.tenant, div, sup, "supervisor")
	staffC, supC := f.login(t, staff), f.login(t, sup)
	s := f.seedTaskWork(t, f.tenant, div, f.admin, &staff)
	kpiTask := uuid.NewV7()
	f.db.Seed(t, f.tenant, func(tx pgx.Tx) error {
		_, err := tx.Exec(context.Background(), `INSERT INTO tasks (id, tenant_id, division_id, kpi_id, title, assignee_id, created_by, number)
			VALUES ($1, $2, $3, $4, 'KPI task', $5, $6, (('x' || substr(md5(random()::text), 1, 13))::bit(52)::bigint + 1))`, kpiTask, f.tenant, div, s.kpi, staff, sup)
		return err
	})
	rv, _ := submitOK(t, h, kpiTask, staffC)
	f.db.Seed(t, f.tenant, func(tx pgx.Tx) error {
		_, err := tx.Exec(context.Background(), `UPDATE objectives SET year = year - 1 WHERE id = $1`, s.objective)
		return err
	})
	gw := do(h, req(http.MethodGet, "/api/v1/reviews/"+rv, supC, ""))
	if gw.Code != http.StatusOK || !strings.Contains(gw.Body.String(), `"can_decide":true`) ||
		!strings.Contains(gw.Body.String(), `"can_approve":false`) {
		t.Fatalf("review permissions on past-year KPI = %d %s", gw.Code, gw.Body)
	}
	problemOf(t, do(h, decideReq(rv, supC, `{"decision":"approve"}`)), http.StatusForbidden, authz.CodeObjectiveYearClosed)
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM reviews r JOIN tasks t ON t.tenant_id = r.tenant_id AND t.id = r.task_id
		WHERE r.id = $1 AND r.status = 'pending' AND t.status = 'review'`, uuid.MustParse(rv)); n != 1 {
		t.Fatal("a refused approval changed the review or the task")
	}
	if w := do(h, decideReq(rv, supC, `{"decision":"request_revision","notes":"Fix"}`)); w.Code != http.StatusOK {
		t.Fatalf("request_revision on past-year KPI = %d %s", w.Code, w.Body)
	}
}

func TestReviewRouting(t *testing.T) {
	t.Parallel()
	a, sub := uuid.NewV7(), uuid.NewV7()
	s1, s2, m1, m2, ad1, d1 := uuid.NewV7(), uuid.NewV7(), uuid.NewV7(), uuid.NewV7(), uuid.NewV7(), uuid.NewV7()
	ids := func(x ...uuid.UUID) []uuid.UUID { return x }
	for _, tc := range []struct {
		name string
		in   reviews.RoutingInput
		pool reviews.Pool
		want []uuid.UUID
	}{
		{"staff → division supervisors", reviews.RoutingInput{AssigneeDivisionRole: authz.DivisionRoleStaff, Supervisors: ids(s1, s2), Managers: ids(m1), Admins: ids(ad1)},
			reviews.PoolSupervisors, ids(s1, s2)},
		{"supervisor → managers", reviews.RoutingInput{AssigneeDivisionRole: authz.DivisionRoleSupervisor, Supervisors: ids(s1), Managers: ids(m1, m2), Admins: ids(ad1)},
			reviews.PoolManagers, ids(m1, m2)},
		{"manager → admins", reviews.RoutingInput{AssigneeTenantRole: authz.TenantRoleManager, Managers: ids(m1), Admins: ids(ad1)},
			reviews.PoolAdmins, ids(ad1)},
		{"admin → other admins", reviews.RoutingInput{AssigneeTenantRole: authz.TenantRoleAdmin, Admins: ids(a, ad1)},
			reviews.PoolAdmins, ids(ad1)},
		{"designated wins", reviews.RoutingInput{AssigneeDivisionRole: authz.DivisionRoleStaff, Designated: ids(d1, m1), Supervisors: ids(s1), Admins: ids(ad1)},
			reviews.PoolDesignated, ids(d1, m1)},
		{"assignee and submitter excluded from designated → falls back", reviews.RoutingInput{AssigneeDivisionRole: authz.DivisionRoleStaff, Designated: ids(a, sub), Supervisors: ids(s1)},
			reviews.PoolSupervisors, ids(s1)},
		{"assignee excluded from supervisors", reviews.RoutingInput{AssigneeDivisionRole: authz.DivisionRoleStaff, Supervisors: ids(a, s1)},
			reviews.PoolSupervisors, ids(s1)},
		{"submitter excluded from managers", reviews.RoutingInput{AssigneeDivisionRole: authz.DivisionRoleSupervisor, Managers: ids(sub, m1)},
			reviews.PoolManagers, ids(m1)},
		{"empty supervisors → managers", reviews.RoutingInput{AssigneeDivisionRole: authz.DivisionRoleStaff, Supervisors: ids(sub), Managers: ids(m1), Admins: ids(ad1)},
			reviews.PoolManagers, ids(m1)},
		{"empty supervisors and managers → admins", reviews.RoutingInput{AssigneeDivisionRole: authz.DivisionRoleStaff, Managers: ids(a), Admins: ids(ad1)},
			reviews.PoolAdmins, ids(ad1)},
		{"supervisor with no managers → admins", reviews.RoutingInput{AssigneeDivisionRole: authz.DivisionRoleSupervisor, Supervisors: ids(s1), Admins: ids(ad1)},
			reviews.PoolAdmins, ids(ad1)},
		{"no eligible reviewer", reviews.RoutingInput{AssigneeDivisionRole: authz.DivisionRoleStaff, Supervisors: ids(a), Managers: ids(sub), Admins: ids()},
			"", nil},
		{"sole admin assignee", reviews.RoutingInput{AssigneeTenantRole: authz.TenantRoleAdmin, Admins: ids(a), Managers: ids(m1)},
			"", nil},
		{"no role follows the staff chain", reviews.RoutingInput{Admins: ids(ad1)}, reviews.PoolAdmins, ids(ad1)},
	} {
		tc.in.AssigneeID, tc.in.SubmitterID = a, sub
		got, ok := reviews.RouteReview(tc.in)
		if ok != (tc.want != nil) || got.Pool != tc.pool || !slices.Equal(got.Reviewers, tc.want) {
			t.Errorf("%s: got %v %v (ok %v), want %v %v", tc.name, got.Pool, got.Reviewers, ok, tc.pool, tc.want)
		}
	}
}
