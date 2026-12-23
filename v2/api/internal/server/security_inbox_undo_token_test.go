package server_test

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"regexp"
	"slices"
	"testing"
	"time"
	"uuid"

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/collab"
	"github.com/palemo/palemo/v2/api/internal/server"
)

var undoTokenShape = regexp.MustCompile(`^[A-Za-z0-9_-]{43}$`)

func randomUndoToken(t *testing.T) string {
	t.Helper()
	b := make([]byte, 32)
	if _, err := rand.Read(b); err != nil {
		t.Fatal(err)
	}
	return base64.RawURLEncoding.EncodeToString(b)
}

func mustRejectUndo(t *testing.T, h http.Handler, cookie string, division uuid.UUID, token, what string) {
	t.Helper()
	w := undoInbox(h, cookie, division, token)
	if w.Code != http.StatusUnprocessableEntity || !jsonHasField(w.Body.Bytes(), "undo_token", "invalid_format") {
		t.Fatalf("%s: undo = %d %s, want 422 invalid_format", what, w.Code, w.Body)
	}
}

func TestInboxUndoTokenIsServerVerified(t *testing.T) {
	t.Parallel()
	e := newCollabEnv(t)
	f, h := e.f, e.h
	f.exec(t, f.tenant, `DELETE FROM notifications`)
	n := e.notify(t, e.staffC, e.task, "1 hour", false)
	e.notify(t, e.staffA, e.task, "1 hour", false)

	res := unfollowArchive(t, h, e.cCookie, e.divA, e.task, false)
	if res.UndoToken == nil || !undoTokenShape.MatchString(*res.UndoToken) {
		t.Fatalf("undo token shape: %v", res.UndoToken)
	}
	token := *res.UndoToken
	sum := sha256.Sum256([]byte(token))
	if c := f.countRows(t, f.tenant, `SELECT count(*) FROM notification_undo_tokens WHERE token_hash = $1 AND user_id = $2 AND division_id = $3
		AND kind = 'unfollow' AND subject_id = $4 AND used_at IS NULL`, sum[:], e.staffC, e.divA, e.task); c != 1 {
		t.Fatalf("stored token rows = %d", c)
	}
	archived := func() bool {
		a, _, _ := notificationState(t, e, n)
		return a
	}

	t.Run("forged", func(t *testing.T) {
		mustRejectUndo(t, h, e.cCookie, e.divA, randomUndoToken(t), "random token")
		legacy, _ := json.Marshal(map[string]any{"v": 1, "k": "u", "t": f.tenant, "u": e.staffC, "d": e.divA,
			"a": time.Now().UnixMicro(), "s": e.task, "f": "on"})
		mustRejectUndo(t, h, e.cCookie, e.divA, base64.RawURLEncoding.EncodeToString(legacy), "self-made payload token")
		mustRejectUndo(t, h, e.cCookie, e.divA, "", "empty token")
	})

	t.Run("tampered", func(t *testing.T) {
		b := []byte(token)
		b[0] = map[bool]byte{true: 'B', false: 'A'}[b[0] == 'A']
		mustRejectUndo(t, h, e.cCookie, e.divA, string(b), "changed first character")
		mustRejectUndo(t, h, e.cCookie, e.divA, token+"A", "extended token")
		mustRejectUndo(t, h, e.cCookie, e.divA, token[:42], "truncated token")
		if !archived() {
			t.Fatal("rejected token restored the notification")
		}
	})

	t.Run("cross-user and cross-division", func(t *testing.T) {
		mustRejectUndo(t, h, e.aCookie, e.divA, token, "another user's token")
		mustRejectUndo(t, h, e.mgrCookie, e.divB, token, "another user's token in another division")
		if w := undoInbox(h, e.cCookie, e.divB, token); w.Code != http.StatusNotFound {
			t.Fatalf("division the caller is not in = %d", w.Code)
		}
		if !archived() || followOf(t, e, e.task, e.staffC).muted == nil {
			t.Fatal("another user's undo changed state")
		}
	})

	t.Run("expired", func(t *testing.T) {
		d := f.deps()
		d.Now = func() time.Time { return time.Now().Add(collab.UndoWindow + 5*time.Second) }
		late := f.handler(t, handlers.New(d), server.Options{})
		problemOf(t, undoInbox(late, e.cCookie, e.divA, token), http.StatusUnprocessableEntity, collab.CodeUndoExpired)
		if !archived() {
			t.Fatal("expired token restored the notification")
		}
	})

	t.Run("used once", func(t *testing.T) {
		mustUndo(t, h, e.cCookie, e.divA, token)
		if archived() || followOf(t, e, e.task, e.staffC).muted != nil {
			t.Fatal("owner undo did not restore")
		}
		if c := f.countRows(t, f.tenant, `SELECT count(*) FROM notification_undo_tokens WHERE token_hash = $1 AND used_at IS NOT NULL`, sum[:]); c != 1 {
			t.Fatal("token not marked used")
		}
		again := unfollowArchive(t, h, e.cCookie, e.divA, e.task, false)
		problemOf(t, undoInbox(h, e.cCookie, e.divA, token), http.StatusUnprocessableEntity, collab.CodeUndoExpired)
		if !archived() || followOf(t, e, e.task, e.staffC).muted == nil {
			t.Fatal("replayed token undid a later action")
		}
		mustUndo(t, h, e.cCookie, e.divA, *again.UndoToken)
		if archived() {
			t.Fatal("token of the later action did not restore")
		}
	})

	t.Run("bulk token", func(t *testing.T) {
		e.notify(t, e.staffC, e.task, "30 minutes", false)
		_, _, bulk := bulkWithUndo(t, h, e.cCookie, e.divA, "archive_all")
		if bulk == nil || !undoTokenShape.MatchString(*bulk) {
			t.Fatalf("bulk undo token shape: %v", bulk)
		}
		b := []byte(*bulk)
		b[len(b)-2] = map[bool]byte{true: 'B', false: 'A'}[b[len(b)-2] == 'A']
		mustRejectUndo(t, h, e.cCookie, e.divA, string(b), "tampered bulk token")
		mustRejectUndo(t, h, e.aCookie, e.divA, *bulk, "another user's bulk token")
		if a, _ := activeArchived(t, e, e.staffC, e.task); a != 0 {
			t.Fatal("rejected bulk token restored notifications")
		}
		mustUndo(t, h, e.cCookie, e.divA, *bulk)
		if a, _ := activeArchived(t, e, e.staffC, e.task); a == 0 {
			t.Fatal("bulk undo did not restore")
		}
	})

	t.Run("purged after expiry", func(t *testing.T) {
		if _, err := collab.PurgeExpired(context.Background(), f.db.App, time.Now().Add(2*time.Hour)); err != nil {
			t.Fatal(err)
		}
		if c := f.countRows(t, f.tenant, `SELECT count(*) FROM notification_undo_tokens WHERE user_id = $1`, e.staffC); c != 0 {
			t.Fatalf("expired tokens kept: %d", c)
		}
		mustRejectUndo(t, h, e.cCookie, e.divA, token, "purged token")
	})
}

