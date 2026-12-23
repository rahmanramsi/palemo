package server_test

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"slices"
	"sync"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/riverqueue/river"

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/collab"
	"github.com/palemo/palemo/v2/api/internal/platform/db"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/platform/jobs"
	"github.com/palemo/palemo/v2/api/internal/server"
)

type snoozeJSON struct {
	TaskID string `json:"task_id"`
	Task   struct {
		ID    string `json:"id"`
		Key   string `json:"key"`
		Title string `json:"title"`
	} `json:"task"`
	Until       time.Time `json:"until"`
	Reminder    bool      `json:"reminder"`
	UnreadCount int       `json:"unread_count"`
	TotalCount  int       `json:"total_count"`
	Latest      *struct {
		ID           string     `json:"id"`
		Kind         string     `json:"kind"`
		Read         bool       `json:"read"`
		SnoozedUntil *time.Time `json:"snoozed_until"`
	} `json:"latest"`
}

type snoozeResultJSON struct {
	Snooze        snoozeJSON `json:"snooze"`
	PreviousUntil *time.Time `json:"previous_until"`
}

type returnedGroupJSON struct {
	SubjectID            string     `json:"subject_id"`
	ReceivedAt           time.Time  `json:"received_at"`
	UnreadCount          int        `json:"unread_count"`
	TotalCount           int        `json:"total_count"`
	ReturnedFromSnoozeAt *time.Time `json:"returned_from_snooze_at"`
	SnoozedUpdates       *int       `json:"snoozed_updates"`
	Latest               struct {
		ID         string     `json:"id"`
		Kind       string     `json:"kind"`
		Read       bool       `json:"read"`
		ReturnedAt *time.Time `json:"returned_at"`
	} `json:"latest"`
}

func snoozePath(task, division uuid.UUID, suffix, query string) string {
	p := "/api/v1/me/snoozes/" + task.String() + suffix + "?division_id=" + division.String()
	if query != "" {
		p += "&" + query
	}
	return p
}

func putSnooze(h http.Handler, cookie string, division, task uuid.UUID, body string) *httptest.ResponseRecorder {
	return do(h, withIdemKey(req(http.MethodPut, snoozePath(task, division, "", ""), cookie, body)))
}

func untilBody(at time.Time) string { return `{"until":"` + at.UTC().Format(time.RFC3339) + `"}` }

func mustSnooze(t *testing.T, w *httptest.ResponseRecorder, want int) snoozeResultJSON {
	t.Helper()
	if w.Code != want {
		t.Fatalf("snooze = %d %s, want %d", w.Code, w.Body, want)
	}
	var out snoozeResultJSON
	if err := json.Unmarshal(w.Body.Bytes(), &out); err != nil {
		t.Fatal(err)
	}
	return out
}

func getSnooze(t *testing.T, h http.Handler, cookie string, division, task uuid.UUID) *snoozeJSON {
	t.Helper()
	w := do(h, req(http.MethodGet, snoozePath(task, division, "", ""), cookie, ""))
	if w.Code != http.StatusOK {
		t.Fatalf("get snooze = %d %s", w.Code, w.Body)
	}
	var out struct {
		Snooze *snoozeJSON `json:"snooze"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &out); err != nil {
		t.Fatal(err)
	}
	return out.Snooze
}

func andQuery(query string) string {
	if query == "" {
		return ""
	}
	return "&" + query
}

func listSnoozes(t *testing.T, h http.Handler, cookie string, division uuid.UUID, query string) ([]snoozeJSON, *string, *string) {
	t.Helper()
	query = andQuery(query)
	w := do(h, req(http.MethodGet, inboxPath("/api/v1/me/snoozes", division, query), cookie, ""))
	if w.Code != http.StatusOK {
		t.Fatalf("list snoozes = %d %s", w.Code, w.Body)
	}
	var out struct {
		Items []snoozeJSON `json:"items"`
		Next  *string      `json:"next_cursor"`
		Prev  *string      `json:"prev_cursor"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &out); err != nil {
		t.Fatal(err)
	}
	return out.Items, out.Next, out.Prev
}

