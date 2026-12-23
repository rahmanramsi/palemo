package server_test

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"slices"
	"strconv"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/collab"
	"github.com/palemo/palemo/v2/api/internal/platform/jobs"
	"github.com/palemo/palemo/v2/api/internal/server"
)

type unfollowResultJSON struct {
	ArchivedSubjectIDs []string `json:"archived_subject_ids"`
	UndoToken          *string  `json:"undo_token"`
}

func unfollowArchiveReq(cookie string, division, subject uuid.UUID, subtasks bool, key string) *http.Request {
	b, _ := json.Marshal(map[string]any{"subject_id": subject, "include_subtasks": subtasks})
	r := req(http.MethodPost, inboxPath("/api/v1/me/notifications/unfollow-archive", division, ""), cookie, string(b))
	if key != "" {
		r.Header.Set("Idempotency-Key", key)
	}
	return r
}

func mustUnfollowArchive(t *testing.T, w *httptest.ResponseRecorder) unfollowResultJSON {
	t.Helper()
	if w.Code != http.StatusOK {
		t.Fatalf("unfollow-archive = %d %s", w.Code, w.Body)
	}
	var out unfollowResultJSON
	if err := json.Unmarshal(w.Body.Bytes(), &out); err != nil {
		t.Fatal(err)
	}
	return out
}

func unfollowArchive(t *testing.T, h http.Handler, cookie string, division, subject uuid.UUID, subtasks bool) unfollowResultJSON {
	t.Helper()
	return mustUnfollowArchive(t, do(h, unfollowArchiveReq(cookie, division, subject, subtasks, "ua-"+uuid.NewV7().String())))
}

func undoInbox(h http.Handler, cookie string, division uuid.UUID, token string) *httptest.ResponseRecorder {
	b, _ := json.Marshal(map[string]string{"undo_token": token})
	return do(h, req(http.MethodPost, inboxPath("/api/v1/me/notifications/undo", division, ""), cookie, string(b)))
}

func mustUndo(t *testing.T, h http.Handler, cookie string, division uuid.UUID, token string) {
	t.Helper()
	if w := undoInbox(h, cookie, division, token); w.Code != http.StatusNoContent {
		t.Fatalf("undo = %d %s", w.Code, w.Body)
	}
}

func bulkWithUndo(t *testing.T, h http.Handler, cookie string, division uuid.UUID, action string) (int, *string, *string) {
	t.Helper()
	r := req(http.MethodPost, inboxPath("/api/v1/me/notifications/bulk", division, ""), cookie, `{"action":"`+action+`"}`)
	r.Header.Set("Idempotency-Key", "b-"+uuid.NewV7().String())
	w := do(h, r)
	var b struct {
		JobID     *string `json:"job_id"`
		UndoToken *string `json:"undo_token"`
	}
	if w.Code/100 != 2 {
		t.Fatalf("bulk %s = %d %s", action, w.Code, w.Body)
	}
	if err := json.Unmarshal(w.Body.Bytes(), &b); err != nil {
		t.Fatal(err)
	}
	return w.Code, b.JobID, b.UndoToken
}

type followRow struct {
	exists bool
	reason string
	muted  *time.Time
}

func followOf(t *testing.T, e *collabEnv, task, user uuid.UUID) followRow {
	t.Helper()
	var out followRow
	e.f.db.Seed(t, e.f.tenant, func(tx pgx.Tx) error {
		err := tx.QueryRow(context.Background(), `SELECT reason, muted_at FROM task_followers WHERE task_id = $1 AND user_id = $2`,
			task, user).Scan(&out.reason, &out.muted)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		out.exists = err == nil
		return err
	})
	return out
}

func notificationState(t *testing.T, e *collabEnv, id uuid.UUID) (archived, read, returned bool) {
	t.Helper()
	e.f.db.Seed(t, e.f.tenant, func(tx pgx.Tx) error {
		return tx.QueryRow(context.Background(), `SELECT archived_at IS NOT NULL, read_at IS NOT NULL, returned_at IS NOT NULL
			FROM notifications WHERE id = $1`, id).Scan(&archived, &read, &returned)
	})
	return archived, read, returned
}