func TestInboxRetentionSkipsSnoozed(t *testing.T) {
	t.Parallel()
	e := newCollabEnv(t)
	f, h := e.f, e.h
	f.exec(t, f.tenant, `DELETE FROM notifications`)
	snoozedTask := e.standaloneTask(t, e.divA, &e.staffA)
	readOld := e.notify(t, e.staffC, snoozedTask, "91 days", true)
	unreadOld := e.notify(t, e.staffC, snoozedTask, "181 days", false)
	plainRead := e.notify(t, e.staffC, e.task, "91 days", true)
	plainUnread := e.notify(t, e.staffC, e.task, "181 days", false)
	mustSnooze(t, putSnooze(h, e.cCookie, e.divA, snoozedTask, `{"preset":"one_week"}`), http.StatusCreated)
	if snoozedRows(t, e, e.staffC, snoozedTask) != 2 {
		t.Fatal("notifications not snoozed")
	}
	if _, err := collab.PurgeExpired(context.Background(), f.db.App, time.Now()); err != nil {
		t.Fatal(err)
	}
	for id, want := range map[uuid.UUID]int{readOld: 1, unreadOld: 1, plainRead: 0, plainUnread: 0} {
		if c := f.countRows(t, f.tenant, `SELECT count(*) FROM notifications WHERE id = $1`, id); c != want {
			t.Errorf("notification %s kept = %d, want %d", id, c, want)
		}
	}
}

