package server_test

import (
	"encoding/json"
	"net/http"
	"slices"
	"testing"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
)

type divisionInboxJSON struct {
	Items []struct {
		SubjectType string `json:"subject_type"`
		SubjectID   string `json:"subject_id"`
		UnreadCount int    `json:"unread_count"`
		Task        *struct {
			ID    string `json:"id"`
			Key   string `json:"key"`
			Title string `json:"title"`
		} `json:"task"`
	} `json:"items"`
	NextCursor *string `json:"next_cursor"`
}

func divisionInbox(t *testing.T, h http.Handler, cookie string, division uuid.UUID, query string) divisionInboxJSON {
	t.Helper()
	w := do(h, req(http.MethodGet, inboxPath("/api/v1/me/notifications", division, query), cookie, ""))
	if w.Code != http.StatusOK {
		t.Fatalf("inbox = %d %s", w.Code, w.Body)
	}
	var out divisionInboxJSON
	if err := json.Unmarshal(w.Body.Bytes(), &out); err != nil {
		t.Fatal(err)
	}
	return out
}

func (b divisionInboxJSON) subjects() []string {
	out := make([]string, 0, len(b.Items))
	for _, it := range b.Items {
		out = append(out, it.SubjectType+":"+it.SubjectID)
	}
	slices.Sort(out)
	return out
}

func sortedSubjects(s ...string) []string {
	slices.Sort(s)
	return s
}