func TestInboxUnfollowArchiveAndUndo(t *testing.T) {
	t.Parallel()
	e := newCollabEnv(t)
	f, h := e.f, e.h
	f.exec(t, f.tenant, `DELETE FROM notifications`)

	f.exec(t, f.tenant, `INSERT INTO task_followers (tenant_id, task_id, user_id, reason) VALUES ($1, $2, $3, 'commenter')`, f.tenant, e.task, e.staffC)
	read := e.notify(t, e.staffC, e.task, "2 hours", true)
	unread := e.notify(t, e.staffC, e.task, "1 hour", false)
	other := e.standaloneTask(t, e.divA, &e.staffA)
	keep := e.notify(t, e.staffC, other, "30 minutes", false)

	res := unfollowArchive(t, h, e.cCookie, e.divA, e.task, false)
	if !slices.Equal(res.ArchivedSubjectIDs, []string{e.task.String()}) || res.UndoToken == nil {
		t.Fatalf("unfollow-archive = %+v", res)
	}
	fr := followOf(t, e, e.task, e.staffC)
	if !fr.exists || fr.reason != "commenter" || fr.muted == nil {
		t.Fatalf("follow after unfollow = %+v", fr)
	}
	if a, _, _ := notificationState(t, e, unread); !a {
		t.Fatal("notification not archived")
	}
	if a, _, _ := notificationState(t, e, keep); a {
		t.Fatal("another subject was archived")
	}
	if got := statePage(t, h, e.cCookie, e.divA, "").ids(); !slices.Equal(got, []string{other.String()}) {
		t.Fatalf("active after unfollow-archive = %v", got)
	}

	if c := postComment(h, e.task, e.aCookie, "plain update"); c.Code != http.StatusCreated {
		t.Fatalf("comment = %d", c.Code)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM notifications WHERE recipient_id = $1 AND subject_id = $2 AND archived_at IS NULL`, e.staffC, e.task); n != 0 {
		t.Fatalf("muted follower got %d ordinary notifications", n)
	}

	mustUndo(t, h, e.cCookie, e.divA, *res.UndoToken)
	fr = followOf(t, e, e.task, e.staffC)
	if !fr.exists || fr.reason != "commenter" || fr.muted != nil {
		t.Fatalf("follow after undo = %+v", fr)
	}
	if a, r, ret := notificationState(t, e, read); a || !r || ret {
		t.Fatalf("read notification after undo: archived=%v read=%v returned=%v", a, r, ret)
	}
	if a, r, ret := notificationState(t, e, unread); a || r || ret {
		t.Fatalf("unread notification after undo: archived=%v read=%v returned=%v", a, r, ret)
	}
	problemOf(t, undoInbox(h, e.cCookie, e.divA, *res.UndoToken), http.StatusUnprocessableEntity, collab.CodeUndoExpired)
	if fr2 := followOf(t, e, e.task, e.staffC); fr2.muted != nil {
		t.Fatal("undo replay changed the follow")
	}

	res = unfollowArchive(t, h, e.cCookie, e.divA, e.task, false)
	if c := postComment(h, e.task, e.aCookie, "ping "+mention(e.staffC)); c.Code != http.StatusCreated {
		t.Fatalf("mention comment = %d", c.Code)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM notifications WHERE recipient_id = $1 AND subject_id = $2 AND kind = 'mentioned' AND archived_at IS NULL`,
		e.staffC, e.task); n != 1 {
		t.Fatalf("mention after unfollow-archive arrived %d times", n)
	}
	if w := undoInbox(h, e.aCookie, e.divA, *res.UndoToken); w.Code != http.StatusUnprocessableEntity || !jsonHasField(w.Body.Bytes(), "undo_token", "invalid_format") {
		t.Fatalf("undo with another user's token = %d %s", w.Code, w.Body)
	}
	if a, _, _ := notificationState(t, e, unread); !a {
		t.Fatal("another user's undo restored the notification")
	}
}