func returnedGroups(t *testing.T, h http.Handler, cookie string, division uuid.UUID, query string) []returnedGroupJSON {
	t.Helper()
	query = andQuery(query)
	w := do(h, req(http.MethodGet, inboxPath("/api/v1/me/notifications", division, query), cookie, ""))
	if w.Code != http.StatusOK {
		t.Fatalf("inbox = %d %s", w.Code, w.Body)
	}
	var out struct {
		Items []returnedGroupJSON `json:"items"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &out); err != nil {
		t.Fatal(err)
	}
	return out.Items
}

func groupOf(t *testing.T, gs []returnedGroupJSON, subject uuid.UUID) returnedGroupJSON {
	t.Helper()
	for _, g := range gs {
		if g.SubjectID == subject.String() {
			return g
		}
	}
	t.Fatalf("subject %s not in inbox (%d rows)", subject, len(gs))
	return returnedGroupJSON{}
}

func hasGroup(gs []returnedGroupJSON, subject uuid.UUID) bool {
	return slices.ContainsFunc(gs, func(g returnedGroupJSON) bool { return g.SubjectID == subject.String() })
}

func (e *collabEnv) fanOut(t *testing.T, ev collab.Event) {
	t.Helper()
	ev.TenantID = e.f.tenant
	if ev.SourceID == uuid.Nil() {
		ev.SourceID = uuid.NewV7()
	}
	if err := db.InTenantTx(context.Background(), e.f.db.App, e.f.tenant, func(tx pgx.Tx) error { return collab.FanOut(context.Background(), tx, ev) }); err != nil {
		t.Fatal(err)
	}
}

func (e *collabEnv) follow(t *testing.T, user, task uuid.UUID) {
	t.Helper()
	e.f.exec(t, e.f.tenant, `INSERT INTO task_followers (tenant_id, task_id, user_id, reason) VALUES ($1, $2, $3, 'manual')
		ON CONFLICT (tenant_id, task_id, user_id) DO UPDATE SET muted_at = NULL`, e.f.tenant, task, user)
}

func wake(t *testing.T, e *collabEnv, at time.Time) int {
	t.Helper()
	n, err := collab.WakeDueSnoozes(context.Background(), e.f.db.App, e.f.tenant, at)
	if err != nil {
		t.Fatal(err)
	}
	return n
}

func snoozedRows(t *testing.T, e *collabEnv, user, task uuid.UUID) int {
	t.Helper()
	return e.f.countRows(t, e.f.tenant, `SELECT count(*) FROM notifications WHERE recipient_id = $1 AND subject_id = $2 AND snoozed_until IS NOT NULL`, user, task)
}

func TestSnoozeStandaloneReminderLifecycle(t *testing.T) {
	t.Parallel()
	e := newCollabEnv(t)
	f, h := e.f, e.h
	f.exec(t, f.tenant, `DELETE FROM notifications`)
	until := time.Now().Add(time.Hour).UTC().Truncate(time.Minute)

	res := mustSnooze(t, putSnooze(h, e.cCookie, e.divA, e.task, untilBody(until)), http.StatusCreated)
	if !res.Snooze.Reminder || res.Snooze.TotalCount != 0 || res.Snooze.Latest != nil || res.PreviousUntil != nil ||
		!res.Snooze.Until.Equal(until) || res.Snooze.TaskID != e.task.String() || res.Snooze.Task.Key == "" {
		t.Fatalf("new reminder = %+v", res)
	}
	items, _, _ := listSnoozes(t, h, e.cCookie, e.divA, "")
	if len(items) != 1 || items[0].TaskID != e.task.String() || !items[0].Reminder {
		t.Fatalf("snoozed tab = %+v", items)
	}
	if gs := returnedGroups(t, h, e.cCookie, e.divA, ""); hasGroup(gs, e.task) {
		t.Fatal("standalone reminder in the inbox before it returns")
	}
	if gs := returnedGroups(t, h, e.cCookie, e.divA, "state=archived"); hasGroup(gs, e.task) {
		t.Fatal("standalone reminder in the archived tab")
	}
	if s := getSnooze(t, h, e.aCookie, e.divA, e.task); s != nil {
		t.Fatalf("another user sees the snooze: %+v", s)
	}

	if n := wake(t, e, until.Add(-time.Second)); n != 0 {
		t.Fatalf("woke %d before until", n)
	}
	if n := wake(t, e, until.Add(time.Second)); n != 1 {
		t.Fatalf("woke %d at until", n)
	}
	gs := returnedGroups(t, h, e.cCookie, e.divA, "")
	g := groupOf(t, gs, e.task)
	if gs[0].SubjectID != e.task.String() || g.Latest.Kind != collab.KindSnoozeRemind || g.Latest.Read || g.UnreadCount != 1 ||
		g.ReturnedFromSnoozeAt == nil || !g.ReturnedFromSnoozeAt.Equal(until) || g.SnoozedUpdates == nil || *g.SnoozedUpdates != 0 {
		t.Fatalf("returned reminder = %+v", g)
	}
	if n, _ := unreadCount(t, h, e.cCookie, e.divA); n != 1 {
		t.Fatalf("unread after return = %d", n)
	}
	if s := getSnooze(t, h, e.cCookie, e.divA, e.task); s != nil {
		t.Fatalf("snooze still active after wake: %+v", s)
	}
	if items, _, _ := listSnoozes(t, h, e.cCookie, e.divA, ""); len(items) != 0 {
		t.Fatalf("snoozed tab after wake = %+v", items)
	}
	if n := wake(t, e, until.Add(time.Hour)); n != 0 {
		t.Fatalf("second wake = %d", n)
	}
	if c := inboxAction(h, e.cCookie, "read", e.divA, e.task); c != http.StatusNoContent {
		t.Fatalf("read = %d", c)
	}
	g = groupOf(t, returnedGroups(t, h, e.cCookie, e.divA, ""), e.task)
	if g.ReturnedFromSnoozeAt != nil || g.SnoozedUpdates != nil || g.UnreadCount != 0 {
		t.Fatalf("read kept the returned marker: %+v", g)
	}

	other := e.standaloneTask(t, e.divA, &e.staffA)
	mustSnooze(t, putSnooze(h, e.cCookie, e.divA, other, untilBody(until)), http.StatusCreated)
	if w := do(h, req(http.MethodDelete, snoozePath(other, e.divA, "", ""), e.cCookie, "")); w.Code != http.StatusNoContent {
		t.Fatalf("cancel reminder = %d %s", w.Code, w.Body)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM notifications WHERE recipient_id = $1 AND subject_id = $2`, e.staffC, other); n != 0 {
		t.Fatalf("cancelled reminder entered the inbox: %d", n)
	}
	if w := do(h, req(http.MethodDelete, snoozePath(other, e.divA, "", ""), e.cCookie, "")); w.Code != http.StatusNotFound {
		t.Fatalf("cancel again = %d", w.Code)
	}

	third := e.standaloneTask(t, e.divA, &e.staffA)
	mustSnooze(t, putSnooze(h, e.cCookie, e.divA, third, untilBody(until.Add(2*time.Hour))), http.StatusCreated)
	if w := do(h, withIdemKey(req(http.MethodPost, snoozePath(third, e.divA, "/return", ""), e.cCookie, ""))); w.Code != http.StatusNoContent {
		t.Fatalf("return now = %d %s", w.Code, w.Body)
	}
	gs = returnedGroups(t, h, e.cCookie, e.divA, "")
	if g := groupOf(t, gs, third); gs[0].SubjectID != third.String() || g.Latest.Kind != collab.KindSnoozeRemind || g.Latest.Read ||
		g.ReturnedFromSnoozeAt == nil || time.Since(*g.ReturnedFromSnoozeAt) > time.Minute {
		t.Fatalf("returned now = %+v", g)
	}
	if w := do(h, withIdemKey(req(http.MethodPost, snoozePath(third, e.divA, "/return", ""), e.cCookie, ""))); w.Code != http.StatusNotFound {
		t.Fatalf("return without a snooze = %d", w.Code)
	}
}

