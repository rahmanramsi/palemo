package server_test

import (
	"context"
	"net/http"
	"slices"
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

type noPicPerms struct {
	CanSubmit   bool     `json:"can_submit"`
	MoveTargets []string `json:"move_targets"`
}

func noPicPermsOf(t *testing.T, h http.Handler, task uuid.UUID, cookie string) noPicPerms {
	t.Helper()
	body := decodeJSON[struct {
		Permissions noPicPerms `json:"permissions"`
	}](t, do(h, req(http.MethodGet, "/api/v1/tasks/"+task.String(), cookie, "")), http.StatusOK)
	return body.Permissions
}

func reviewSubject(t *testing.T, f *fixture, review string) (assignee, submitter uuid.UUID, pool string) {
	t.Helper()
	f.db.Seed(t, f.tenant, func(tx pgx.Tx) error {
		return tx.QueryRow(context.Background(), `SELECT assignee_id, submitted_by, reviewer_pool FROM reviews WHERE id = $1`,
			uuid.MustParse(review)).Scan(&assignee, &submitter, &pool)
	})
	return assignee, submitter, pool
}

func TestSubmitWithoutPICThroughMove(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	div := f.seedDivision(t, f.tenant, "A")
	staff := f.addUser(t, f.tenant, "staff@example.test", "staff")
	sup := f.addUser(t, f.tenant, "sup@example.test", "supervisor")
	f.seedTeam(t, f.tenant, div, "Team A", staff)
	f.seedSupervisor(t, f.tenant, div, sup, f.admin)
	staffC, supC := f.login(t, staff), f.login(t, sup)

	task := createTask(t, h, staffC, `{"division_id":"`+div.String()+`","title":"No PIC"}`)
	id := uuid.MustParse(task.ID)
	perms := noPicPermsOf(t, h, id, staffC)
	if !perms.CanSubmit || !slices.Contains(perms.MoveTargets, tasks.StatusReview) {
		t.Fatalf("unassigned task permissions = %+v", perms)
	}

	got := moveOK(t, h, id, staffC, `{"status":"review"}`)
	if got.Status != tasks.StatusReview || len(got.Reviews) != 1 || got.Reviews[0].Status != reviews.StatusPending {
		t.Fatalf("move to review = %+v", got)
	}
	rv := got.Reviews[0].ID
	assignee, submitter, pool := reviewSubject(t, f, rv)
	if assignee != staff || submitter != staff || pool != string(reviews.PoolDivisionSupervisors) {
		t.Fatalf("review subject = %s by %s via %s", assignee, submitter, pool)
	}
	problemOf(t, do(h, decideReq(rv, staffC, `{"decision":"approve"}`)), http.StatusForbidden, authz.CodeSelfReviewForbidden)
	if w := do(h, req(http.MethodGet, "/api/v1/reviews/"+rv, staffC, "")); w.Code != http.StatusOK {
		t.Fatalf("submitter reads review = %d %s", w.Code, w.Body)
	}
	if w := do(h, decideReq(rv, supC, `{"decision":"approve"}`)); w.Code != http.StatusOK {
		t.Fatalf("supervisor approves = %d %s", w.Code, w.Body)
	}
	if got = getTask(t, h, id, staffC); got.Status != tasks.StatusDone {
		t.Fatalf("status after approval = %s", got.Status)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE entity_id = $1 AND action = 'task.submit' AND actor_id = $2`, id, staff); n != 1 {
		t.Fatalf("task.submit audit rows = %d", n)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE entity_id = $1 AND action = 'review.submit' AND actor_id = $2
		AND after->>'assignee_id' = $3 AND after->>'reviewer_pool' = 'division_supervisors'`, uuid.MustParse(rv), staff, staff.String()); n != 1 {
		t.Fatalf("review.submit audit rows = %d", n)
	}
}

func TestSubmitWithoutPICThroughSubmit(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	div := f.seedDivision(t, f.tenant, "A")
	staff := f.addUser(t, f.tenant, "staff@example.test", "staff")
	peer := f.addUser(t, f.tenant, "peer@example.test", "staff")
	sup := f.addUser(t, f.tenant, "sup@example.test", "supervisor")
	mgr := f.addUser(t, f.tenant, "mgr@example.test", "manager")
	f.seedTeam(t, f.tenant, div, "Team A", staff, peer)
	f.seedSupervisor(t, f.tenant, div, sup, f.admin)
	staffC, peerC, supC := f.login(t, staff), f.login(t, peer), f.login(t, sup)

	loose := createTask(t, h, staffC, `{"division_id":"`+div.String()+`","title":"Loose"}`)
	rv, scope := submitOK(t, h, uuid.MustParse(loose.ID), peerC)
	if scope != string(reviews.PoolDivisionSupervisors) {
		t.Fatalf("scope = %s", scope)
	}
	if assignee, submitter, _ := reviewSubject(t, f, rv); assignee != peer || submitter != peer {
		t.Fatalf("review subject = %s by %s", assignee, submitter)
	}
	problemOf(t, do(h, decideReq(rv, peerC, `{"decision":"approve"}`)), http.StatusForbidden, authz.CodeSelfReviewForbidden)
	problemOf(t, do(h, decideReq(rv, staffC, `{"decision":"approve"}`)), http.StatusForbidden, authz.CodeNotAReviewer)

	bySup := createTask(t, h, supC, `{"division_id":"`+div.String()+`","title":"Supervisor work"}`)
	rv2, scope2 := submitOK(t, h, uuid.MustParse(bySup.ID), supC)
	if scope2 != string(reviews.PoolManagers) {
		t.Fatalf("supervisor submission scope = %s", scope2)
	}
	problemOf(t, do(h, decideReq(rv2, supC, `{"decision":"approve"}`)), http.StatusForbidden, authz.CodeSelfReviewForbidden)
	if w := do(h, decideReq(rv2, f.login(t, mgr), `{"decision":"approve"}`)); w.Code != http.StatusOK {
		t.Fatalf("manager approves = %d %s", w.Code, w.Body)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE entity_id = $1 AND action = 'task.submit' AND actor_id = $2`,
		uuid.MustParse(loose.ID), peer); n != 1 {
		t.Fatalf("task.submit audit rows = %d", n)
	}
}

func TestSubmitWithoutPICRefusedOutsideTeam(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	divA, divB := f.seedDivision(t, f.tenant, "A"), f.seedDivision(t, f.tenant, "B")
	staff := f.addUser(t, f.tenant, "staff@example.test", "staff")
	peer := f.addUser(t, f.tenant, "peer@example.test", "staff")
	outsider := f.addUser(t, f.tenant, "out@example.test", "staff")
	sup := f.addUser(t, f.tenant, "sup@example.test", "supervisor")
	f.seedTeam(t, f.tenant, divA, "Team A", staff, peer)
	f.seedTeam(t, f.tenant, divB, "Team B", outsider)
	f.seedSupervisor(t, f.tenant, divA, sup, f.admin)
	peerC, outC := f.login(t, peer), f.login(t, outsider)

	s := f.seedTaskWork(t, f.tenant, divA, f.admin, nil)
	if perms := noPicPermsOf(t, h, s.task, peerC); perms.CanSubmit || len(perms.MoveTargets) != 0 {
		t.Fatalf("division member outside the project permissions = %+v", perms)
	}
	problemOf(t, do(h, submitReq(s.task, peerC)), http.StatusForbidden, authz.CodeForbidden)
	problemOf(t, do(h, moveReq(s.task, peerC, `{"status":"review"}`)), http.StatusForbidden, authz.CodeForbidden)
	problemOf(t, do(h, submitReq(s.task, outC)), http.StatusNotFound, httpx.CodeNotFound)
	problemOf(t, do(h, moveReq(s.task, outC, `{"status":"review"}`)), http.StatusNotFound, httpx.CodeNotFound)

	other := f.db.SeedTenant(t, "Other")
	otherAdmin := f.addUser(t, other, "admin@other.test", "admin")
	od := f.seedDivision(t, other, "Secret")
	os := f.seedTaskWork(t, other, od, otherAdmin, nil)
	problemOf(t, do(h, submitReq(os.task, f.cookie)), http.StatusNotFound, httpx.CodeNotFound)
	problemOf(t, do(h, moveReq(os.task, f.cookie, `{"status":"review"}`)), http.StatusNotFound, httpx.CodeNotFound)

	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM reviews WHERE task_id = $1`, s.task); n != 0 {
		t.Fatalf("refused submissions created %d reviews", n)
	}
	if n := f.countRows(t, other, `SELECT count(*) FROM reviews WHERE task_id = $1`, os.task); n != 0 {
		t.Fatal("other tenant task was submitted")
	}

	addProjectPerson(t, f, s.project, peer, "member")
	rv, _ := submitOK(t, h, s.task, peerC)
	if assignee, _, _ := reviewSubject(t, f, rv); assignee != peer {
		t.Fatalf("review subject = %s, want the submitting project member", assignee)
	}
}