func TestInboxUnfollowArchivePriorFollowStates(t *testing.T) {
	t.Parallel()
	e := newCollabEnv(t)
	f, h := e.f, e.h
	f.exec(t, f.tenant, `DELETE FROM notifications`)

	none := e.standaloneTask(t, e.divA, &e.staffA)
	e.notify(t, e.staffC, none, "1 hour", false)
	res := unfollowArchive(t, h, e.cCookie, e.divA, none, false)
	if fr := followOf(t, e, none, e.staffC); !fr.exists || fr.muted == nil {
		t.Fatalf("follow without a prior row = %+v", fr)
	}
	mustUndo(t, h, e.cCookie, e.divA, *res.UndoToken)
	if fr := followOf(t, e, none, e.staffC); fr.exists {
		t.Fatalf("undo kept a follow that did not exist: %+v", fr)
	}

	muted := e.standaloneTask(t, e.divA, &e.staffA)
	f.exec(t, f.tenant, `INSERT INTO task_followers (tenant_id, task_id, user_id, reason, muted_at) VALUES ($1, $2, $3, 'manual', now() - interval '3 days')`,
		f.tenant, muted, e.staffC)
	before := followOf(t, e, muted, e.staffC)
	res = unfollowArchive(t, h, e.cCookie, e.divA, muted, false)
	if fr := followOf(t, e, muted, e.staffC); fr.muted == nil || !fr.muted.Equal(*before.muted) {
		t.Fatalf("unfollow changed an earlier muted_at: %+v", fr)
	}
	mustUndo(t, h, e.cCookie, e.divA, *res.UndoToken)
	if fr := followOf(t, e, muted, e.staffC); fr.muted == nil || !fr.muted.Equal(*before.muted) || fr.reason != "manual" {
		t.Fatalf("undo changed an earlier mute: %+v", fr)
	}

	snoozed := e.standaloneTask(t, e.divA, &e.staffA)
	n := e.notify(t, e.staffC, snoozed, "1 hour", false)
	mustSnooze(t, putSnooze(h, e.cCookie, e.divA, snoozed, `{"preset":"one_day"}`), http.StatusCreated)
	res = unfollowArchive(t, h, e.cCookie, e.divA, snoozed, false)
	if getSnooze(t, h, e.cCookie, e.divA, snoozed) != nil {
		t.Fatal("unfollow-archive kept the snooze")
	}
	mustUndo(t, h, e.cCookie, e.divA, *res.UndoToken)
	if a, _, _ := notificationState(t, e, n); a {
		t.Fatal("undo did not restore the snoozed notification")
	}
	if got := statePage(t, h, e.cCookie, e.divA, "").ids(); !slices.Contains(got, snoozed.String()) {
		t.Fatalf("restored subject not in the Inbox: %v", got)
	}
}