func TestSnoozeNotificationsArrivalsAndReturn(t *testing.T) {
	t.Parallel()
	e := newCollabEnv(t)
	f, h := e.f, e.h
	f.exec(t, f.tenant, `DELETE FROM notifications`)
	e.follow(t, e.staffC, e.task)
	old := e.notify(t, e.staffC, e.task, "3 hours", true)
	newest := e.notify(t, e.staffC, e.task, "2 hours", false)
	keep := e.standaloneTask(t, e.divA, &e.staffA)
	e.notify(t, e.staffC, keep, "1 hour", false)
	if n, _ := unreadCount(t, h, e.cCookie, e.divA); n != 2 {
		t.Fatalf("unread before = %d", n)
	}
	until := time.Now().Add(3 * time.Hour).UTC().Truncate(time.Minute)
	res := mustSnooze(t, putSnooze(h, e.cCookie, e.divA, e.task, untilBody(until)), http.StatusCreated)
	if res.Snooze.Reminder || res.Snooze.TotalCount != 2 || res.Snooze.UnreadCount != 1 || res.Snooze.Latest == nil ||
		res.Snooze.Latest.ID != newest.String() || res.Snooze.Latest.SnoozedUntil == nil || !res.Snooze.Latest.SnoozedUntil.Equal(until) {
		t.Fatalf("snoozed notifications = %+v", res.Snooze)
	}
	if gs := returnedGroups(t, h, e.cCookie, e.divA, ""); hasGroup(gs, e.task) || !hasGroup(gs, keep) {
		t.Fatalf("inbox while snoozed has the task or lost another row (%d rows)", len(gs))
	}
	if n, _ := unreadCount(t, h, e.cCookie, e.divA); n != 1 {
		t.Fatalf("unread while snoozed = %d", n)
	}

	e.fanOut(t, collab.Event{Kind: collab.EventStatusChanged, TaskID: e.task, ActorID: &e.staffA, Status: "in_progress"})
	e.fanOut(t, collab.Event{Kind: collab.EventReviewersAdded, TaskID: e.task, ActorID: &e.staffA, UserIDs: []uuid.UUID{e.staffC}})
	e.fanOut(t, collab.Event{Kind: collab.EventReviewRequested, TaskID: e.task, ActorID: &e.staffA, UserIDs: []uuid.UUID{e.staffC}})
	if n := snoozedRows(t, e, e.staffC, e.task); n != 5 {
		t.Fatalf("arrivals not snoozed: %d snoozed", n)
	}
	if s := getSnooze(t, h, e.cCookie, e.divA, e.task); s == nil || s.TotalCount != 5 || s.UnreadCount != 4 || s.Latest.Kind != collab.KindReviewRequested {
		t.Fatalf("snooze after arrivals = %+v (review notifications must not wake)", s)
	}
	if n, _ := unreadCount(t, h, e.cCookie, e.divA); n != 1 {
		t.Fatalf("arrivals while snoozed counted: %d", n)
	}

	if n := wake(t, e, until); n != 1 {
		t.Fatalf("wake = %d", n)
	}
	gs := returnedGroups(t, h, e.cCookie, e.divA, "")
	g := groupOf(t, gs, e.task)
	if gs[0].SubjectID != e.task.String() || g.TotalCount != 5 || g.Latest.Read || g.ReturnedFromSnoozeAt == nil ||
		g.SnoozedUpdates == nil || *g.SnoozedUpdates != 3 || g.Latest.ReturnedAt == nil || !g.Latest.ReturnedAt.Equal(until) {
		t.Fatalf("returned row = %+v", g)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM notifications WHERE id = $1 AND read_at IS NOT NULL`, old); n != 1 {
		t.Fatal("return changed the read state of an older notification")
	}
	if n, _ := unreadCount(t, h, e.cCookie, e.divA); n != 2 {
		t.Fatalf("unread after return = %d", n)
	}
	if snoozedRows(t, e, e.staffC, e.task) != 0 {
		t.Fatal("notifications still snoozed after return")
	}
}

func TestSnoozeWakesOnDirectMentionAndAssignment(t *testing.T) {
	t.Parallel()
	e := newCollabEnv(t)
	f, h := e.f, e.h
	f.exec(t, f.tenant, `DELETE FROM notifications`)
	e.notify(t, e.staffC, e.task, "2 hours", true)
	until := time.Now().Add(24 * time.Hour).UTC().Truncate(time.Minute)
	mustSnooze(t, putSnooze(h, e.cCookie, e.divA, e.task, untilBody(until)), http.StatusCreated)

	mustComment(t, postComment(h, e.task, e.aCookie, "ping "+mention(e.staffC)))
	if s := getSnooze(t, h, e.cCookie, e.divA, e.task); s != nil {
		t.Fatalf("direct mention did not end the snooze: %+v", s)
	}
	g := groupOf(t, returnedGroups(t, h, e.cCookie, e.divA, ""), e.task)
	if g.Latest.Kind != collab.KindMentioned || g.Latest.Read || g.TotalCount != 2 || g.ReturnedFromSnoozeAt != nil || g.SnoozedUpdates != nil {
		t.Fatalf("after mention = %+v", g)
	}
	if snoozedRows(t, e, e.staffC, e.task) != 0 {
		t.Fatal("notifications stayed snoozed after a mention")
	}

	mustSnooze(t, putSnooze(h, e.cCookie, e.divA, e.task, untilBody(until)), http.StatusCreated)
	e.fanOut(t, collab.Event{Kind: collab.EventPICsAdded, TaskID: e.task, ActorID: &e.staffA, UserIDs: []uuid.UUID{e.staffC}})
	if s := getSnooze(t, h, e.cCookie, e.divA, e.task); s != nil {
		t.Fatalf("assignment did not end the snooze: %+v", s)
	}
	if g := groupOf(t, returnedGroups(t, h, e.cCookie, e.divA, ""), e.task); g.Latest.Kind != collab.KindTaskAssigned || g.Latest.Read {
		t.Fatalf("after assignment = %+v", g)
	}

	mustSnooze(t, putSnooze(h, e.aCookie, e.divA, e.task, untilBody(until)), http.StatusCreated)
	mustComment(t, postComment(h, e.task, e.cCookie, "note for "+mention(e.mgr)))
	if s := getSnooze(t, h, e.aCookie, e.divA, e.task); s == nil {
		t.Fatal("a mention of someone else woke the snooze")
	}
}

func TestSnoozeChangeCancelAndUndo(t *testing.T) {
	t.Parallel()
	e := newCollabEnv(t)
	f, h := e.f, e.h
	f.exec(t, f.tenant, `DELETE FROM notifications`)
	e.follow(t, e.staffC, e.task)
	read := e.notify(t, e.staffC, e.task, "3 hours", true)
	unread := e.notify(t, e.staffC, e.task, "2 hours", false)
	first := time.Now().Add(2 * time.Hour).UTC().Truncate(time.Minute)
	second := first.Add(48 * time.Hour)

	mustSnooze(t, putSnooze(h, e.cCookie, e.divA, e.task, untilBody(first)), http.StatusCreated)
	changed := mustSnooze(t, putSnooze(h, e.cCookie, e.divA, e.task, untilBody(second)), http.StatusOK)
	if changed.PreviousUntil == nil || !changed.PreviousUntil.Equal(first) || !changed.Snooze.Until.Equal(second) ||
		changed.Snooze.Latest == nil || !changed.Snooze.Latest.SnoozedUntil.Equal(second) {
		t.Fatalf("change time = %+v", changed)
	}
	back := mustSnooze(t, putSnooze(h, e.cCookie, e.divA, e.task, untilBody(*changed.PreviousUntil)), http.StatusOK)
	if !back.Snooze.Until.Equal(first) || !back.PreviousUntil.Equal(second) {
		t.Fatalf("undo change = %+v", back)
	}

	if c := inboxAction(h, e.cCookie, "read", e.divA, e.task); c != http.StatusNoContent {
		t.Fatalf("read snoozed = %d", c)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM notifications WHERE recipient_id = $1 AND subject_id = $2 AND read_at IS NULL`, e.staffC, e.task); n != 0 {
		t.Fatal("mark read skipped snoozed notifications")
	}
	e.fanOut(t, collab.Event{Kind: collab.EventStatusChanged, TaskID: e.task, ActorID: &e.staffA, Status: "in_progress"})
	if w := do(h, req(http.MethodDelete, snoozePath(e.task, e.divA, "", "undo=true"), e.cCookie, "")); w.Code != http.StatusNoContent {
		t.Fatalf("undo = %d %s", w.Code, w.Body)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM notifications WHERE id = $1 AND read_at IS NOT NULL AND returned_at IS NULL`, read); n != 1 {
		t.Fatal("undo changed the earlier read notification")
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM notifications WHERE id = $1 AND read_at IS NULL AND returned_at IS NULL`, unread); n != 1 {
		t.Fatal("undo did not restore the earlier unread state")
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM notifications WHERE recipient_id = $1 AND subject_id = $2 AND kind = 'task_status_changed'
		AND read_at IS NULL AND returned_at IS NULL AND snoozed_until IS NULL`, e.staffC, e.task); n != 1 {
		t.Fatal("undo changed a notification that arrived during the snooze")
	}
	g := groupOf(t, returnedGroups(t, h, e.cCookie, e.divA, ""), e.task)
	if g.TotalCount != 3 || g.UnreadCount != 2 || g.ReturnedFromSnoozeAt != nil {
		t.Fatalf("after undo = %+v", g)
	}

	mustSnooze(t, putSnooze(h, e.cCookie, e.divA, e.task, untilBody(first)), http.StatusCreated)
	if w := do(h, req(http.MethodDelete, snoozePath(e.task, e.divA, "", ""), e.cCookie, "")); w.Code != http.StatusNoContent {
		t.Fatalf("cancel = %d", w.Code)
	}
	g = groupOf(t, returnedGroups(t, h, e.cCookie, e.divA, ""), e.task)
	if g.TotalCount != 3 || g.UnreadCount != 2 || g.ReturnedFromSnoozeAt != nil || g.Latest.ReturnedAt == nil {
		t.Fatalf("after cancel = %+v", g)
	}
	if w := do(h, req(http.MethodDelete, snoozePath(e.task, e.divA, "", "undo=true"), e.cCookie, "")); w.Code != http.StatusNotFound {
		t.Fatalf("undo without a snooze = %d", w.Code)
	}
}

func TestSnoozeArchiveDeleteBulkAndPrune(t *testing.T) {
	t.Parallel()
	e := newCollabEnv(t)
	f, h := e.f, e.h
	f.exec(t, f.tenant, `DELETE FROM notifications`)
	until := time.Now().Add(5 * time.Hour).UTC().Truncate(time.Minute)

	e.notify(t, e.staffC, e.task, "1 hour", false)
	mustSnooze(t, putSnooze(h, e.cCookie, e.divA, e.task, untilBody(until)), http.StatusCreated)
	if c := inboxAction(h, e.cCookie, "archive", e.divA, e.task); c != http.StatusNoContent {
		t.Fatalf("archive = %d", c)
	}
	if s := getSnooze(t, h, e.cCookie, e.divA, e.task); s != nil {
		t.Fatal("archive did not end the snooze")
	}
	if a, ar := activeArchived(t, e, e.staffC, e.task); a != 0 || ar != 1 || snoozedRows(t, e, e.staffC, e.task) != 0 {
		t.Fatalf("archive of snoozed: active %d archived %d", a, ar)
	}
	if gs := returnedGroups(t, h, e.cCookie, e.divA, "state=archived"); !hasGroup(gs, e.task) {
		t.Fatal("archived snoozed subject missing from the archived tab")
	}

	re := mustSnooze(t, putSnooze(h, e.cCookie, e.divA, e.task, untilBody(until)), http.StatusCreated)
	if !re.Snooze.Reminder {
		t.Fatalf("snoozing an archived-only subject = %+v, want a standalone reminder", re.Snooze)
	}
	if gs := returnedGroups(t, h, e.cCookie, e.divA, "state=archived"); hasGroup(gs, e.task) {
		t.Fatal("snoozed subject still in the archived tab")
	}
	if c := inboxAction(h, e.cCookie, "unarchive", e.divA, e.task); c != http.StatusNoContent {
		t.Fatalf("unarchive = %d", c)
	}
	if snoozedRows(t, e, e.staffC, e.task) != 1 || hasGroup(returnedGroups(t, h, e.cCookie, e.divA, ""), e.task) {
		t.Fatal("unarchive of a snoozed subject made it active")
	}
	if n, _ := unreadCount(t, h, e.cCookie, e.divA); n != 0 {
		t.Fatalf("unread after unarchiving a snoozed subject = %d", n)
	}

	open, done := e.standaloneTask(t, e.divA, &e.staffA), e.standaloneTask(t, e.divA, &e.staffA)
	plain := e.standaloneTask(t, e.divA, &e.staffA)
	f.exec(t, f.tenant, `UPDATE tasks SET status = 'done', completed_at = now() WHERE id = $1`, done)
	e.notify(t, e.staffC, open, "2 hours", false)
	e.notify(t, e.staffC, done, "2 hours", false)
	e.notify(t, e.staffC, plain, "1 hour", false)
	for _, task := range []uuid.UUID{open, done} {
		mustSnooze(t, putSnooze(h, e.cCookie, e.divA, task, untilBody(until)), http.StatusCreated)
	}
	if c, _, _ := bulk(t, h, e.cCookie, e.divA, "read", "k-sr-"+uuid.NewV7().String()); c != http.StatusOK {
		t.Fatalf("bulk read = %d", c)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM notifications WHERE recipient_id = $1 AND subject_id = ANY($2) AND snoozed_until IS NOT NULL
		AND read_at IS NULL`, e.staffC, []uuid.UUID{open, done}); n != 2 {
		t.Fatalf("bulk read touched snoozed notifications: %d unread snoozed", n)
	}
	if c, _, _ := bulk(t, h, e.cCookie, e.divA, "archive_all", "k-sa-"+uuid.NewV7().String()); c != http.StatusOK {
		t.Fatalf("archive_all = %d", c)
	}
	if a, _ := activeArchived(t, e, e.staffC, open); a != 1 || snoozedRows(t, e, e.staffC, open) != 1 || getSnooze(t, h, e.cCookie, e.divA, open) == nil {
		t.Fatal("archive_all touched a snoozed subject")
	}
	if a, _ := activeArchived(t, e, e.staffC, plain); a != 0 {
		t.Fatal("archive_all skipped an active subject")
	}

	busy := e.standaloneTask(t, e.divA, &e.staffA)
	f.exec(t, f.tenant, `INSERT INTO notifications (tenant_id, recipient_id, kind, task_id, division_id, source_id, created_at)
		SELECT t.tenant_id, $2, 'comment_added', t.id, t.division_id, gen_random_uuid(), now() - (g || ' seconds')::interval
		FROM tasks t CROSS JOIN generate_series(1, $3::int) g WHERE t.id = $1`, busy, e.staffC, collab.MaxActivePerInbox+5)
	mustSnooze(t, putSnooze(h, e.cCookie, e.divA, busy, untilBody(until)), http.StatusCreated)
	if n, err := collab.PruneInboxes(context.Background(), f.db.App); err != nil || n != 0 {
		t.Fatalf("prune counted snoozed notifications: %d (%v)", n, err)
	}
}

