package server_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strconv"
	"sync"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/api/internal/api/handlers"
	"github.com/palemo/palemo/api/internal/authz"
	"github.com/palemo/palemo/api/internal/personalscore"
	"github.com/palemo/palemo/api/internal/server"
)

func TestTasksOfAClosedYearKeepTheKpiResult(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	div := f.seedDivision(t, f.tenant, "A")
	users := map[string]uuid.UUID{"staff": f.addUser(t, f.tenant, "s@example.test", ""), "supervisor": f.addUser(t, f.tenant, "v@example.test", ""),
		"manager": f.addUser(t, f.tenant, "m@example.test", "manager"), "admin": f.admin}
	f.addMember(t, f.tenant, div, users["staff"], "staff")
	f.addMember(t, f.tenant, div, users["supervisor"], "supervisor")
	pastKpi := f.seedKPI(t, f.tenant, div, f.seedObjective(t, f.tenant, div, f.admin, time.Now().Year()-1, "Last year"), f.admin, nil)
	openKpi := f.seedKPI(t, f.tenant, div, f.seedObjective(t, f.tenant, div, f.admin, time.Now().Year(), "This year"), f.admin, nil)
	task := func(kpi, by uuid.UUID, status string, parent *uuid.UUID) uuid.UUID {
		id := uuid.NewV7()
		f.exec(t, f.tenant, `INSERT INTO tasks (id, tenant_id, division_id, kpi_id, title, status, completed_at, parent_task_id, created_by, assignee_id, number)
			VALUES ($1, $2, $3, $4, 'T', $5, CASE WHEN $5::text = 'done' THEN now() END, $6, $7, $7, (('x' || substr(md5(random()::text), 1, 13))::bit(52)::bigint + 1))`,
			id, f.tenant, div, kpi, status, parent, by)
		f.exec(t, f.tenant, `INSERT INTO task_assignees (tenant_id, task_id, user_id, position, is_primary) VALUES ($1, $2, $3, 0, true) ON CONFLICT DO NOTHING`, f.tenant, id, by)
		return id
	}
	for who, user := range users {
		cookie := f.login(t, user)
		if who == "admin" {
			user = users["staff"]
		}
		for _, year := range []struct {
			name string
			kpi  uuid.UUID
			open bool
		}{{"past", pastKpi, who == "admin"}, {"current", openKpi, true}} {
			expect := func(what string, rw *httptest.ResponseRecorder) {
				t.Helper()
				if year.open {
					if rw.Code/100 != 2 {
						t.Errorf("%s, %s year: %s = %d %s, want success", who, year.name, what, rw.Code, rw.Body)
					}
					return
				}
				problemOf(t, rw, http.StatusForbidden, authz.CodeObjectiveYearClosed)
			}
			expect("leaves rejected", do(h, moveReq(task(year.kpi, user, "rejected", nil), cookie, `{"status":"todo"}`)))
			expect("submits a rejected task", do(h, idemReq(http.MethodPost, "/api/v1/tasks/"+task(year.kpi, user, "rejected", nil).String()+"/submit", cookie, `{}`)))
			parent := task(year.kpi, user, "todo", nil)
			sub, loose := task(year.kpi, user, "todo", &parent), task(year.kpi, user, "todo", nil)
			expect("detaches a subtask", patchTask(h, getTask(t, h, sub, cookie), cookie, `{"parent_task_id":null}`))
			expect("attaches a subtask", patchTask(h, getTask(t, h, loose, cookie), cookie, `{"parent_task_id":"`+parent.String()+`"}`))
			if rw := patchTask(h, getTask(t, h, parent, cookie), cookie, `{"title":"Renamed"}`); rw.Code != http.StatusOK {
				t.Errorf("%s, %s year: rename = %d %s", who, year.name, rw.Code, rw.Body)
			}
		}
	}
}