func TestSnoozeOverdueStaysListedUntilWoken(t *testing.T) {
	t.Parallel()
	e := newCollabEnv(t)
	f, h := e.f, e.h
	f.exec(t, f.tenant, `DELETE FROM notifications`)
	e.notify(t, e.staffC, e.task, "1 hour", false)
	mustSnooze(t, putSnooze(h, e.cCookie, e.divA, e.task, `{"preset":"one_hour"}`), http.StatusCreated)
	f.exec(t, f.tenant, `UPDATE task_snoozes SET until = now() - interval '10 minutes' WHERE task_id = $1`, e.task)
	f.exec(t, f.tenant, `UPDATE notifications SET snoozed_until = now() - interval '10 minutes' WHERE subject_id = $1 AND snoozed_until IS NOT NULL`, e.task)

	items, _, _ := listSnoozes(t, h, e.cCookie, e.divA, "")
	if len(items) != 1 || items[0].TaskID != e.task.String() {
		t.Fatalf("overdue snooze not listed: %+v", items)
	}
	if got := statePage(t, h, e.cCookie, e.divA, "").ids(); slices.Contains(got, e.task.String()) {
		t.Fatal("overdue snooze listed in the Inbox before waking")
	}
	if wake(t, e, time.Now()) != 1 {
		t.Fatal("wake job did not wake the overdue snooze")
	}
	if items, _, _ := listSnoozes(t, h, e.cCookie, e.divA, ""); len(items) != 0 {
		t.Fatalf("woken snooze still listed: %+v", items)
	}
	if got := statePage(t, h, e.cCookie, e.divA, "").ids(); !slices.Contains(got, e.task.String()) {
		t.Fatal("woken snooze not back in the Inbox")
	}
}

func TestInboxRetentionAfterWake(t *testing.T) {
	t.Parallel()
	e := newCollabEnv(t)
	f, h := e.f, e.h
	f.exec(t, f.tenant, `DELETE FROM notifications`)
	woken := e.standaloneTask(t, e.divA, &e.staffA)
	readOld := e.notify(t, e.staffC, woken, "91 days", true)
	unreadOld := e.notify(t, e.staffC, woken, "181 days", false)
	plainUnread := e.notify(t, e.staffC, e.task, "181 days", false)
	mustSnooze(t, putSnooze(h, e.cCookie, e.divA, woken, `{"preset":"one_week"}`), http.StatusCreated)
	f.exec(t, f.tenant, `UPDATE task_snoozes SET until = now() - interval '1 minute' WHERE task_id = $1`, woken)
	f.exec(t, f.tenant, `UPDATE notifications SET snoozed_until = now() - interval '1 minute' WHERE subject_id = $1 AND snoozed_until IS NOT NULL`, woken)
	if wake(t, e, time.Now()) != 1 {
		t.Fatal("wake job did not wake the snooze")
	}
	if snoozedRows(t, e, e.staffC, woken) != 0 {
		t.Fatal("notifications still snoozed after wake")
	}
	if _, err := collab.PurgeExpired(context.Background(), f.db.App, time.Now()); err != nil {
		t.Fatal(err)
	}
	for id, want := range map[uuid.UUID]int{readOld: 1, unreadOld: 1, plainUnread: 0} {
		if c := f.countRows(t, f.tenant, `SELECT count(*) FROM notifications WHERE id = $1`, id); c != want {
			t.Errorf("notification %s kept = %d, want %d", id, c, want)
		}
	}
	if _, err := collab.PurgeExpired(context.Background(), f.db.App, time.Now().Add(collab.UnreadRetention+time.Hour)); err != nil {
		t.Fatal(err)
	}
	for _, id := range []uuid.UUID{readOld, unreadOld} {
		if c := f.countRows(t, f.tenant, `SELECT count(*) FROM notifications WHERE id = $1`, id); c != 0 {
			t.Errorf("woken notification %s kept after retention from its return", id)
		}
	}
}