func TestSnoozeScopeValidationAndIdempotency(t *testing.T) {
	t.Parallel()
	e := newCollabEnv(t)
	f, h := e.f, e.h
	until := time.Now().Add(2 * time.Hour).UTC().Truncate(time.Minute)
	mustSnooze(t, putSnooze(h, e.cCookie, e.divA, e.task, untilBody(until)), http.StatusCreated)

	for name, w := range map[string]*httptest.ResponseRecorder{
		"other user delete": do(h, req(http.MethodDelete, snoozePath(e.task, e.divA, "", ""), e.aCookie, "")),
		"other user return": do(h, withIdemKey(req(http.MethodPost, snoozePath(e.task, e.divA, "/return", ""), e.aCookie, ""))),
		"outsider get":      do(h, req(http.MethodGet, snoozePath(e.task, e.divA, "", ""), e.bCookie, "")),
		"outsider put":      putSnooze(h, e.bCookie, e.divA, e.task, untilBody(until)),
		"outsider own div":  putSnooze(h, e.bCookie, e.divB, e.task, untilBody(until)),
	} {
		if w.Code != http.StatusNotFound {
			t.Errorf("%s = %d, want 404", name, w.Code)
		}
	}
	if items, _, _ := listSnoozes(t, h, e.aCookie, e.divA, ""); len(items) != 0 {
		t.Fatalf("another user's snoozed tab = %+v", items)
	}
	f.addMember(t, f.tenant, e.divB, e.staffC, "staff")
	if w := putSnooze(h, e.cCookie, e.divB, e.task, untilBody(until)); w.Code != http.StatusNotFound {
		t.Fatalf("task of division A in division B scope = %d", w.Code)
	}
	if items, _, _ := listSnoozes(t, h, e.cCookie, e.divB, ""); len(items) != 0 {
		t.Fatalf("division B snoozed tab lists division A: %+v", items)
	}
	if w := do(h, req(http.MethodDelete, snoozePath(e.task, e.divB, "", ""), e.cCookie, "")); w.Code != http.StatusNotFound {
		t.Fatalf("cross-division cancel = %d", w.Code)
	}

	other := f.db.SeedTenant(t, "Other")
	stranger := f.addUser(t, other, "s@other.test", "admin")
	sc := f.loginIn(t, other, stranger)
	otherDiv := f.seedDivision(t, other, "X")
	for name, w := range map[string]*httptest.ResponseRecorder{
		"cross-tenant get": do(h, req(http.MethodGet, snoozePath(e.task, otherDiv, "", ""), sc, "")),
		"cross-tenant put": putSnooze(h, sc, otherDiv, e.task, untilBody(until)),
		"cross-tenant div": do(h, req(http.MethodGet, inboxPath("/api/v1/me/snoozes", e.divA, ""), sc, "")),
	} {
		if w.Code != http.StatusNotFound {
			t.Errorf("%s = %d, want 404", name, w.Code)
		}
	}

	task := e.standaloneTask(t, e.divA, &e.staffA)
	for name, c := range map[string]struct{ body, field, code string }{
		"neither":   {`{}`, "preset", "required"},
		"nulls":     {`{"preset":null,"until":null}`, "preset", "required"},
		"both":      {`{"preset":"one_day","until":"` + until.Format(time.RFC3339) + `"}`, "until", "not_allowed"},
		"past":      {untilBody(time.Now().Add(-time.Hour)), "until", "out_of_range"},
		"too far":   {untilBody(time.Now().AddDate(0, 0, 367)), "until", "out_of_range"},
		"bad value": {`{"preset":"forever"}`, "preset", "not_allowed"},
	} {
		w := putSnooze(h, e.cCookie, e.divA, task, c.body)
		if w.Code != http.StatusUnprocessableEntity {
			t.Errorf("%s = %d %s", name, w.Code, w.Body)
			continue
		}
		var p struct {
			Errors []struct {
				Field string `json:"field"`
				Code  string `json:"code"`
			} `json:"errors"`
		}
		if err := json.Unmarshal(w.Body.Bytes(), &p); err != nil || len(p.Errors) != 1 || p.Errors[0].Field != c.field || p.Errors[0].Code != c.code {
			t.Errorf("%s problem = %s", name, w.Body)
		}
	}
	if w := do(h, req(http.MethodPut, snoozePath(task, e.divA, "", ""), e.cCookie, `{"preset":"one_day"}`)); w.Code != http.StatusBadRequest {
		t.Fatalf("missing Idempotency-Key = %d", w.Code)
	}
	if getSnooze(t, h, e.cCookie, e.divA, task) != nil {
		t.Fatal("rejected input created a snooze")
	}

	key := "snooze-" + uuid.NewV7().String()
	put := func(body string) *httptest.ResponseRecorder {
		r := req(http.MethodPut, snoozePath(task, e.divA, "", ""), e.cCookie, body)
		r.Header.Set("Idempotency-Key", key)
		return do(h, r)
	}
	first := mustSnooze(t, put(`{"preset":"one_day"}`), http.StatusCreated)
	replay := mustSnooze(t, put(`{"preset":"one_day"}`), http.StatusCreated)
	if !replay.Snooze.Until.Equal(first.Snooze.Until) || replay.PreviousUntil != nil {
		t.Fatalf("replay = %+v", replay)
	}
	if w := put(`{"preset":"one_week"}`); w.Code != http.StatusUnprocessableEntity {
		t.Fatalf("same key with another body = %d", w.Code)
	}
	if s := getSnooze(t, h, e.cCookie, e.divA, task); s == nil || !s.Until.Equal(first.Snooze.Until) {
		t.Fatalf("replay changed the snooze: %+v", s)
	}
}

