package server_test

import (
	"encoding/json/v2"
	"net/http"
	"slices"
	"testing"
	"uuid"

	"github.com/palemo/palemo/api/internal/api/handlers"
	"github.com/palemo/palemo/api/internal/reviews"
	"github.com/palemo/palemo/api/internal/server"
)

func reviewDivisions(t *testing.T, h http.Handler, cookie string, active uuid.UUID) ([]string, string) {
	t.Helper()
	w := do(h, req(http.MethodGet, inboxPath("/api/v1/me/notifications/unread-count", active, ""), cookie, ""))
	mustStatus(t, w, http.StatusOK)
	var out struct {
		IDs []string `json:"review_division_ids"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &out); err != nil {
		t.Fatal(err)
	}
	if out.IDs == nil {
		t.Fatalf("review_division_ids is null: %s", w.Body)
	}
	return out.IDs, w.Header().Get("ETag")
}

func expectReviewDivisions(t *testing.T, h http.Handler, cookie string, active uuid.UUID, want ...uuid.UUID) {
	t.Helper()
	ids := make([]string, 0, len(want))
	for _, id := range want {
		ids = append(ids, id.String())
	}
	slices.Sort(ids)
	if got, _ := reviewDivisions(t, h, cookie, active); !slices.Equal(got, ids) {
		t.Fatalf("divisions with a waiting review = %v, want %v", got, ids)
	}
}

func TestOtherDivisionsWithPendingReview(t *testing.T) {
	t.Parallel()
	e := newUndoEnv(t, nil)
	f, h := e.f, e.h
	home := f.seedDivision(t, f.tenant, "Home")
	f.addMember(t, f.tenant, home, e.sup, "staff")
	f.addMember(t, f.tenant, home, e.staff, "staff")
	manager := f.addUser(t, f.tenant, "manager@example.test", "manager")
	managerCookie, adminCookie := f.login(t, manager), f.login(t, f.admin)

	expectReviewDivisions(t, h, e.supCookie, home, e.div)
	expectReviewDivisions(t, h, e.supCookie, e.div)
	expectReviewDivisions(t, h, e.staffCookie, home)
	expectReviewDivisions(t, h, managerCookie, home)
	expectReviewDivisions(t, h, adminCookie, home)

	setPool := func(pool string) {
		f.exec(t, f.tenant, `ALTER TABLE reviews DISABLE TRIGGER reviews_guard_update`)
		f.exec(t, f.tenant, `UPDATE reviews SET reviewer_pool = $2 WHERE id = $1`, uuid.MustParse(e.review), pool)
		f.exec(t, f.tenant, `ALTER TABLE reviews ENABLE TRIGGER reviews_guard_update`)
	}
	setPool("managers")
	expectReviewDivisions(t, h, managerCookie, home, e.div)
	expectReviewDivisions(t, h, adminCookie, home)
	expectReviewDivisions(t, h, e.supCookie, home)
	setPool("admins")
	expectReviewDivisions(t, h, adminCookie, home, e.div)
	expectReviewDivisions(t, h, managerCookie, home)
	setPool("assigned_reviewers")
	expectReviewDivisions(t, h, e.supCookie, home)
	f.exec(t, f.tenant, `INSERT INTO review_reviewers (tenant_id, review_id, user_id) VALUES ($1, $2, $3)`, f.tenant, uuid.MustParse(e.review), e.sup)
	expectReviewDivisions(t, h, e.supCookie, home, e.div)
	setPool("task_reviewers")
	expectReviewDivisions(t, h, e.supCookie, home)
	f.exec(t, f.tenant, `INSERT INTO task_reviewers (tenant_id, task_id, user_id) VALUES ($1, $2, $3)`, f.tenant, e.s.task, e.sup)
	expectReviewDivisions(t, h, e.supCookie, home, e.div)
}

func TestOtherDivisionsWithPendingReviewFollowsTheQueue(t *testing.T) {
	t.Parallel()
	e := newUndoEnv(t, nil)
	f, h := e.f, e.h
	home := f.seedDivision(t, f.tenant, "Home")
	f.addMember(t, f.tenant, home, e.sup, "staff")
	f.addMember(t, f.tenant, home, e.peerSup, "staff")

	_, waiting := reviewDivisions(t, h, e.supCookie, home)
	e.decide(t, `{"decision":"approve"}`)
	expectReviewDivisions(t, h, e.supCookie, home)
	if _, tag := reviewDivisions(t, h, e.supCookie, home); tag == waiting {
		t.Fatalf("ETag unchanged after the review was decided: %s", tag)
	}
	mustStatus(t, do(h, undoReq(e.review, e.supCookie)), http.StatusOK)
	expectReviewDivisions(t, h, e.supCookie, home, e.div)

	f.exec(t, f.tenant, `UPDATE tasks SET deleted_at = now() WHERE id = $1`, e.s.task)
	expectReviewDivisions(t, h, e.supCookie, home)
	f.exec(t, f.tenant, `UPDATE tasks SET deleted_at = NULL WHERE id = $1`, e.s.task)
	f.exec(t, f.tenant, `UPDATE divisions SET archived_at = now() WHERE id = $1`, e.div)
	expectReviewDivisions(t, h, e.supCookie, home)
	f.exec(t, f.tenant, `UPDATE divisions SET archived_at = NULL WHERE id = $1`, e.div)
	expectReviewDivisions(t, h, e.supCookie, home, e.div)

	f.exec(t, f.tenant, `INSERT INTO task_assignees (tenant_id, task_id, user_id, is_primary) VALUES ($1, $2, $3, false)`, f.tenant, e.s.task, e.sup)
	expectReviewDivisions(t, h, e.supCookie, home)
	expectReviewDivisions(t, h, e.peerSupC, home, e.div)
	f.exec(t, f.tenant, `DELETE FROM division_members WHERE division_id = $1 AND user_id = $2`, e.div, e.peerSup)
	expectReviewDivisions(t, h, e.peerSupC, home)
}

func TestOtherDivisionsWithPendingReviewStaysInTheTenant(t *testing.T) {
	t.Parallel()
	e := newUndoEnv(t, nil)
	f := e.f
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	other := f.db.SeedTenant(t, "Other")
	foreign := f.seedDivision(t, other, "Foreign")
	for _, role := range []string{"manager", "admin"} {
		cookie := f.loginIn(t, other, f.addUser(t, other, role+"@foreign.test", role))
		expectReviewDivisions(t, h, cookie, foreign)
	}
}

func TestReviewNoteOfMarksOnlyIsMissing(t *testing.T) {
	t.Parallel()
	e := newUndoEnv(t, nil)
	for _, note := range []string{"****", "- ", "---", "&nbsp;"} {
		problemOf(t, do(e.h, decideReq(e.review, e.supCookie, `{"decision":"reject","notes":"`+note+`"}`)),
			http.StatusUnprocessableEntity, reviews.CodeReviewNotesRequired)
	}
	e.decide(t, `{"decision":"approve","notes":"****"}`)
	if n := e.f.countRows(t, e.f.tenant, `SELECT count(*) FROM reviews WHERE id = $1 AND notes IS NULL`, uuid.MustParse(e.review)); n != 1 {
		t.Fatal("a note without content was stored")
	}
}