func TestNotificationInboxPerDivision(t *testing.T) {
	t.Parallel()
	e := newCollabEnv(t)
	f, h := e.f, e.h
	f.addMember(t, f.tenant, e.divB, e.staffC, "supervisor")
	taskB := e.standaloneTask(t, e.divB, &e.staffB)
	obj := f.seedObjective(t, f.tenant, e.divA, f.admin, 2027, "Grow")
	kpi := f.seedCheckinKPI(t, f.tenant, e.divA, obj, f.admin, &e.staffC)

	mustComment(t, postComment(h, e.task, e.aCookie, "hi "+mention(e.staffC)))
	mustComment(t, postComment(h, taskB, e.bCookie, "hi "+mention(e.staffC)))
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM notifications n JOIN tasks t ON t.tenant_id = n.tenant_id AND t.id = n.task_id
		WHERE n.recipient_id = $1 AND n.division_id = t.division_id`, e.staffC); n != 2 {
		t.Fatalf("task notifications with the task's division = %d, want 2", n)
	}
	f.exec(t, f.tenant, `INSERT INTO notifications (tenant_id, recipient_id, kind, kpi_id, division_id, source_id, actor_id)
		VALUES ($1, $2, 'kpi_feedback', $3, $4, $5, $6)`, f.tenant, e.staffC, kpi, e.divA, uuid.NewV7(), f.admin)
	f.exec(t, f.tenant, `INSERT INTO notifications (tenant_id, recipient_id, kind, source_id, division_id, digest_scope, overdue_count, review_count)
		VALUES ($1, $2, 'team_digest', $3, $4, 'division', 1, 0)`, f.tenant, e.staffC, uuid.NewV7(), e.divB)
	f.exec(t, f.tenant, `INSERT INTO notifications (tenant_id, recipient_id, kind, source_id, division_id, digest_scope, overdue_count, review_count)
		VALUES ($1, $2, 'team_digest', $3, NULL, 'organization', 2, 1)`, f.tenant, e.mgr, uuid.NewV7())

	boxA := divisionInbox(t, h, e.cCookie, e.divA, "")
	if got, want := boxA.subjects(), sortedSubjects("task:"+e.task.String(), "kpi:"+kpi.String()); !slices.Equal(got, want) {
		t.Fatalf("division A inbox = %v, want %v", got, want)
	}
	boxB := divisionInbox(t, h, e.cCookie, e.divB, "")
	if got, want := boxB.subjects(), sortedSubjects("task:"+taskB.String(), "division:"+e.divB.String()); !slices.Equal(got, want) {
		t.Fatalf("division B inbox = %v, want %v", got, want)
	}
	var key string
	f.db.Seed(t, f.tenant, func(tx pgx.Tx) error {
		return tx.QueryRow(t.Context(), `SELECT d.task_prefix || '-' || t.number FROM tasks t JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id
			WHERE t.id = $1`, e.task).Scan(&key)
	})
	for _, it := range boxA.Items {
		if it.SubjectType == "task" && (it.Task == nil || it.Task.Key != key || key == "") {
			t.Fatalf("task key = %+v, want %q", it.Task, key)
		}
	}

	countA, etagA := unreadCount(t, h, e.cCookie, e.divA)
	countB, etagB := unreadCount(t, h, e.cCookie, e.divB)
	if countA != 2 || countB != 2 || etagA == etagB {
		t.Fatalf("unread A=%d (%s) B=%d (%s)", countA, etagA, countB, etagB)
	}
	if n := len(divisionInbox(t, h, e.cCookie, e.divA, "?filter=unread").Items); n != countA {
		t.Fatalf("unread groups %d != unread count %d", n, countA)
	}

	if c, _, _ := bulk(t, h, e.cCookie, e.divA, "read", "k-div-"+uuid.NewV7().String()); c != http.StatusOK {
		t.Fatalf("bulk read = %d", c)
	}
	if n, _ := unreadCount(t, h, e.cCookie, e.divA); n != 0 {
		t.Fatalf("division A unread after bulk read = %d", n)
	}
	if n, _ := unreadCount(t, h, e.cCookie, e.divB); n != 2 {
		t.Fatalf("bulk read of A changed division B: unread = %d", n)
	}

	for _, d := range []uuid.UUID{e.divA, e.divB} {
		box := divisionInbox(t, h, e.mgrCookie, d, "")
		if got, want := box.subjects(), []string{"organization:" + f.tenant.String()}; !slices.Equal(got, want) {
			t.Fatalf("manager inbox in %s = %v", d, got)
		}
		if n, _ := unreadCount(t, h, e.mgrCookie, d); n != 1 {
			t.Fatalf("manager unread in %s = %d", d, n)
		}
	}
	if c, _, _ := bulk(t, h, e.mgrCookie, e.divB, "read", "k-div-"+uuid.NewV7().String()); c != http.StatusOK {
		t.Fatalf("manager bulk read = %d", c)
	}
	if n, _ := unreadCount(t, h, e.mgrCookie, e.divA); n != 0 {
		t.Fatalf("organization digest still unread in A = %d", n)
	}

	if box := divisionInbox(t, h, e.aCookie, e.divA, ""); len(box.Items) != 0 {
		t.Fatalf("staff A sees another user's notifications: %v", box.subjects())
	}

	page := divisionInbox(t, h, e.cCookie, e.divB, "?limit=1")
	if page.NextCursor == nil {
		t.Fatal("no next cursor")
	}
	problemOf(t, do(h, req(http.MethodGet, inboxPath("/api/v1/me/notifications", e.divA, "?limit=1&cursor="+*page.NextCursor), e.cCookie, "")),
		http.StatusBadRequest, httpx.CodeInvalidCursor)
}

func TestNotificationInboxDivisionScope(t *testing.T) {
	t.Parallel()
	e := newCollabEnv(t)
	f, h := e.f, e.h
	other := f.db.SeedTenant(t, "Other")
	foreign := f.seedDivision(t, other, "Foreign")
	paths := func(d string) []*http.Request {
		return []*http.Request{
			req(http.MethodGet, "/api/v1/me/notifications?division_id="+d, e.aCookie, ""),
			req(http.MethodGet, "/api/v1/me/notifications/unread-count?division_id="+d, e.aCookie, ""),
			withIdemKey(req(http.MethodPost, "/api/v1/me/notifications/bulk?division_id="+d, e.aCookie, `{"action":"read"}`)),
		}
	}
	mustComment(t, postComment(h, e.task, e.cCookie, "x "+mention(e.staffA)))
	for _, d := range []uuid.UUID{e.divB, foreign, uuid.NewV7()} {
		for _, r := range paths(d.String()) {
			problemOf(t, do(h, r), http.StatusNotFound, httpx.CodeNotFound)
		}
	}
	for _, r := range paths("not-a-uuid") {
		problemOf(t, do(h, r), http.StatusBadRequest, httpx.CodeInvalidParameter)
	}
	for _, path := range []string{"/api/v1/me/notifications", "/api/v1/me/notifications/unread-count"} {
		problemOf(t, do(h, req(http.MethodGet, path, e.aCookie, "")), http.StatusBadRequest, httpx.CodeInvalidParameter)
	}
	problemOf(t, do(h, withIdemKey(req(http.MethodPost, "/api/v1/me/notifications/bulk", e.aCookie, `{"action":"read"}`))), http.StatusBadRequest, httpx.CodeInvalidParameter)

	f.exec(t, f.tenant, `UPDATE divisions SET deleted_at = now() WHERE id = $1`, e.divB)
	for _, r := range []*http.Request{
		req(http.MethodGet, "/api/v1/me/notifications?division_id="+e.divB.String(), e.mgrCookie, ""),
		req(http.MethodGet, "/api/v1/me/notifications/unread-count?division_id="+e.divB.String(), e.mgrCookie, ""),
		withIdemKey(req(http.MethodPost, "/api/v1/me/notifications/bulk?division_id="+e.divB.String(), e.mgrCookie, `{"action":"read"}`)),
	} {
		problemOf(t, do(h, r), http.StatusNotFound, httpx.CodeNotFound)
	}
}