func TestSnoozeListOrderAndPaging(t *testing.T) {
	t.Parallel()
	e := newCollabEnv(t)
	f, h := e.f, e.h
	base := time.Now().Add(time.Hour).UTC().Truncate(time.Minute)
	tasks := []uuid.UUID{}
	for i := range 5 {
		task := e.standaloneTask(t, e.divA, &e.staffA)
		tasks = append(tasks, task)
		mustSnooze(t, putSnooze(h, e.cCookie, e.divA, task, untilBody(base.Add(time.Duration(5-i)*time.Hour))), http.StatusCreated)
	}
	hidden := e.standaloneTask(t, e.divA, &e.staffA)
	mustSnooze(t, putSnooze(h, e.cCookie, e.divA, hidden, untilBody(base)), http.StatusCreated)
	f.exec(t, f.tenant, `UPDATE tasks SET deleted_at = now() WHERE id = $1`, hidden)

	var got []string
	items, next, _ := listSnoozes(t, h, e.cCookie, e.divA, "limit=2")
	for _, it := range items {
		got = append(got, it.TaskID)
	}
	for next != nil {
		var prev *string
		items, next, prev = listSnoozes(t, h, e.cCookie, e.divA, "limit=2&cursor="+*next)
		if prev == nil {
			t.Fatal("later page without prev_cursor")
		}
		for _, it := range items {
			got = append(got, it.TaskID)
		}
	}
	want := []string{tasks[4].String(), tasks[3].String(), tasks[2].String(), tasks[1].String(), tasks[0].String()}
	if !slices.Equal(got, want) {
		t.Fatalf("snoozed order = %v, want soonest first %v", got, want)
	}
	if w := do(h, req(http.MethodGet, inboxPath("/api/v1/me/snoozes", e.divA, "&cursor=bogus"), e.cCookie, "")); w.Code != http.StatusBadRequest {
		t.Fatalf("bad cursor = %d", w.Code)
	}
}

