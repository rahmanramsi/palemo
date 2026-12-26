package server_test

import (
	"encoding/json"
	"net/http"
	"slices"
	"testing"
	"uuid"

	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
)

func otherDivisions(t *testing.T, h http.Handler, cookie string, active uuid.UUID) ([]string, string) {
	t.Helper()
	w := do(h, req(http.MethodGet, inboxPath("/api/v1/me/notifications/unread-count", active, ""), cookie, ""))
	if w.Code != http.StatusOK {
		t.Fatalf("unread-count = %d %s", w.Code, w.Body)
	}
	var out struct {
		OtherDivisionIDs []string `json:"other_division_ids"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &out); err != nil {
		t.Fatal(err)
	}
	if out.OtherDivisionIDs == nil {
		t.Fatalf("other_division_ids is null: %s", w.Body)
	}
	return out.OtherDivisionIDs, w.Header().Get("ETag")
}

func expectOtherDivisions(t *testing.T, h http.Handler, cookie string, active uuid.UUID, want ...uuid.UUID) {
	t.Helper()
	ids := make([]string, 0, len(want))
	for _, id := range want {
		ids = append(ids, id.String())
	}
	slices.Sort(ids)
	if got, _ := otherDivisions(t, h, cookie, active); !slices.Equal(got, ids) {
		t.Fatalf("other divisions = %v, want %v", got, ids)
	}
}

func (e *collabEnv) notifyTask(t *testing.T, recipient, division, task uuid.UUID) {
	t.Helper()
	e.f.exec(t, e.f.tenant, `INSERT INTO notifications (tenant_id, recipient_id, kind, task_id, division_id, source_id, actor_id)
		VALUES ($1, $2, 'task_assigned', $3, $4, $5, $6)`, e.f.tenant, recipient, task, division, uuid.NewV7(), nil)
}

func TestOtherDivisionsWithUnreadPerRole(t *testing.T) {
	t.Parallel()
	e := newCollabEnv(t)
	f, h := e.f, e.h
	taskB := e.standaloneTask(t, e.divB, &e.staffB)
	f.addMember(t, f.tenant, e.divB, e.staffC, "supervisor")
	adminCookie := f.login(t, f.admin)
	for _, recipient := range []uuid.UUID{e.staffA, e.staffC, e.mgr, f.admin} {
		e.notifyTask(t, recipient, e.divB, taskB)
	}

	expectOtherDivisions(t, h, e.cCookie, e.divA, e.divB)
	expectOtherDivisions(t, h, e.cCookie, e.divB)
	expectOtherDivisions(t, h, e.mgrCookie, e.divA, e.divB)
	expectOtherDivisions(t, h, adminCookie, e.divA, e.divB)
	expectOtherDivisions(t, h, e.aCookie, e.divA)
	expectOtherDivisions(t, h, e.bCookie, e.divB)
}

func TestOtherDivisionsWithUnreadAfterLeavingArchivingOrDeleting(t *testing.T) {
	t.Parallel()
	e := newCollabEnv(t)
	f, h := e.f, e.h
	taskB := e.standaloneTask(t, e.divB, &e.staffB)
	f.addMember(t, f.tenant, e.divB, e.staffC, "staff")
	e.notifyTask(t, e.staffC, e.divB, taskB)
	e.notifyTask(t, e.mgr, e.divB, taskB)
	expectOtherDivisions(t, h, e.cCookie, e.divA, e.divB)

	f.exec(t, f.tenant, `DELETE FROM division_members WHERE division_id = $1 AND user_id = $2`, e.divB, e.staffC)
	expectOtherDivisions(t, h, e.cCookie, e.divA)
	problemOf(t, do(h, req(http.MethodGet, inboxPath("/api/v1/me/notifications/unread-count", e.divB, ""), e.cCookie, "")),
		http.StatusNotFound, httpx.CodeNotFound)

	f.addMember(t, f.tenant, e.divB, e.staffC, "staff")
	f.exec(t, f.tenant, `UPDATE divisions SET archived_at = now() WHERE id = $1`, e.divB)
	expectOtherDivisions(t, h, e.cCookie, e.divA)
	expectOtherDivisions(t, h, e.mgrCookie, e.divA)

	f.exec(t, f.tenant, `UPDATE divisions SET archived_at = NULL, deleted_at = now() WHERE id = $1`, e.divB)
	expectOtherDivisions(t, h, e.cCookie, e.divA)
	expectOtherDivisions(t, h, e.mgrCookie, e.divA)
}

func TestOtherDivisionsWithUnreadFollowsTheInboxRules(t *testing.T) {
	t.Parallel()
	e := newCollabEnv(t)
	f, h := e.f, e.h
	taskB := e.standaloneTask(t, e.divB, &e.staffB)
	f.addMember(t, f.tenant, e.divB, e.staffC, "supervisor")
	f.exec(t, f.tenant, `INSERT INTO notifications (tenant_id, recipient_id, kind, source_id, division_id, digest_scope, overdue_count, review_count)
		VALUES ($1, $2, 'team_digest', $3, NULL, 'organization', 2, 1)`, f.tenant, e.mgr, uuid.NewV7())
	expectOtherDivisions(t, h, e.mgrCookie, e.divA)

	e.notifyTask(t, e.staffC, e.divB, taskB)
	_, unreadTag := otherDivisions(t, h, e.cCookie, e.divA)
	set := func(change string) {
		f.exec(t, f.tenant, `UPDATE notifications SET `+change+` WHERE recipient_id = $1`, e.staffC)
	}
	set(`read_at = now()`)
	expectOtherDivisions(t, h, e.cCookie, e.divA)
	if _, tag := otherDivisions(t, h, e.cCookie, e.divA); tag == unreadTag {
		t.Fatalf("ETag unchanged after the other division was read: %s", tag)
	}
	set(`read_at = NULL, archived_at = now()`)
	expectOtherDivisions(t, h, e.cCookie, e.divA)
	set(`archived_at = NULL, snoozed_until = now() + interval '1 day'`)
	expectOtherDivisions(t, h, e.cCookie, e.divA)
	set(`snoozed_until = NULL`)
	expectOtherDivisions(t, h, e.cCookie, e.divA, e.divB)

	f.exec(t, f.tenant, `UPDATE tasks SET deleted_at = now() WHERE id = $1`, taskB)
	expectOtherDivisions(t, h, e.cCookie, e.divA)
	if n, _ := unreadCount(t, h, e.cCookie, e.divB); n != 0 {
		t.Fatalf("inbox of B counts a deleted task: %d", n)
	}

	obj := f.seedObjective(t, f.tenant, e.divB, f.admin, 2027, "Grow")
	kpi := f.seedCheckinKPI(t, f.tenant, e.divB, obj, f.admin, &e.staffC)
	f.exec(t, f.tenant, `INSERT INTO notifications (tenant_id, recipient_id, kind, kpi_id, division_id, source_id, actor_id)
		VALUES ($1, $2, 'kpi_feedback', $3, $4, $5, $6)`, f.tenant, e.staffC, kpi, e.divB, uuid.NewV7(), f.admin)
	expectOtherDivisions(t, h, e.cCookie, e.divA, e.divB)
	f.exec(t, f.tenant, `UPDATE objectives SET deleted_at = now() WHERE id = $1`, obj)
	expectOtherDivisions(t, h, e.cCookie, e.divA)
}

func TestOtherDivisionsWithUnreadStaysInTheTenant(t *testing.T) {
	t.Parallel()
	e := newCollabEnv(t)
	f, h := e.f, e.h
	other := f.db.SeedTenant(t, "Other")
	foreignA, foreignB := f.seedDivision(t, other, "Foreign A"), f.seedDivision(t, other, "Foreign B")
	foreignManager := f.addUser(t, other, "foreign@example.test", "manager")
	foreignCookie := f.loginIn(t, other, foreignManager)
	f.exec(t, other, `INSERT INTO notifications (tenant_id, recipient_id, kind, source_id, division_id, digest_scope, overdue_count, review_count)
		VALUES ($1, $2, 'team_digest', $3, $4, 'division', 1, 0)`, other, foreignManager, uuid.NewV7(), foreignB)
	taskB := e.standaloneTask(t, e.divB, &e.staffB)
	e.notifyTask(t, e.mgr, e.divB, taskB)

	expectOtherDivisions(t, h, foreignCookie, foreignA, foreignB)
	expectOtherDivisions(t, h, e.mgrCookie, e.divA, e.divB)
	problemOf(t, do(h, req(http.MethodGet, inboxPath("/api/v1/me/notifications/unread-count", e.divA, ""), foreignCookie, "")),
		http.StatusNotFound, httpx.CodeNotFound)
}
