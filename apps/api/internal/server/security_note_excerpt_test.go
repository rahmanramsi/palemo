package server_test

import (
	"encoding/json/v2"
	"net/http"
	"strings"
	"testing"
	"unicode/utf8"
	"uuid"

	"github.com/palemo/palemo/api/internal/collab"
)

func noticeExcerpts(t *testing.T, h http.Handler, cookie string, division uuid.UUID) map[string]*string {
	t.Helper()
	w := do(h, req(http.MethodGet, inboxPath("/api/v1/me/notifications", division, ""), cookie, ""))
	mustStatus(t, w, http.StatusOK)
	var body struct {
		Items []struct {
			Latest struct {
				Kind string  `json:"kind"`
				Note *string `json:"note_excerpt"`
			} `json:"latest"`
		} `json:"items"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &body); err != nil {
		t.Fatal(err)
	}
	out := map[string]*string{}
	for _, i := range body.Items {
		out[i.Latest.Kind] = i.Latest.Note
	}
	return out
}

func wantExcerpt(t *testing.T, got map[string]*string, kind, want string) {
	t.Helper()
	v, ok := got[kind]
	switch {
	case !ok:
		t.Fatalf("no %s notification in %v", kind, got)
	case v == nil:
		t.Fatalf("%s has no excerpt, want %q", kind, want)
	case *v != want:
		t.Fatalf("%s excerpt = %q, want %q", kind, *v, want)
	}
}

func TestReviewNotificationsCarryTheNote(t *testing.T) {
	t.Parallel()
	for kind, decision := range map[string]string{"review_approved": "approve", "review_revision_requested": "request_revision", "review_rejected": "reject"} {
		t.Run(kind, func(t *testing.T) {
			t.Parallel()
			e := newUndoEnv(t, nil)
			e.f.exec(t, e.f.tenant, `UPDATE reviews SET submit_notes = E'## Siap\n- **cek** total' WHERE id = $1`, uuid.MustParse(e.review))
			wantExcerpt(t, noticeExcerpts(t, e.h, e.supCookie, e.div), "review_requested", "Siap cek total")
			e.decide(t, `{"decision":"`+decision+`","notes":"**Angka Mei** belum [cocok](https://x.test)"}`)
			wantExcerpt(t, noticeExcerpts(t, e.h, e.staffCookie, e.div), kind, "Angka Mei belum cocok")
			if n := e.f.countRows(t, e.f.tenant, `SELECT count(*) FROM audit_events WHERE coalesce(before::text, '') || coalesce(after::text, '') LIKE '%Angka Mei%'`); n != 0 {
				t.Errorf("the note was copied to %d audit events", n)
			}
			mustStatus(t, do(e.h, undoReq(e.review, e.supCookie)), http.StatusOK)
			for k, v := range noticeExcerpts(t, e.h, e.staffCookie, e.div) {
				if v != nil {
					t.Errorf("%s still shows %q after the decision was undone", k, *v)
				}
			}
		})
	}
}

func TestReviewNoteExcerptFollowsAccessAndState(t *testing.T) {
	t.Parallel()
	e := newUndoEnv(t, nil)
	e.decide(t, `{"decision":"request_revision","notes":"`+strings.Repeat("panjang ", 100)+`"}`)
	got := noticeExcerpts(t, e.h, e.staffCookie, e.div)["review_revision_requested"]
	if got == nil || utf8.RuneCountInString(*got) > collab.MaxNoteExcerpt || !strings.HasSuffix(*got, "…") {
		t.Fatalf("excerpt = %v, want a cut line", got)
	}

	deleteTaskOK(t, e.h, e.s.task, e.f.cookie)
	if left := noticeExcerpts(t, e.h, e.staffCookie, e.div); len(left) != 0 {
		t.Fatalf("notifications of a deleted task = %v", left)
	}
	mustStatus(t, do(e.h, restoreTaskReq(e.s.task, e.f.cookie)), http.StatusOK)
	if noticeExcerpts(t, e.h, e.staffCookie, e.div)["review_revision_requested"] == nil {
		t.Fatal("the note did not come back with the task")
	}

	divB := e.f.seedDivision(t, e.f.tenant, "B")
	e.f.addMember(t, e.f.tenant, divB, e.staff, "staff")
	e.f.exec(t, e.f.tenant, `DELETE FROM team_members WHERE user_id = $1`, e.staff)
	e.f.exec(t, e.f.tenant, `DELETE FROM task_assignees WHERE user_id = $1`, e.staff)
	e.f.exec(t, e.f.tenant, `UPDATE tasks SET assignee_id = NULL WHERE id = $1`, e.s.task)
	e.f.exec(t, e.f.tenant, `DELETE FROM division_members WHERE user_id = $1 AND division_id = $2`, e.staff, e.div)
	cookie := e.f.login(t, e.staff)
	mustStatus(t, do(e.h, req(http.MethodGet, inboxPath("/api/v1/me/notifications", e.div, ""), cookie, "")), http.StatusNotFound)
	if left := noticeExcerpts(t, e.h, cookie, divB); len(left) != 0 {
		t.Fatalf("another division shows %v", left)
	}
}

func TestSnoozedReviewNotificationCarriesTheNote(t *testing.T) {
	t.Parallel()
	e := newUndoEnv(t, nil)
	e.decide(t, `{"decision":"request_revision","notes":"_Cek_ lagi"}`)
	w := do(e.h, withIdemKey(req(http.MethodPut, snoozePath(e.s.task, e.div, "", ""), e.staffCookie, `{"preset":"one_week"}`)))
	mustStatus(t, w, http.StatusCreated)
	if !strings.Contains(w.Body.String(), `"note_excerpt":"Cek lagi"`) {
		t.Fatalf("snooze = %s", w.Body)
	}
}