func TestSnoozeConcurrentWithIncomingNotification(t *testing.T) {
	t.Parallel()
	e := newCollabEnv(t)
	f, h := e.f, e.h
	f.exec(t, f.tenant, `DELETE FROM notifications`)
	until := time.Now().Add(time.Hour).UTC().Truncate(time.Minute)
	const rounds = 12
	tasks := make([]uuid.UUID, rounds)
	for i := range tasks {
		tasks[i] = e.standaloneTask(t, e.divA, &e.staffA)
		e.follow(t, e.staffC, tasks[i])
		e.notify(t, e.staffC, tasks[i], "1 hour", false)
	}
	var wg sync.WaitGroup
	errs := make(chan string, 2*rounds)
	for _, task := range tasks {
		wg.Add(2)
		go func() {
			defer wg.Done()
			if w := putSnooze(h, e.cCookie, e.divA, task, untilBody(until)); w.Code != http.StatusCreated {
				errs <- w.Body.String()
			}
		}()
		go func() {
			defer wg.Done()
			ev := collab.Event{TenantID: f.tenant, Kind: collab.EventStatusChanged, TaskID: task, ActorID: &e.staffA, Status: "in_progress",
				SourceID: uuid.NewV7()}
			if err := db.InTenantTx(context.Background(), f.db.App, f.tenant, func(tx pgx.Tx) error { return collab.FanOut(context.Background(), tx, ev) }); err != nil {
				errs <- err.Error()
			}
		}()
	}
	wg.Wait()
	close(errs)
	for err := range errs {
		t.Fatal(err)
	}
	for _, task := range tasks {
		if a := f.countRows(t, f.tenant, `SELECT count(*) FROM notifications WHERE recipient_id = $1 AND subject_id = $2
			AND archived_at IS NULL AND snoozed_until IS NULL`, e.staffC, task); a != 0 {
			t.Fatalf("task %s has %d active notifications while snoozed", task, a)
		}
		if n := snoozedRows(t, e, e.staffC, task); n != 2 {
			t.Fatalf("task %s snoozed %d, want 2", task, n)
		}
	}
	if n, _ := unreadCount(t, h, e.cCookie, e.divA); n != 0 {
		t.Fatalf("unread with every task snoozed = %d", n)
	}
}