func TestInboxUnfollowArchiveRules(t *testing.T) {
	t.Parallel()
	e := newCollabEnv(t)
	f, h := e.f, e.h
	f.exec(t, f.tenant, `DELETE FROM notifications`)
	e.notify(t, e.staffA, e.task, "1 hour", false)
	e.notify(t, e.staffC, e.task, "1 hour", false)

	problemOf(t, do(h, unfollowArchiveReq(e.aCookie, e.divA, e.task, false, "pic-"+uuid.NewV7().String())), http.StatusUnprocessableEntity,
		collab.CodeUnfollowPICNotAllowed)
	if fr := followOf(t, e, e.task, e.staffA); fr.exists && fr.muted != nil {
		t.Fatal("rejected PIC unfollow muted the follow")
	}
	if w := do(h, unfollowArchiveReq(e.cCookie, e.divA, e.task, false, "")); w.Code != http.StatusBadRequest {
		t.Fatalf("missing Idempotency-Key = %d", w.Code)
	}
	if w := do(h, unfollowArchiveReq(e.bCookie, e.divB, e.task, false, "x-"+uuid.NewV7().String())); w.Code != http.StatusNotFound {
		t.Fatalf("task of another division = %d", w.Code)
	}
	if w := do(h, unfollowArchiveReq(e.mgrCookie, e.divB, e.task, false, "m-"+uuid.NewV7().String())); w.Code != http.StatusNotFound {
		t.Fatalf("task outside the scoped division = %d", w.Code)
	}
	if w := do(h, unfollowArchiveReq(e.cCookie, e.divA, uuid.NewV7(), false, "u-"+uuid.NewV7().String())); w.Code != http.StatusNotFound {
		t.Fatalf("unknown task = %d", w.Code)
	}
	if w := do(h, unfollowArchiveReq(e.cCookie, e.divB, e.task, false, "d-"+uuid.NewV7().String())); w.Code != http.StatusNotFound {
		t.Fatalf("division the caller is not in = %d", w.Code)
	}
	deleted := e.standaloneTask(t, e.divA, &e.staffA)
	f.exec(t, f.tenant, `UPDATE tasks SET deleted_at = now() WHERE id = $1`, deleted)
	if w := do(h, unfollowArchiveReq(e.cCookie, e.divA, deleted, false, "del-"+uuid.NewV7().String())); w.Code != http.StatusNotFound {
		t.Fatalf("deleted task = %d", w.Code)
	}

	key := "replay-" + uuid.NewV7().String()
	first := mustUnfollowArchive(t, do(h, unfollowArchiveReq(e.cCookie, e.divA, e.task, false, key)))
	replay := mustUnfollowArchive(t, do(h, unfollowArchiveReq(e.cCookie, e.divA, e.task, false, key)))
	if first.UndoToken == nil || replay.UndoToken == nil || *first.UndoToken != *replay.UndoToken {
		t.Fatalf("replay = %+v, first = %+v", replay, first)
	}
	if w := do(h, unfollowArchiveReq(e.cCookie, e.divA, e.task, true, key)); w.Code != http.StatusUnprocessableEntity {
		t.Fatalf("same key with another body = %d", w.Code)
	}

	if w := undoInbox(h, e.cCookie, e.divA, "not a token"); w.Code != http.StatusUnprocessableEntity || !jsonHasField(w.Body.Bytes(), "undo_token", "invalid_format") {
		t.Fatalf("malformed undo token = %d %s", w.Code, w.Body)
	}
	d := f.deps()
	d.Now = func() time.Time { return time.Now().Add(collab.UndoWindow + 5*time.Second) }
	late := f.handler(t, handlers.New(d), server.Options{})
	problemOf(t, undoInbox(late, e.cCookie, e.divA, *first.UndoToken), http.StatusUnprocessableEntity, collab.CodeUndoExpired)
	if w := undoInbox(h, e.cCookie, e.divB, *first.UndoToken); w.Code != http.StatusNotFound {
		t.Fatalf("undo in a division the caller is not in = %d", w.Code)
	}
	if w := undoInbox(h, e.mgrCookie, e.divB, *first.UndoToken); w.Code != http.StatusUnprocessableEntity || !jsonHasField(w.Body.Bytes(), "undo_token", "invalid_format") {
		t.Fatalf("undo token of another user = %d %s", w.Code, w.Body)
	}
	if fr := followOf(t, e, e.task, e.staffC); fr.muted == nil {
		t.Fatal("another user's undo restored the follow")
	}
}

