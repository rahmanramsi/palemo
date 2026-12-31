package server_test

import (
	"context"
	"encoding/json/v2"
	"net/http"
	"net/http/httptest"
	"slices"
	"sync"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/api/internal/api/handlers"
	"github.com/palemo/palemo/api/internal/authz"
	"github.com/palemo/palemo/api/internal/collab"
	"github.com/palemo/palemo/api/internal/platform/db"
	"github.com/palemo/palemo/api/internal/reviews"
	"github.com/palemo/palemo/api/internal/server"
	"github.com/palemo/palemo/api/internal/tasks"
)

type undoEnv struct {
	f                                *fixture
	h                                http.Handler
	deps                             *handlers.Deps
	div                              uuid.UUID
	staff, sup, peerSup              uuid.UUID
	staffCookie, supCookie, peerSupC string
	s                                taskSeed
	review                           string
}

type recordedEvents struct {
	mu     sync.Mutex
	events []collab.Event
}

func (r *recordedEvents) Enqueue(_ context.Context, _ pgx.Tx, ev collab.Event) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.events = append(r.events, ev)
	return nil
}

func newUndoEnv(t *testing.T, events collab.Enqueuer) *undoEnv {
	t.Helper()
	f := newFixture(t)
	e := &undoEnv{f: f, deps: f.deps()}
	e.deps.Events = events
	e.h = f.handler(t, handlers.New(e.deps), server.Options{})
	e.div = f.seedDivision(t, f.tenant, "A")
	e.staff = f.addUser(t, f.tenant, "staff@example.test", "staff")
	e.sup = f.addUser(t, f.tenant, "sup@example.test", "supervisor")
	e.peerSup = f.addUser(t, f.tenant, "peer@example.test", "supervisor")
	f.seedTeam(t, f.tenant, e.div, "Team A", e.staff)
	f.addMember(t, f.tenant, e.div, e.sup, "supervisor")
	f.addMember(t, f.tenant, e.div, e.peerSup, "supervisor")
	e.staffCookie, e.supCookie, e.peerSupC = f.login(t, e.staff), f.login(t, e.sup), f.login(t, e.peerSup)
	e.s = f.seedTaskWork(t, f.tenant, e.div, f.admin, &e.staff)
	e.review, _ = submitOK(t, e.h, e.s.task, e.staffCookie)
	return e
}

func undoReq(review, cookie string) *http.Request {
	return withIdemKey(req(http.MethodPost, "/api/v1/reviews/"+review+"/decision/undo", cookie, ""))
}

func (e *undoEnv) decide(t *testing.T, body string) {
	t.Helper()
	mustStatus(t, do(e.h, decideReq(e.review, e.supCookie, body)), http.StatusOK)
}

func (e *undoEnv) wantDecided(t *testing.T, want int) {
	t.Helper()
	if n := e.f.countRows(t, e.f.tenant, `SELECT count(*) FROM reviews WHERE id = $1 AND decided_by IS NOT NULL`, uuid.MustParse(e.review)); n != want {
		t.Fatalf("decided reviews = %d, want %d", n, want)
	}
}