func TestSnoozeWakeJobFromTickAndOrphans(t *testing.T) {
	t.Parallel()
	e := newCollabEnv(t)
	f, h := e.f, e.h
	f.exec(t, f.tenant, `DELETE FROM notifications`)
	ctx := context.Background()
	jobsFor := func() []river.JobArgs {
		var out []river.JobArgs
		if err := db.InTenantTx(ctx, f.db.App, f.tenant, func(tx pgx.Tx) error {
			var err error
			out, err = collab.DailyJobs(ctx, q.New(tx), f.tenant, time.Now(), false, false)
			return err
		}); err != nil {
			t.Fatal(err)
		}
		return out
	}
	if got := jobsFor(); len(got) != 0 {
		t.Fatalf("tick without due snoozes = %v", got)
	}
	e.notify(t, e.staffC, e.task, "1 hour", false)
	mustSnooze(t, putSnooze(h, e.cCookie, e.divA, e.task, untilBody(time.Now().Add(time.Hour))), http.StatusCreated)
	f.exec(t, f.tenant, `UPDATE task_snoozes SET until = now() - interval '1 minute'`)
	got := jobsFor()
	if len(got) != 1 {
		t.Fatalf("tick with a due snooze = %v", got)
	}
	if a, ok := got[0].(collab.SnoozeWakeArgs); !ok || a.Kind() != "collab_snooze_wake" || a.TenantID != f.tenant {
		t.Fatalf("tick with a due snooze = %v", got)
	}
	if n := wake(t, e, time.Now()); n != 1 {
		t.Fatalf("wake = %d", n)
	}

	f.exec(t, f.tenant, `UPDATE notifications SET snoozed_until = now() - interval '1 minute' WHERE recipient_id = $1`, e.staffC)
	wake(t, e, time.Now())
	if snoozedRows(t, e, e.staffC, e.task) != 0 {
		t.Fatal("orphan snoozed notification not released")
	}
}