func TestInboxUnfollowArchiveWithSubtasks(t *testing.T) {
	t.Parallel()
	e := newCollabEnv(t)
	f, h := e.f, e.h
	f.exec(t, f.tenant, `DELETE FROM notifications`)
	subA := e.standaloneTask(t, e.divA, &e.staffC)
	subB := e.standaloneTask(t, e.divA, &e.staffA)
	gone := e.standaloneTask(t, e.divA, &e.staffA)
	shelved := e.standaloneTask(t, e.divA, &e.staffA)
	f.exec(t, f.tenant, `UPDATE tasks SET parent_task_id = $1 WHERE id = ANY($2)`, e.task, []uuid.UUID{subA, subB, gone, shelved})
	f.exec(t, f.tenant, `UPDATE tasks SET deleted_at = now() WHERE id = $1`, gone)
	for _, task := range []uuid.UUID{e.task, subA, subB, shelved} {
		e.notify(t, e.staffC, task, "1 hour", false)
	}
	e.follow(t, e.staffC, shelved)
	f.exec(t, f.tenant, `UPDATE tasks SET status = 'done', completed_at = now(), archived_at = now(), archived_by = $2 WHERE id = $1`, shelved, f.admin)

	res := unfollowArchive(t, h, e.cCookie, e.divA, e.task, true)
	got := slices.Clone(res.ArchivedSubjectIDs)
	slices.Sort(got)
	want := []string{e.task.String(), subA.String(), subB.String()}
	slices.Sort(want)
	if !slices.Equal(got, want) || res.UndoToken != nil {
		t.Fatalf("unfollow-archive with sub-tasks = %+v", res)
	}
	for _, task := range []uuid.UUID{e.task, subA, subB} {
		if fr := followOf(t, e, task, e.staffC); fr.muted == nil {
			t.Fatalf("task %s still followed", task)
		}
		if a, _ := activeArchived(t, e, e.staffC, task); a != 0 {
			t.Fatalf("task %s still active", task)
		}
	}
	if fr := followOf(t, e, gone, e.staffC); fr.exists {
		t.Fatal("deleted sub-task was unfollowed")
	}
	if fr := followOf(t, e, shelved, e.staffC); !fr.exists || fr.muted != nil {
		t.Fatalf("archived sub-task was unfollowed: %+v", fr)
	}
	if a, _ := activeArchived(t, e, e.staffC, shelved); a != 1 {
		t.Fatalf("archived sub-task notifications archived: active %d", a)
	}

	big := e.standaloneTask(t, e.divA, &e.staffA)
	f.exec(t, f.tenant, `INSERT INTO tasks (id, tenant_id, division_id, title, created_by, number, parent_task_id)
		SELECT gen_random_uuid(), $1, $2, 'S' || g, $3, 900000 + g, $4 FROM generate_series(1, $5::int) g`,
		f.tenant, e.divA, f.admin, big, collab.MaxUnfollowSubtasks+1)
	w := do(h, unfollowArchiveReq(e.cCookie, e.divA, big, true, "big-"+uuid.NewV7().String()))
	if w.Code != http.StatusUnprocessableEntity || !jsonHasField(w.Body.Bytes(), "include_subtasks", "too_many") {
		t.Fatalf("too many sub-tasks = %d %s", w.Code, w.Body)
	}
}

func jsonHasField(body []byte, field, code string) bool {
	var p struct {
		Errors []struct {
			Field string `json:"field"`
			Code  string `json:"code"`
		} `json:"errors"`
	}
	if json.Unmarshal(body, &p) != nil {
		return false
	}
	for _, e := range p.Errors {
		if e.Field == field && e.Code == code {
			return true
		}
	}
	return false
}

func (e *collabEnv) notifyKind(t *testing.T, recipient, task, actor uuid.UUID, kind, ago string) uuid.UUID {
	t.Helper()
	id := uuid.NewV7()
	e.f.exec(t, e.f.tenant, `INSERT INTO notifications (id, tenant_id, recipient_id, kind, task_id, division_id, source_id, actor_id, created_at)
		SELECT $1, t.tenant_id, $2, $3, t.id, t.division_id, $1, $4, now() - $5::interval FROM tasks t WHERE t.id = $6`,
		id, recipient, kind, actor, ago, task)
	return id
}

func TestInboxCursorPagingPerState(t *testing.T) {
	t.Parallel()
	e := newCollabEnv(t)
	f, h := e.f, e.h
	f.exec(t, f.tenant, `DELETE FROM notifications`)
	want := []string{}
	for i := range 9 {
		task := e.standaloneTask(t, e.divA, &e.staffA)
		ago := strconv.Itoa(100-i) + " minutes"
		e.notifyKind(t, e.staffC, task, f.admin, "mentioned", ago)
		want = append([]string{task.String()}, want...)
	}
	for _, state := range []string{"", "&state=archived"} {
		if state != "" {
			f.exec(t, f.tenant, `UPDATE notifications SET archived_at = created_at + interval '1 minute' WHERE recipient_id = $1`, e.staffC)
		}
		got := []string{}
		query := "?limit=2" + state
		for range 10 {
			p := statePage(t, h, e.cCookie, e.divA, query)
			got = append(got, p.ids()...)
			if p.NextCursor == nil {
				break
			}
			query = "?limit=2" + state + "&cursor=" + *p.NextCursor
		}
		if !slices.Equal(got, want) {
			t.Fatalf("pages%s = %v, want %v", state, got, want)
		}
	}
}