func reviewStatus(t *testing.T, w *httptest.ResponseRecorder) string {
	t.Helper()
	mustStatus(t, w, http.StatusOK)
	var b struct {
		Status        string  `json:"status"`
		DecisionNotes *string `json:"decision_notes"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &b); err != nil {
		t.Fatal(err)
	}
	if b.Status == reviews.StatusPending && b.DecisionNotes != nil {
		t.Fatalf("a pending review keeps its decision note %q", *b.DecisionNotes)
	}
	return b.Status
}

func TestUndoReviewDecisionRestoresTheTask(t *testing.T) {
	t.Parallel()
	for name, body := range map[string]string{
		"approve":          `{"decision":"approve","notes":"Good"}`,
		"request_revision": `{"decision":"request_revision","notes":"Check totals"}`,
		"reject":           `{"decision":"reject","notes":"No"}`,
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			e := newUndoEnv(t, nil)
			column := uuid.NewV7()
			e.f.exec(t, e.f.tenant, `INSERT INTO project_board_columns (id, tenant_id, project_id, name, category, position, created_by)
				VALUES ($1, $2, $3, 'Second look', 'review', 7, $4)`, column, e.f.tenant, e.s.project, e.f.admin)
			e.f.exec(t, e.f.tenant, `UPDATE tasks SET board_column_id = $2 WHERE id = $1`, e.s.task, column)
			before := getTask(t, e.h, e.s.task, e.supCookie)
			e.decide(t, body)
			if n := e.f.countRows(t, e.f.tenant, `SELECT count(*) FROM notifications WHERE recipient_id = $1 AND source_id = $2`, e.staff, uuid.MustParse(e.review)); n == 0 {
				t.Fatal("the decision did not notify the PIC")
			}
			if got := reviewStatus(t, do(e.h, undoReq(e.review, e.supCookie))); got != reviews.StatusPending {
				t.Fatalf("review = %s", got)
			}
			after := getTask(t, e.h, e.s.task, e.supCookie)
			if after.Status != tasks.StatusReview || after.CompletedAt != nil || after.RevisionRequested || after.Version != before.Version+2 {
				t.Fatalf("task after undo = %+v, before the decision %+v", after, before)
			}
			if n := e.f.countRows(t, e.f.tenant, `SELECT count(*) FROM tasks WHERE id = $1 AND board_column_id = $2`, e.s.task, column); n != 1 {
				t.Error("the board column was not restored")
			}
			if n := e.f.countRows(t, e.f.tenant, `SELECT count(*) FROM notifications WHERE recipient_id = $1 AND source_id = $2`, e.staff, uuid.MustParse(e.review)); n != 0 {
				t.Errorf("%d notifications of the undone decision remain", n)
			}
			if n := e.f.countRows(t, e.f.tenant, `SELECT count(*) FROM notifications WHERE recipient_id = $1 AND kind = 'review_requested'`, e.sup); n != 1 {
				t.Errorf("review request notifications = %d, want 1", n)
			}
			if n := e.f.countRows(t, e.f.tenant, `SELECT count(*) FROM audit_events WHERE actor_id = $1 AND request_id IS NOT NULL
				AND ((action = 'review.undo_decision' AND entity_id = $2) OR (action = 'task.undo_review_decision' AND entity_id = $3))`,
				e.sup, uuid.MustParse(e.review), e.s.task); n != 2 {
				t.Errorf("audit events = %d, want 2", n)
			}
			e.decide(t, `{"decision":"approve"}`)
			if n := e.f.countRows(t, e.f.tenant, `SELECT count(*) FROM notifications WHERE recipient_id = $1 AND kind = 'review_approved'`, e.staff); n != 1 {
				t.Errorf("notifications of the second decision = %d, want 1", n)
			}
		})
	}
}

func TestUndoReviewDecisionOfTaskAlreadyDone(t *testing.T) {
	t.Parallel()
	e := newUndoEnv(t, nil)
	e.f.exec(t, e.f.tenant, `UPDATE tasks SET status = 'done', completed_at = '2026-03-04T05:06:07Z' WHERE id = $1`, e.s.task)
	e.decide(t, `{"decision":"approve"}`)
	reviewStatus(t, do(e.h, undoReq(e.review, e.supCookie)))
	if n := e.f.countRows(t, e.f.tenant, `SELECT count(*) FROM tasks WHERE id = $1 AND status = 'done' AND completed_at = '2026-03-04T05:06:07Z'`, e.s.task); n != 1 {
		t.Fatal("the completion time from before the decision was not restored")
	}
}

func TestUndoReviewDecisionDenied(t *testing.T) {
	t.Parallel()
	e := newUndoEnv(t, nil)
	f := e.f
	divB := f.seedDivision(t, f.tenant, "B")
	supB := f.addUser(t, f.tenant, "supb@example.test", "supervisor")
	f.addMember(t, f.tenant, divB, supB, "supervisor")
	other := f.db.SeedTenant(t, "Other")
	foreign := f.addUser(t, other, "foreign@example.test", "admin")

	problemOf(t, do(e.h, undoReq(e.review, e.supCookie)), http.StatusConflict, tasks.CodeInvalidStatusTransition)
	e.decide(t, `{"decision":"approve"}`)
	problemOf(t, do(e.h, undoReq(e.review, e.peerSupC)), http.StatusForbidden, authz.CodeForbidden)
	problemOf(t, do(e.h, undoReq(e.review, e.staffCookie)), http.StatusForbidden, authz.CodeSelfReviewForbidden)
	problemOf(t, do(e.h, undoReq(e.review, f.login(t, f.admin))), http.StatusForbidden, authz.CodeNotAReviewer)
	problemOf(t, do(e.h, undoReq(e.review, f.login(t, supB))), http.StatusNotFound, "not_found")
	problemOf(t, do(e.h, undoReq(e.review, f.loginIn(t, other, foreign))), http.StatusNotFound, "not_found")
	problemOf(t, do(e.h, undoReq(uuid.NewV7().String(), e.supCookie)), http.StatusNotFound, "not_found")
	if w := do(e.h, req(http.MethodPost, "/api/v1/reviews/"+e.review+"/decision/undo", e.supCookie, "")); w.Code/100 != 4 {
		t.Fatalf("without Idempotency-Key = %d", w.Code)
	}
	e.wantDecided(t, 1)

	f.exec(t, f.tenant, `UPDATE projects SET status = 'completed', completed_at = now() WHERE id = $1`, e.s.project)
	problemOf(t, do(e.h, undoReq(e.review, e.supCookie)), http.StatusConflict, tasks.CodeProjectClosed)
	f.exec(t, f.tenant, `UPDATE projects SET status = 'active', completed_at = NULL WHERE id = $1`, e.s.project)
	f.exec(t, f.tenant, `UPDATE divisions SET archived_at = now() WHERE id = $1`, e.div)
	problemOf(t, do(e.h, undoReq(e.review, e.supCookie)), http.StatusConflict, "division_archived")
	f.exec(t, f.tenant, `UPDATE divisions SET archived_at = NULL WHERE id = $1`, e.div)
	e.wantDecided(t, 1)

	f.exec(t, f.tenant, `UPDATE division_members SET role = 'staff' WHERE user_id = $1`, e.sup)
	problemOf(t, do(e.h, undoReq(e.review, f.login(t, e.sup))), http.StatusForbidden, authz.CodeNotAReviewer)
	e.wantDecided(t, 1)
}

func TestUndoReviewDecisionExpiredAndChanged(t *testing.T) {
	t.Parallel()
	e := newUndoEnv(t, nil)
	e.decide(t, `{"decision":"approve"}`)
	e.deps.Now = func() time.Time { return time.Now().Add(reviews.UndoDecisionWindow + time.Second) }
	problemOf(t, do(e.h, undoReq(e.review, e.supCookie)), http.StatusUnprocessableEntity, collab.CodeUndoExpired)
	e.deps.Now = nil
	cur := getTask(t, e.h, e.s.task, e.supCookie)
	mustStatus(t, do(e.h, moveReq(e.s.task, e.supCookie, `{"status":"in_progress"}`)), http.StatusOK)
	mustStatus(t, do(e.h, moveReq(e.s.task, e.supCookie, `{"status":"done"}`)), http.StatusOK)
	if got := getTask(t, e.h, e.s.task, e.supCookie); got.Status != cur.Status || got.Version == cur.Version {
		t.Fatalf("task = %+v", got)
	}
	problemOf(t, do(e.h, undoReq(e.review, e.supCookie)), http.StatusPreconditionFailed, "version_mismatch")
	e.wantDecided(t, 1)
}

func TestUndoReviewDecisionKeepsCardPlacement(t *testing.T) {
	t.Parallel()
	e := newUndoEnv(t, nil)
	neighbor := e.f.seedTaskWork(t, e.f.tenant, e.div, e.f.admin, &e.staff)
	e.decide(t, `{"decision":"approve"}`)
	mustStatus(t, do(e.h, moveReq(e.s.task, e.supCookie, `{"status":"done","after_id":"`+neighbor.task.String()+`"}`)), http.StatusOK)
	reviewStatus(t, do(e.h, undoReq(e.review, e.supCookie)))
}

func TestUndoReviewDecisionRepeatedAndConcurrent(t *testing.T) {
	t.Parallel()
	e := newUndoEnv(t, nil)
	e.decide(t, `{"decision":"approve"}`)
	const callers = 6
	codes := make([]int, callers)
	var wg sync.WaitGroup
	for i := range callers {
		wg.Go(func() { codes[i] = do(e.h, undoReq(e.review, e.supCookie)).Code })
	}
	wg.Wait()
	slices.Sort(codes)
	if codes[0] != http.StatusOK || codes[1] != http.StatusConflict || codes[callers-1] != http.StatusConflict {
		t.Fatalf("codes = %v, want one 200 and 409 for the rest", codes)
	}

	e.decide(t, `{"decision":"approve"}`)
	key := "undo-" + uuid.NewV7().String()
	first := do(e.h, idempotent(req(http.MethodPost, "/api/v1/reviews/"+e.review+"/decision/undo", e.supCookie, ""), key))
	again := do(e.h, idempotent(req(http.MethodPost, "/api/v1/reviews/"+e.review+"/decision/undo", e.supCookie, ""), key))
	mustStatus(t, first, http.StatusOK)
	mustStatus(t, again, http.StatusOK)
	if first.Body.String() != again.Body.String() {
		t.Error("the replay differs from the first answer")
	}
	if n := e.f.countRows(t, e.f.tenant, `SELECT count(*) FROM audit_events WHERE action = 'review.undo_decision'`); n != 2 {
		t.Errorf("undo audit events = %d, want 2", n)
	}
}

func TestUndoneDecisionIsNotAnnouncedLater(t *testing.T) {
	t.Parallel()
	rec := &recordedEvents{}
	e := newUndoEnv(t, rec)
	e.f.exec(t, e.f.tenant, `INSERT INTO task_followers (tenant_id, task_id, user_id, reason) VALUES ($1, $2, $3, 'manual')`, e.f.tenant, e.s.task, e.peerSup)
	rec.events = nil
	e.decide(t, `{"decision":"approve"}`)
	late := slices.Clone(rec.events)
	if len(late) != 2 {
		t.Fatalf("events of a decision = %d, want 2", len(late))
	}
	reviewStatus(t, do(e.h, undoReq(e.review, e.supCookie)))
	deliver := func() {
		t.Helper()
		for _, ev := range late {
			if err := db.InTenantTx(context.Background(), e.f.db.App, e.f.tenant, func(tx pgx.Tx) error {
				return collab.FanOut(context.Background(), tx, ev)
			}); err != nil {
				t.Fatal(err)
			}
		}
	}
	const announced = `SELECT count(*) FROM notifications WHERE kind IN ('review_approved', 'task_status_changed')`
	deliver()
	if n := e.f.countRows(t, e.f.tenant, announced); n != 0 {
		t.Fatalf("%d notifications of an undone decision", n)
	}
	e.decide(t, `{"decision":"approve"}`)
	deliver()
	if n := e.f.countRows(t, e.f.tenant, announced); n != 2 {
		t.Fatalf("notifications of a standing decision = %d, want 2", n)
	}
}

func TestReviewGuardOnlyAllowsRecentUndo(t *testing.T) {
	t.Parallel()
	e := newUndoEnv(t, nil)
	e.decide(t, `{"decision":"approve"}`)
	run := func(sql string) error {
		return db.InTenantTx(context.Background(), e.f.db.App, e.f.tenant, func(tx pgx.Tx) error {
			_, err := tx.Exec(context.Background(), sql, uuid.MustParse(e.review))
			return err
		})
	}
	for name, sql := range map[string]string{
		"other decision":  `UPDATE reviews SET status = 'rejected', notes = 'x' WHERE id = $1`,
		"withdrawn":       `UPDATE reviews SET status = 'withdrawn', decided_by = NULL WHERE id = $1`,
		"submission note": `UPDATE reviews SET status = 'pending', decided_by = NULL, decided_at = NULL, notes = NULL, submit_notes = 'x' WHERE id = $1`,
		"decision note":   `UPDATE reviews SET notes = 'x' WHERE id = $1`,
	} {
		if err := run(sql); err == nil {
			t.Errorf("%s: the database accepted a change of a decided review", name)
		}
	}
	old := newUndoEnv(t, nil)
	old.f.exec(t, old.f.tenant, `UPDATE reviews SET status = 'approved', decided_by = $2, decided_at = now() - interval '3 minutes' WHERE id = $1`, uuid.MustParse(old.review), old.sup)
	if err := db.InTenantTx(context.Background(), old.f.db.App, old.f.tenant, func(tx pgx.Tx) error {
		_, err := tx.Exec(context.Background(), `UPDATE reviews SET status = 'pending', decided_by = NULL, decided_at = NULL WHERE id = $1`, uuid.MustParse(old.review))
		return err
	}); err == nil {
		t.Error("the database accepted an undo after 2 minutes")
	}
}

func (e *undoEnv) rank(t *testing.T, task uuid.UUID) (rank string) {
	t.Helper()
	if err := db.InTenantTx(context.Background(), e.f.db.App, e.f.tenant, func(tx pgx.Tx) error {
		return tx.QueryRow(context.Background(), `SELECT board_rank FROM tasks WHERE id = $1`, task).Scan(&rank)
	}); err != nil {
		t.Fatal(err)
	}
	return rank
}

func TestUndoReviewDecisionRestoresCardPosition(t *testing.T) {
	t.Parallel()
	e := newUndoEnv(t, nil)
	first := e.f.seedTaskWork(t, e.f.tenant, e.div, e.f.admin, &e.staff).task
	last := e.f.seedTaskWork(t, e.f.tenant, e.div, e.f.admin, &e.staff).task
	for task, rank := range map[uuid.UUID]string{first: "zB", e.s.task: "zM", last: "zX"} {
		e.f.exec(t, e.f.tenant, `UPDATE tasks SET board_rank = $2 WHERE id = $1`, task, rank)
	}
	drag := func(cookie string) string {
		t.Helper()
		moveOK(t, e.h, e.s.task, cookie, `{"status":"done","after_id":"`+last.String()+`"}`)
		got := e.rank(t, e.s.task)
		if got <= "zX" {
			t.Fatalf("rank after the drag = %q", got)
		}
		return got
	}

	e.decide(t, `{"decision":"approve"}`)
	dragged := drag(e.supCookie)
	reviewStatus(t, do(e.h, undoReq(e.review, e.supCookie)))
	if got := e.rank(t, e.s.task); got != "zM" {
		t.Fatalf("rank after undo = %q, want zM", got)
	}
	if n := e.f.countRows(t, e.f.tenant, `SELECT count(*) FROM audit_events WHERE action = 'task.undo_review_decision' AND entity_id = $1
		AND before->>'board_rank' = $2 AND after->>'board_rank' = 'zM'`, e.s.task, dragged); n != 1 {
		t.Errorf("audited position changes = %d, want 1", n)
	}

	e.decide(t, `{"decision":"approve"}`)
	drag(e.supCookie)
	e.f.exec(t, e.f.tenant, `UPDATE tasks SET board_rank = 'zM' WHERE id = $1`, first)
	reviewStatus(t, do(e.h, undoReq(e.review, e.supCookie)))
	if got := e.rank(t, e.s.task); got <= "zM" || got >= "zX" {
		t.Fatalf("rank after undo with the place taken = %q, want between zM and zX", got)
	}

	e.decide(t, `{"decision":"approve"}`)
	placed := drag(e.f.login(t, e.f.admin))
	reviewStatus(t, do(e.h, undoReq(e.review, e.supCookie)))
	if got := e.rank(t, e.s.task); got != placed {
		t.Fatalf("undo replaced another person's placement %q with %q", placed, got)
	}
}

func TestUndoReviewDecisionRestoresColumnOfDoneTask(t *testing.T) {
	t.Parallel()
	e := newUndoEnv(t, nil)
	from, to := uuid.NewV7(), uuid.NewV7()
	for i, column := range []uuid.UUID{from, to} {
		e.f.exec(t, e.f.tenant, `INSERT INTO project_board_columns (id, tenant_id, project_id, name, category, position, created_by)
			VALUES ($1, $2, $3, $4, 'done', $5, $6)`, column, e.f.tenant, e.s.project, column.String(), 7+i, e.f.admin)
	}
	e.f.exec(t, e.f.tenant, `UPDATE tasks SET status = 'done', completed_at = now(), board_column_id = $2 WHERE id = $1`, e.s.task, from)
	inColumn := func(column uuid.UUID) bool {
		return e.f.countRows(t, e.f.tenant, `SELECT count(*) FROM tasks WHERE id = $1 AND board_column_id = $2`, e.s.task, column) == 1
	}
	for name, tc := range map[string]struct {
		cookie string
		want   uuid.UUID
	}{"own": {e.supCookie, from}, "other": {e.f.login(t, e.f.admin), to}} {
		e.f.exec(t, e.f.tenant, `UPDATE tasks SET board_column_id = $2 WHERE id = $1`, e.s.task, from)
		e.decide(t, `{"decision":"approve"}`)
		moveOK(t, e.h, e.s.task, tc.cookie, `{"column_id":"`+to.String()+`"}`)
		reviewStatus(t, do(e.h, undoReq(e.review, e.supCookie)))
		if !inColumn(tc.want) {
			t.Errorf("%s: undo left the card in the wrong column", name)
		}
	}
}

func TestUndoReviewDecisionRestoresArchive(t *testing.T) {
	t.Parallel()
	for _, decision := range []string{"approve", "request_revision", "reject"} {
		t.Run(decision, func(t *testing.T) {
			t.Parallel()
			e := newUndoEnv(t, nil)
			sub := func() uuid.UUID {
				id := e.f.seedTaskWork(t, e.f.tenant, e.div, e.f.admin, &e.staff).task
				e.f.exec(t, e.f.tenant, `UPDATE tasks SET parent_task_id = $2 WHERE id = $1`, id, e.s.task)
				return id
			}
			kept, changed, open := sub(), sub(), sub()
			const at = "2026-03-04T05:06:07Z"
			e.f.exec(t, e.f.tenant, `UPDATE tasks SET status = 'done', completed_at = now(), archived_at = $2::timestamptz, archived_by = $3 WHERE id = $1`,
				e.s.task, at, e.f.admin)
			e.f.exec(t, e.f.tenant, `UPDATE tasks SET archived_at = $2::timestamptz, archived_by = $3, archived_with_parent = true WHERE id = ANY($1)`,
				[]uuid.UUID{kept, changed}, at, e.f.admin)
			archived := func(ids ...uuid.UUID) int {
				t.Helper()
				return e.f.countRows(t, e.f.tenant, `SELECT count(*) FROM tasks WHERE id = ANY($1) AND archived_at = $2::timestamptz AND archived_by = $3
					AND archived_with_parent = (parent_task_id IS NOT NULL)`, ids, at, e.f.admin)
			}
			e.decide(t, `{"decision":"`+decision+`","notes":"Check"}`)
			reopened := decision == "request_revision"
			if n := archived(e.s.task, kept, changed); (n == 0) != reopened || (n == 3) == reopened {
				t.Fatalf("archived after the decision = %d", n)
			}
			wantSubs := 2
			if reopened {
				moveOK(t, e.h, changed, e.f.login(t, e.f.admin), `{"status":"in_progress"}`)
				wantSubs = 1
			}
			reviewStatus(t, do(e.h, undoReq(e.review, e.supCookie)))
			if archived(e.s.task) != 1 || archived(kept) != 1 || archived(kept, changed) != wantSubs || archived(open) != 0 {
				t.Fatalf("after undo: task %d, kept %d, both %d, open %d", archived(e.s.task), archived(kept), archived(kept, changed), archived(open))
			}
			wantAudits := 0
			if reopened {
				wantAudits = 2
			}
			if n := e.f.countRows(t, e.f.tenant, `SELECT count(*) FROM audit_events WHERE actor_id = $1 AND request_id IS NOT NULL
				AND ((action = 'task.undo_review_decision' AND entity_id = $2 AND after->>'archived' = 'true')
					OR (action = 'task.archive' AND entity_id = $3))`, e.sup, e.s.task, kept); n != wantAudits {
				t.Errorf("archive audits = %d, want %d", n, wantAudits)
			}
		})
	}
}

func TestUndoReviewDecisionBlockedByLaterUnarchive(t *testing.T) {
	t.Parallel()
	e := newUndoEnv(t, nil)
	e.f.exec(t, e.f.tenant, `UPDATE tasks SET status = 'done', completed_at = now(), archived_at = now(), archived_by = $2 WHERE id = $1`, e.s.task, e.f.admin)
	e.decide(t, `{"decision":"approve"}`)
	mustStatus(t, do(e.h, withIdemKey(req(http.MethodPost, "/api/v1/tasks/"+e.s.task.String()+"/unarchive", e.supCookie, ""))), http.StatusOK)
	problemOf(t, do(e.h, undoReq(e.review, e.supCookie)), http.StatusPreconditionFailed, "version_mismatch")
	e.wantDecided(t, 1)
}