func TestSnoozeSchedulesWakeJobAtUntil(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	ctx := context.Background()
	reg := jobs.NewRegistry()
	collab.Register(reg, collab.WorkerDeps{Pool: f.db.App})
	client, err := jobs.Start(ctx, f.db.App, reg, jobs.Options{})
	if err != nil {
		t.Fatal(err)
	}
	d := f.deps()
	d.Events = collab.River{Client: client}
	h := f.handler(t, handlers.New(d), server.Options{})
	div := f.seedDivision(t, f.tenant, "A")
	user := f.addUser(t, f.tenant, "snz@example.test", "staff")
	f.addMember(t, f.tenant, div, user, "staff")
	task := uuid.NewV7()
	f.exec(t, f.tenant, `INSERT INTO tasks (id, tenant_id, division_id, title, assignee_id, created_by, number) VALUES ($1, $2, $3, 'T', $4, $4, 1)`,
		task, f.tenant, div, user)
	until := time.Now().Add(90 * time.Minute).UTC().Truncate(time.Minute)
	mustSnooze(t, putSnooze(h, f.login(t, user), div, task, untilBody(until)), http.StatusCreated)
	var raw []byte
	var at time.Time
	if err := f.db.Owner.QueryRow(ctx, `SELECT args, scheduled_at FROM river_job WHERE kind = 'collab_snooze_wake'`).Scan(&raw, &at); err != nil {
		t.Fatal(err)
	}
	var args collab.SnoozeWakeArgs
	if err := json.Unmarshal(raw, &args); err != nil || args.TenantID != f.tenant || !at.Equal(until) {
		t.Fatalf("wake job = %s at %v (%v)", raw, at, err)
	}
}