func TestInboxArchivedOrderAndUnarchiveSelected(t *testing.T) {
	t.Parallel()
	e := newCollabEnv(t)
	f, h := e.f, e.h
	f.exec(t, f.tenant, `DELETE FROM notifications`)
	newer := e.standaloneTask(t, e.divA, &e.staffA)
	older := e.standaloneTask(t, e.divA, &e.staffA)
	e.notify(t, e.staffC, newer, "10 minutes", false)
	e.notify(t, e.staffC, older, "3 hours", false)
	e.notify(t, e.staffC, older, "2 hours", true)
	f.exec(t, f.tenant, `UPDATE notifications SET archived_at = now() - interval '1 hour' WHERE recipient_id = $1 AND subject_id = $2`, e.staffC, newer)
	f.exec(t, f.tenant, `UPDATE notifications SET archived_at = now() - interval '5 minutes' WHERE recipient_id = $1 AND subject_id = $2`, e.staffC, older)
	p := statePage(t, h, e.cCookie, e.divA, "?state=archived")
	if got := p.ids(); !slices.Equal(got, []string{older.String(), newer.String()}) {
		t.Fatalf("archived order = %v", got)
	}
	var raw struct {
		Items []struct {
			ArchivedAt *time.Time `json:"archived_at"`
		} `json:"items"`
	}
	w := do(h, req(http.MethodGet, inboxPath("/api/v1/me/notifications", e.divA, "?state=archived"), e.cCookie, ""))
	if err := json.Unmarshal(w.Body.Bytes(), &raw); err != nil || raw.Items[0].ArchivedAt == nil ||
		time.Since(*raw.Items[0].ArchivedAt) > 10*time.Minute {
		t.Fatalf("group archived_at = %s", w.Body)
	}
	if c := inboxAction(h, e.cCookie, "unarchive", e.divA, older); c != http.StatusNoContent {
		t.Fatalf("unarchive = %d", c)
	}
	if got := statePage(t, h, e.cCookie, e.divA, "?state=archived").ids(); !slices.Equal(got, []string{newer.String()}) {
		t.Fatalf("unarchive restored other subjects: archived = %v", got)
	}
}