func TestRemovingAMemberWhileTheyAreAssignedLeavesNoAssignment(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	div := f.seedDivision(t, f.tenant, "A")
	s := f.seedTaskWork(t, f.tenant, div, f.admin, nil)
	kpi := f.seedKPI(t, f.tenant, div, s.objective, f.admin, nil)
	member := f.addUser(t, f.tenant, "m@example.test", "")
	id := `"` + member.String() + `"`
	version := func(table string, row uuid.UUID) string { return f.dsVer(t, table, row) }
	for name, c := range map[string]struct {
		assign   func() *http.Request
		leftover string
	}{
		"task PIC": {func() *http.Request {
			return withIfMatch(http.MethodPatch, "/api/v1/tasks/"+s.task.String(), f.cookie, `{"assignee_ids":[`+id+`]}`, version("tasks", s.task))
		}, `SELECT count(*) FROM task_assignees WHERE user_id = $1`},
		"task reviewer": {func() *http.Request {
			return withIfMatch(http.MethodPatch, "/api/v1/tasks/"+s.task.String(), f.cookie, `{"reviewer_ids":[`+id+`]}`, version("tasks", s.task))
		}, `SELECT count(*) FROM task_reviewers WHERE user_id = $1`},
		"KPI PIC": {func() *http.Request {
			return withIfMatch(http.MethodPatch, "/api/v1/kpis/"+kpi.String(), f.cookie, `{"pic_ids":[`+id+`]}`, version("kpis", kpi))
		}, `SELECT count(*) FROM kpi_pics WHERE user_id = $1`},
		"project person": {func() *http.Request {
			return withIfMatch(http.MethodPut, "/api/v1/projects/"+s.project.String()+"/people", f.cookie, `{"people":[{"user_id":`+id+`,"role":"R","is_pic":true}]}`, version("projects", s.project))
		}, `SELECT count(*) FROM project_people WHERE user_id = $1`},
		"objective person": {func() *http.Request {
			return withIfMatch(http.MethodPut, "/api/v1/objectives/"+s.objective.String()+"/people", f.cookie, `{"people":[{"user_id":`+id+`,"role":"R"}]}`, version("objectives", s.objective))
		}, `SELECT count(*) FROM objective_people WHERE user_id = $1`},
	} {
		assigned := 0
		for round := range 15 {
			f.addMember(t, f.tenant, div, member, "staff")
			var assign, remove *httptest.ResponseRecorder
			change := c.assign()
			var both sync.WaitGroup
			both.Go(func() { assign = do(h, change) })
			both.Go(func() {
				time.Sleep(time.Duration(round) * 500 * time.Microsecond)
				remove = do(h, req(http.MethodDelete, "/api/v1/divisions/"+div.String()+"/members/"+member.String(), f.cookie, ""))
			})
			both.Wait()
			if remove.Code != http.StatusNoContent {
				t.Fatalf("%s: removal = %d %s", name, remove.Code, remove.Body)
			}
			if assign.Code/100 == 2 {
				assigned++
			} else if assign.Code != http.StatusUnprocessableEntity && assign.Code != http.StatusPreconditionFailed {
				t.Errorf("%s: assignment = %d %s", name, assign.Code, assign.Body)
			}
			if n := f.countRows(t, f.tenant, c.leftover, member); n != 0 {
				t.Fatalf("%s, round %d: the removed member is still assigned", name, round)
			}
		}
		t.Logf("%s: %d of 15 assignments came first", name, assigned)
	}
}

func TestACheckAndASetOfTheSameScoreRunOneAfterTheOther(t *testing.T) {
	t.Parallel()
	w := newPsWorld(t)
	h := w.at(t, "2026-01-10")
	mgr, sup := w.login(t, w.manager), w.login(t, w.supA)
	check := func() *http.Request {
		return dsIdem(http.MethodPost, psPath(w.ann, "/check"), sup, `{"year":2025,"division_id":"`+w.divA.String()+`"}`)
	}
	mustStatus(t, do(h, check()), http.StatusOK)
	set := dsIdem(http.MethodPost, psPath(w.ann, "/set"), mgr, psSetBody(psGet(t, h, mgr, w.ann), ""))

	ctx := context.Background()
	hold, err := w.db.Owner.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = hold.Rollback(ctx) }()
	for _, sql := range []string{`SELECT set_config('app.tenant_id', '` + w.tenant.String() + `', true)`,
		`SELECT 1 FROM personal_score_checks WHERE user_id = '` + w.ann.String() + `' FOR UPDATE`} {
		if _, err := hold.Exec(ctx, sql); err != nil {
			t.Fatal(err)
		}
	}
	checked, stored := make(chan *httptest.ResponseRecorder, 1), make(chan *httptest.ResponseRecorder, 1)
	go func() { checked <- do(h, check()) }()
	waitForLockWaiters(t, w.fixture, 1)
	go func() { stored <- do(h, set) }()
	waitForLockWaiters(t, w.fixture, 2)
	if err := hold.Commit(ctx); err != nil {
		t.Fatal(err)
	}
	mustStatus(t, <-checked, http.StatusOK)
	mustStatus(t, <-stored, http.StatusOK)
	if n := w.countRows(t, w.tenant, `SELECT count(*) FROM personal_score_checks c JOIN personal_scores s ON s.user_id = c.user_id AND s.year = c.year
		WHERE c.user_id = $1 AND c.checked_at > s.set_at`, w.ann); n != 0 {
		t.Error("a check was stored after the score was set")
	}
	problemOf(t, do(h, check()), http.StatusConflict, personalscore.CodeLocked)
}

func waitForLockWaiters(t *testing.T, f *fixture, want int) {
	t.Helper()
	for range 150 {
		var waiting int
		if err := f.db.Owner.QueryRow(context.Background(), `SELECT count(*) FROM pg_locks l
			WHERE NOT l.granted AND l.pid IN (SELECT pid FROM pg_stat_activity WHERE datname = current_database())`).Scan(&waiting); err != nil && err != pgx.ErrNoRows { //nolint:errorlint
			t.Fatal(err)
		}
		if waiting >= want {
			return
		}
		time.Sleep(10 * time.Millisecond)
	}
	t.Fatalf("fewer than %s requests wait for a lock", strconv.Itoa(want))
}