func TestInboxBulkArchiveUndoInline(t *testing.T) {
	t.Parallel()
	e := newCollabEnv(t)
	f, h := e.f, e.h
	f.exec(t, f.tenant, `DELETE FROM notifications`)
	a := e.standaloneTask(t, e.divA, &e.staffA)
	b := e.standaloneTask(t, e.divA, &e.staffA)
	before := e.standaloneTask(t, e.divA, &e.staffA)
	readA := e.notify(t, e.staffC, a, "2 hours", true)
	e.notify(t, e.staffC, b, "1 hour", false)
	e.notify(t, e.staffC, before, "1 hour", false)
	e.notify(t, e.staffA, a, "1 hour", false)
	if c := inboxAction(h, e.cCookie, "archive", e.divA, before); c != http.StatusNoContent {
		t.Fatalf("archive = %d", c)
	}
	if _, _, tok := bulkWithUndo(t, h, e.cCookie, e.divA, "read"); tok != nil {
		t.Fatal("bulk read returned an undo token")
	}
	_, job, tok := bulkWithUndo(t, h, e.cCookie, e.divA, "archive_all")
	if job != nil || tok == nil {
		t.Fatalf("inline bulk archive job=%v token=%v", job, tok)
	}
	if w := undoInbox(h, e.aCookie, e.divA, *tok); w.Code != http.StatusUnprocessableEntity || !jsonHasField(w.Body.Bytes(), "undo_token", "invalid_format") {
		t.Fatalf("another user's undo = %d %s", w.Code, w.Body)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM notifications WHERE recipient_id = $1 AND archived_at IS NULL`, e.staffC); n != 0 {
		t.Fatalf("another user's undo restored %d", n)
	}
	mustUndo(t, h, e.cCookie, e.divA, *tok)
	if got := statePage(t, h, e.cCookie, e.divA, "").ids(); !slices.Equal(got, []string{b.String(), a.String()}) {
		t.Fatalf("active after undo = %v", got)
	}
	if arch, r, ret := notificationState(t, e, readA); arch || !r || ret {
		t.Fatalf("restored notification: archived=%v read=%v returned=%v", arch, r, ret)
	}
	if _, n := activeArchived(t, e, e.staffC, before); n != 1 {
		t.Fatal("undo restored a subject archived by another action")
	}
}

func TestInboxBulkArchiveUndoQueued(t *testing.T) {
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
	user := f.addUser(t, f.tenant, "bulk@example.test", "staff")
	f.addMember(t, f.tenant, div, user, "staff")
	cookie := f.login(t, user)
	subjects := collab.BulkBatchSize + 9
	f.exec(t, f.tenant, `INSERT INTO tasks (id, tenant_id, division_id, title, assignee_id, created_by, number)
		SELECT gen_random_uuid(), $1, $2, 'T' || g, $3, $3, g FROM generate_series(1, $4::int) g`, f.tenant, div, user, subjects)
	f.exec(t, f.tenant, `INSERT INTO notifications (tenant_id, recipient_id, kind, task_id, division_id, source_id, created_at)
		SELECT t.tenant_id, $2, 'task_assigned', t.id, t.division_id, gen_random_uuid(), now() - interval '1 minute'
		FROM tasks t WHERE t.division_id = $1`, div, user)
	active := func() int {
		return f.countRows(t, f.tenant, `SELECT count(*) FROM notifications WHERE recipient_id = $1 AND archived_at IS NULL`, user)
	}
	argsOf := func(job string) (int64, collab.BulkArgs) {
		id, err := strconv.ParseInt(job, 10, 64)
		if err != nil {
			t.Fatal(err)
		}
		var raw []byte
		if err := f.db.Owner.QueryRow(ctx, `SELECT args FROM river_job WHERE id = $1`, id).Scan(&raw); err != nil {
			t.Fatal(err)
		}
		var a collab.BulkArgs
		if err := json.Unmarshal(raw, &a); err != nil {
			t.Fatal(err)
		}
		return id, a
	}
	jobState := func(id int64) string {
		var s string
		if err := f.db.Owner.QueryRow(ctx, `SELECT state::text FROM river_job WHERE id = $1`, id).Scan(&s); err != nil {
			t.Fatal(err)
		}
		return s
	}

	code, job, tok := bulkWithUndo(t, h, cookie, div, "archive_all")
	if code != http.StatusAccepted || job == nil || tok == nil {
		t.Fatalf("queued bulk = %d job=%v token=%v", code, job, tok)
	}
	id, args := argsOf(*job)
	if err := collab.RunBulkJob(ctx, f.db.App, client, id, args); err != nil {
		t.Fatal(err)
	}
	if n := active(); n != 0 {
		t.Fatalf("active after job = %d", n)
	}
	mustUndo(t, h, cookie, div, *tok)
	if n := active(); n != subjects {
		t.Fatalf("active after undo of a finished job = %d, want %d", n, subjects)
	}

	code, job, tok = bulkWithUndo(t, h, cookie, div, "archive_all")
	if code != http.StatusAccepted || job == nil || tok == nil {
		t.Fatalf("second queued bulk = %d", code)
	}
	id, args = argsOf(*job)
	mustUndo(t, h, cookie, div, *tok)
	if s := jobState(id); s != "cancelled" {
		t.Fatalf("job state after undo = %s", s)
	}
	if err := collab.RunBulkJob(ctx, f.db.App, client, id, args); err != nil {
		t.Fatal(err)
	}
	if n := active(); n != subjects {
		t.Fatalf("undone job still archived: active = %d", n)
	}
}
