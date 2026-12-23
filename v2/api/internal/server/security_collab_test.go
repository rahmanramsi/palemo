package server_test

import (
	"context"
	"encoding/json/v2"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/collab"
	"github.com/palemo/palemo/v2/api/internal/platform/db"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/platform/jobs"
	"github.com/palemo/palemo/v2/api/internal/server"
)

type collabEnv struct {
	f                           *fixture
	h                           http.Handler
	divA, divB                  uuid.UUID
	staffA, staffC, staffB, mgr uuid.UUID
	aCookie, cCookie, bCookie   string
	mgrCookie                   string
	task                        uuid.UUID
}

func newCollabEnv(t *testing.T) *collabEnv {
	t.Helper()
	f := newFixture(t)
	e := &collabEnv{f: f, h: f.handler(t, handlers.New(f.deps()), server.Options{})}
	e.divA, e.divB = f.seedDivision(t, f.tenant, "A"), f.seedDivision(t, f.tenant, "B")
	e.staffA = f.addUser(t, f.tenant, "a@example.test", "staff")
	e.staffC = f.addUser(t, f.tenant, "c@example.test", "staff")
	e.staffB = f.addUser(t, f.tenant, "b@example.test", "staff")
	e.mgr = f.addUser(t, f.tenant, "m@example.test", "manager")
	f.seedTeam(t, f.tenant, e.divA, "Team A", e.staffA, e.staffC)
	f.seedTeam(t, f.tenant, e.divB, "Team B", e.staffB)
	e.aCookie, e.cCookie, e.bCookie, e.mgrCookie = f.login(t, e.staffA), f.login(t, e.staffC), f.login(t, e.staffB), f.login(t, e.mgr)
	e.task = e.standaloneTask(t, e.divA, &e.staffA)
	return e
}

func (e *collabEnv) standaloneTask(t *testing.T, division uuid.UUID, pic *uuid.UUID) uuid.UUID {
	t.Helper()
	id := uuid.NewV7()
	e.f.db.Seed(t, e.f.tenant, func(tx pgx.Tx) error {
		_, err := tx.Exec(context.Background(), `INSERT INTO tasks (id, tenant_id, division_id, title, assignee_id, created_by, number)
			VALUES ($1, $2, $3, 'Collab task', $4, $5, (('x' || substr(md5(random()::text), 1, 13))::bit(52)::bigint + 1))`, id, e.f.tenant, division, pic, e.f.admin)
		return err
	})
	return id
}

type commentOut struct {
	ID        string  `json:"id"`
	Body      string  `json:"body"`
	Deleted   bool    `json:"deleted"`
	Version   int     `json:"version"`
	CanEdit   bool    `json:"can_edit"`
	CanDelete bool    `json:"can_delete"`
	EditedAt  *string `json:"edited_at"`
	Mentions  []struct {
		ID   string `json:"id"`
		Name string `json:"name"`
	} `json:"mentions"`
}

func commentPath(task uuid.UUID) string { return "/api/v1/tasks/" + task.String() + "/comments" }

func postComment(h http.Handler, task uuid.UUID, cookie, body string) *httptest.ResponseRecorder {
	b, _ := json.Marshal(map[string]string{"body": body})
	return do(h, withIdemKey(req(http.MethodPost, commentPath(task), cookie, string(b))))
}

func mustComment(t *testing.T, w *httptest.ResponseRecorder) commentOut {
	t.Helper()
	if w.Code != http.StatusCreated && w.Code != http.StatusOK {
		t.Fatalf("comment status = %d %s", w.Code, w.Body)
	}
	var c commentOut
	if err := json.Unmarshal(w.Body.Bytes(), &c); err != nil {
		t.Fatal(err)
	}
	return c
}

func mention(id uuid.UUID) string { return "@[user:" + id.String() + "]" }

type inboxOut struct {
	Items []struct {
		TaskID string `json:"task_id"`
		Task   *struct {
			Title string `json:"title"`
		} `json:"task"`
		UnreadCount int `json:"unread_count"`
		TotalCount  int `json:"total_count"`
		Latest      struct {
			Kind      string  `json:"kind"`
			CommentID *string `json:"comment_id"`
		} `json:"latest"`
	} `json:"items"`
}

func inboxPath(path string, division uuid.UUID, query string) string {
	return path + "?division_id=" + division.String() + strings.Replace(query, "?", "&", 1)
}

func inbox(t *testing.T, h http.Handler, cookie string, division uuid.UUID, query string) inboxOut {
	t.Helper()
	w := do(h, req(http.MethodGet, inboxPath("/api/v1/me/notifications", division, query), cookie, ""))
	if w.Code != http.StatusOK {
		t.Fatalf("inbox = %d %s", w.Code, w.Body)
	}
	var out inboxOut
	if err := json.Unmarshal(w.Body.Bytes(), &out); err != nil {
		t.Fatal(err)
	}
	return out
}

func unreadCount(t *testing.T, h http.Handler, cookie string, division uuid.UUID) (int, string) {
	t.Helper()
	w := do(h, req(http.MethodGet, inboxPath("/api/v1/me/notifications/unread-count", division, ""), cookie, ""))
	if w.Code != http.StatusOK {
		t.Fatalf("unread-count = %d %s", w.Code, w.Body)
	}
	var out struct {
		Count int `json:"count"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &out); err != nil {
		t.Fatal(err)
	}
	return out.Count, w.Header().Get("ETag")
}

func (e *collabEnv) kinds(t *testing.T, user uuid.UUID) []string {
	t.Helper()
	var out []string
	err := db.InTenantTx(context.Background(), e.f.db.App, e.f.tenant, func(tx pgx.Tx) error {
		rows, err := tx.Query(context.Background(), `SELECT kind FROM notifications WHERE recipient_id = $1 ORDER BY created_at, kind`, user)
		if err != nil {
			return err
		}
		out, err = pgx.CollectRows(rows, pgx.RowTo[string])
		return err
	})
	if err != nil {
		t.Fatal(err)
	}
	return out
}

func TestCollabCommentsAcrossTenantsAndDivisions(t *testing.T) {
	t.Parallel()
	e := newCollabEnv(t)
	f, h := e.f, e.h

	other := f.db.SeedTenant(t, "Other")
	otherAdmin := f.addUser(t, other, "admin@other.test", "admin")
	otherDiv := f.seedDivision(t, other, "Secret")
	foreign := f.seedTaskWork(t, other, otherDiv, otherAdmin, &otherAdmin)
	foreignComment := uuid.NewV7()
	f.db.Seed(t, other, func(tx pgx.Tx) error {
		_, err := tx.Exec(context.Background(), `INSERT INTO task_comments (id, tenant_id, task_id, author_id, body) VALUES ($1, $2, $3, $4, 'secret')`,
			foreignComment, other, foreign.task, otherAdmin)
		return err
	})
	for _, task := range []uuid.UUID{foreign.task, e.task} {
		cookie := f.cookie
		if task == e.task {
			cookie = e.bCookie
		}
		cp := commentPath(task)
		ip := cp + "/" + foreignComment.String()
		for _, r := range []*http.Request{
			req(http.MethodGet, cp, cookie, ""),
			withIdemKey(req(http.MethodPost, cp, cookie, `{"body":"hi"}`)),
			withIfMatch(http.MethodPatch, ip, cookie, `{"body":"pwned"}`, "1"),
			req(http.MethodDelete, ip, cookie, ""),
			req(http.MethodGet, ip+"/revisions", cookie, ""),
			req(http.MethodGet, "/api/v1/tasks/"+task.String()+"/follow", cookie, ""),
			req(http.MethodPut, "/api/v1/tasks/"+task.String()+"/follow", cookie, ""),
			req(http.MethodDelete, "/api/v1/tasks/"+task.String()+"/follow", cookie, ""),
			req(http.MethodGet, "/api/v1/tasks/"+task.String()+"/mention-candidates?q=a", cookie, ""),
		} {
			problemOf(t, do(h, r), http.StatusNotFound, httpx.CodeNotFound)
		}
	}
	if n := f.countRows(t, other, `SELECT count(*) FROM task_comments WHERE id = $1 AND body = 'secret' AND deleted_at IS NULL AND version = 1`, foreignComment); n != 1 {
		t.Fatal("tenant B's comment changed")
	}

	project := f.seedTaskWork(t, f.tenant, e.divA, f.admin, nil)
	w := do(h, req(http.MethodGet, commentPath(project.task), e.aCookie, ""))
	if w.Code != http.StatusOK || !strings.Contains(w.Body.String(), `"can_comment":false`) {
		t.Fatalf("reader outside the project team: list = %d %s", w.Code, w.Body)
	}
	problemOf(t, postComment(h, project.task, e.aCookie, "hello"), http.StatusForbidden, httpx.CodeForbidden)
	mustComment(t, postComment(h, project.task, e.mgrCookie, "manager in scope"))

	problemOf(t, postComment(h, e.task, e.aCookie, "   "), http.StatusUnprocessableEntity, httpx.CodeValidation)
	problemOf(t, postComment(h, e.task, e.aCookie, strings.Repeat("x", 4001)), http.StatusUnprocessableEntity, httpx.CodeValidation)
	problemOf(t, postComment(h, e.task, e.aCookie, "hi "+mention(e.staffB)), http.StatusUnprocessableEntity, httpx.CodeValidation)
	many := ""
	for range 21 {
		many += mention(uuid.NewV7()) + " "
	}
	problemOf(t, postComment(h, e.task, e.aCookie, many), http.StatusUnprocessableEntity, httpx.CodeValidation)
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM task_comments WHERE task_id = $1`, e.task); n != 0 {
		t.Fatalf("rejected comments were stored: %d", n)
	}

	xss := `<script>alert(1)</script> [x](javascript:alert(1)) ![i](https://evil.test/p.png) ` + mention(e.staffC)
	c := mustComment(t, postComment(h, e.task, e.aCookie, xss))
	if c.Body != xss || len(c.Mentions) != 1 || c.Mentions[0].ID != e.staffC.String() || !c.CanEdit || !c.CanDelete {
		t.Fatalf("created comment = %+v", c)
	}
	ip := commentPath(e.task) + "/" + c.ID
	problemOf(t, do(h, withIfMatch(http.MethodPatch, ip, e.cCookie, `{"body":"not mine"}`, "1")), http.StatusForbidden, httpx.CodeForbidden)
	problemOf(t, do(h, withIfMatch(http.MethodPatch, ip, e.aCookie, `{"body":"stale"}`, "9")), http.StatusPreconditionFailed, httpx.CodeVersionMismatch)
	problemOf(t, do(h, req(http.MethodPatch, ip, e.aCookie, `{"body":"no if-match"}`)), http.StatusPreconditionRequired, "precondition_required")
	edited := mustComment(t, do(h, withIfMatch(http.MethodPatch, ip, e.aCookie, `{"body":"edited"}`, "1")))
	if edited.Version != 2 || edited.EditedAt == nil || len(edited.Mentions) != 0 {
		t.Fatalf("edited = %+v", edited)
	}
	w = do(h, req(http.MethodGet, ip+"/revisions", e.cCookie, ""))
	if w.Code != http.StatusOK || !strings.Contains(w.Body.String(), "script") {
		t.Fatalf("revisions = %d %s", w.Code, w.Body)
	}
	problemOf(t, do(h, req(http.MethodDelete, ip, e.cCookie, "")), http.StatusForbidden, httpx.CodeForbidden)
	if w := do(h, req(http.MethodDelete, ip, f.cookie, "")); w.Code != http.StatusNoContent {
		t.Fatalf("admin moderation delete = %d %s", w.Code, w.Body)
	}
	if w := do(h, req(http.MethodDelete, ip, f.cookie, "")); w.Code != http.StatusNoContent {
		t.Fatalf("second delete = %d %s", w.Code, w.Body)
	}
	w = do(h, req(http.MethodGet, commentPath(e.task), e.aCookie, ""))
	if !strings.Contains(w.Body.String(), `"deleted":true`) || !strings.Contains(w.Body.String(), `"body":""`) {
		t.Fatalf("list after delete = %s", w.Body)
	}
	if w := do(h, req(http.MethodGet, ip+"/revisions", e.aCookie, "")); !strings.Contains(w.Body.String(), `"items":[]`) {
		t.Fatalf("revisions after delete = %s", w.Body)
	}
	problemOf(t, do(h, withIfMatch(http.MethodPatch, ip, e.aCookie, `{"body":"revive"}`, "3")), http.StatusConflict, collab.CodeCommentDeleted)
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE entity_type = 'task_comment' AND entity_id = $1
		AND action IN ('task_comment.create', 'task_comment.update', 'task_comment.delete')
		AND coalesce(before::text, '') NOT LIKE '%script%' AND coalesce(after::text, '') NOT LIKE '%script%' AND coalesce(after::text, '') NOT LIKE '%edited%'`, uuid.MustParse(c.ID)); n != 3 {
		t.Fatalf("audit rows without text = %d, want 3", n)
	}
}

func TestCollabNotificationsFollowsAndInbox(t *testing.T) {
	t.Parallel()
	e := newCollabEnv(t)
	f, h := e.f, e.h

	c := mustComment(t, postComment(h, e.task, e.aCookie, "ping "+mention(e.staffC)+" "+mention(e.staffA)))
	if got := e.kinds(t, e.staffC); len(got) != 1 || got[0] != collab.KindMentioned {
		t.Fatalf("mentioned person got %v", got)
	}
	if got := e.kinds(t, f.admin); len(got) != 1 || got[0] != collab.KindCommentAdded {
		t.Fatalf("creator (follower) got %v", got)
	}
	if got := e.kinds(t, e.staffA); len(got) != 0 {
		t.Fatalf("actor notified about own comment: %v", got)
	}
	if got := e.kinds(t, e.staffB); len(got) != 0 {
		t.Fatalf("outsider notified: %v", got)
	}

	box := inbox(t, h, e.cCookie, e.divA, "?filter=unread")
	if len(box.Items) != 1 || box.Items[0].Task == nil || box.Items[0].Latest.CommentID == nil || *box.Items[0].Latest.CommentID != c.ID {
		t.Fatalf("inbox = %+v", box)
	}
	n, etag := unreadCount(t, h, e.cCookie, e.divA)
	if n != 1 || etag == "" {
		t.Fatalf("unread = %d etag %q", n, etag)
	}
	r := req(http.MethodGet, inboxPath("/api/v1/me/notifications/unread-count", e.divA, ""), e.cCookie, "")
	r.Header.Set("If-None-Match", etag)
	if w := do(h, r); w.Code != http.StatusNotModified {
		t.Fatalf("If-None-Match = %d", w.Code)
	}
	if len(inbox(t, h, e.bCookie, e.divB, "").Items) != 0 {
		t.Fatal("other user's inbox shows notifications")
	}

	readBody := `{"subject_ids":["` + e.task.String() + `"]}`
	if w := do(h, req(http.MethodPost, "/api/v1/me/notifications/read", e.bCookie, readBody)); w.Code != http.StatusNoContent {
		t.Fatalf("mark read by other = %d", w.Code)
	}
	if n, _ := unreadCount(t, h, e.cCookie, e.divA); n != 1 {
		t.Fatal("another user marked my notifications read")
	}
	if w := do(h, req(http.MethodPost, "/api/v1/me/notifications/read", e.cCookie, readBody)); w.Code != http.StatusNoContent {
		t.Fatalf("mark read = %d", w.Code)
	}
	if n, _ := unreadCount(t, h, e.cCookie, e.divA); n != 0 {
		t.Fatal("mark read did not apply")
	}
	if len(inbox(t, h, e.cCookie, e.divA, "?filter=unread").Items) != 0 || len(inbox(t, h, e.cCookie, e.divA, "?filter=all").Items) != 1 {
		t.Fatal("unread filter")
	}

	w := do(h, req(http.MethodGet, "/api/v1/tasks/"+e.task.String()+"/follow", e.cCookie, ""))
	if !strings.Contains(w.Body.String(), `"following":true`) || !strings.Contains(w.Body.String(), `"reason":"mention"`) {
		t.Fatalf("follow state = %s", w.Body)
	}
	if w := do(h, req(http.MethodDelete, "/api/v1/tasks/"+e.task.String()+"/follow", e.cCookie, "")); !strings.Contains(w.Body.String(), `"following":false`) {
		t.Fatalf("unfollow = %s", w.Body)
	}
	mustComment(t, postComment(h, e.task, e.aCookie, "second"))
	if got := e.kinds(t, e.staffC); len(got) != 1 {
		t.Fatalf("muted follower got %v", got)
	}
	c3 := mustComment(t, postComment(h, e.task, e.aCookie, "third"))
	mustComment(t, do(h, withIfMatch(http.MethodPatch, commentPath(e.task)+"/"+c3.ID, e.aCookie,
		`{"body":"third `+mention(e.staffC)+`"}`, "1")))
	mustComment(t, do(h, withIfMatch(http.MethodPatch, commentPath(e.task)+"/"+c3.ID, e.aCookie,
		`{"body":"third again `+mention(e.staffC)+`"}`, "2")))
	if got := e.kinds(t, e.staffC); len(got) != 2 || got[1] != collab.KindMentioned {
		t.Fatalf("edit mention: %v", got)
	}

	if c, _, _ := bulk(t, h, f.cookie, e.divA, "read", "k-all-"+uuid.NewV7().String()); c != http.StatusOK {
		t.Fatalf("bulk read = %d", c)
	}
	if n, _ := unreadCount(t, h, f.cookie, e.divA); n != 0 {
		t.Fatal("bulk read left unread notifications")
	}

	f.db.Seed(t, f.tenant, func(tx pgx.Tx) error {
		_, err := tx.Exec(context.Background(), `DELETE FROM division_members WHERE user_id = $1`, e.staffC)
		return err
	})
	f.db.Seed(t, f.tenant, func(tx pgx.Tx) error {
		_, err := tx.Exec(context.Background(), `UPDATE notifications SET read_at = NULL WHERE recipient_id = $1`, e.staffC)
		return err
	})
	for _, r := range []*http.Request{
		req(http.MethodGet, inboxPath("/api/v1/me/notifications", e.divA, ""), e.cCookie, ""),
		req(http.MethodGet, inboxPath("/api/v1/me/notifications/unread-count", e.divA, ""), e.cCookie, ""),
		withIdemKey(req(http.MethodPost, inboxPath("/api/v1/me/notifications/bulk", e.divA, ""), e.cCookie, `{"action":"read"}`)),
	} {
		problemOf(t, do(h, r), http.StatusNotFound, httpx.CodeNotFound)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM notifications WHERE recipient_id = $1 AND read_at IS NULL`, e.staffC); n == 0 {
		t.Fatal("bulk read of an unreadable division marked notifications read")
	}
	mustComment(t, postComment(h, e.task, e.aCookie, "after revoke"))
	if got := e.kinds(t, e.staffC); len(got) != 2 {
		t.Fatalf("follower without access notified: %v", got)
	}
}

func TestCollabMentionCandidatesOnlyReaders(t *testing.T) {
	t.Parallel()
	e := newCollabEnv(t)
	h := e.h
	w := do(h, req(http.MethodGet, "/api/v1/tasks/"+e.task.String()+"/mention-candidates?q=u", e.aCookie, ""))
	if w.Code != http.StatusOK {
		t.Fatalf("candidates = %d %s", w.Code, w.Body)
	}
	body := w.Body.String()
	if strings.Contains(body, e.staffB.String()) || strings.Contains(body, "@example.test") || !strings.Contains(body, e.staffC.String()) {
		t.Fatalf("candidates = %s", body)
	}
	w = do(h, req(http.MethodGet, "/api/v1/tasks/"+e.task.String()+"/mention-candidates", e.aCookie, ""))
	if !strings.Contains(w.Body.String(), e.staffA.String()) || strings.Contains(w.Body.String(), e.staffC.String()) {
		t.Fatalf("initial candidates = %s", w.Body)
	}
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/tasks/"+e.task.String()+"/mention-candidates?q=%20", e.aCookie, "")), http.StatusBadRequest, httpx.CodeInvalidParameter)
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/tasks/"+e.task.String()+"/mention-candidates?limit=50", e.aCookie, "")), http.StatusBadRequest, httpx.CodeInvalidParameter)
}

func TestCollabNotifyIsTransactionalAndDeduplicated(t *testing.T) {
	t.Parallel()
	e := newCollabEnv(t)
	f := e.f
	ctx := context.Background()
	comment := uuid.NewV7()
	f.db.Seed(t, f.tenant, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `INSERT INTO task_comments (id, tenant_id, task_id, author_id, body) VALUES ($1, $2, $3, $4, 'x')`,
			comment, f.tenant, e.task, e.staffA)
		return err
	})
	actor := e.staffA
	ev := collab.Event{TenantID: f.tenant, Kind: collab.EventCommentAdded, TaskID: e.task, SourceID: comment, ActorID: &actor,
		UserIDs: []uuid.UUID{e.staffC}}
	errRollback := errors.New("rollback")
	err := db.InTenantTx(ctx, f.db.App, f.tenant, func(tx pgx.Tx) error {
		if err := (collab.Inline{}).Enqueue(ctx, tx, ev); err != nil {
			return err
		}
		return errRollback
	})
	if !errors.Is(err, errRollback) || f.countRows(t, f.tenant, `SELECT count(*) FROM notifications`) != 0 {
		t.Fatalf("rolled back mutation left notifications (err %v)", err)
	}
	for range 2 {
		if err := db.InTenantTx(ctx, f.db.App, f.tenant, func(tx pgx.Tx) error { return collab.FanOut(ctx, tx, ev) }); err != nil {
			t.Fatal(err)
		}
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM notifications WHERE source_id = $1`, comment); n != 2 {
		t.Fatalf("notifications after a repeated job = %d, want 2 (mention + creator)", n)
	}

	reg := jobs.NewRegistry()
	collab.Register(reg, collab.WorkerDeps{Pool: f.db.App})
	client, err := jobs.Start(ctx, f.db.App, reg, jobs.Options{})
	if err != nil {
		t.Fatal(err)
	}
	river := collab.River{Client: client}
	_ = db.InTenantTx(ctx, f.db.App, f.tenant, func(tx pgx.Tx) error {
		if err := river.Enqueue(ctx, tx, ev); err != nil {
			t.Fatal(err)
		}
		return errRollback
	})
	if n := countJobs(t, f); n != 0 {
		t.Fatalf("rolled back mutation left %d jobs", n)
	}
	for range 2 {
		if err := db.InTenantTx(ctx, f.db.App, f.tenant, func(tx pgx.Tx) error { return river.Enqueue(ctx, tx, ev) }); err != nil {
			t.Fatal(err)
		}
	}
	if n := countJobs(t, f); n != 1 {
		t.Fatalf("unique job inserted %d times", n)
	}
}

func countJobs(t *testing.T, f *fixture) int {
	t.Helper()
	var n int
	if err := f.db.Owner.QueryRow(context.Background(), `SELECT count(*) FROM river_job WHERE kind = 'collab_notify'`).Scan(&n); err != nil {
		t.Fatal(err)
	}
	return n
}

func TestCollabRLSForcesTenant(t *testing.T) {
	t.Parallel()
	e := newCollabEnv(t)
	f := e.f
	mustComment(t, postComment(e.h, e.task, e.aCookie, "hello "+mention(e.staffC)))
	ctx := context.Background()
	for _, table := range []string{"task_comments", "task_comment_mentions", "task_followers", "notifications", "kpi_checkin_feedback"} {
		var n int
		if err := f.db.App.QueryRow(ctx, `SELECT count(*) FROM `+table).Scan(&n); err != nil {
			t.Fatal(err)
		}
		if n != 0 {
			t.Fatalf("%s visible without app.tenant_id: %d rows", table, n)
		}
	}
	other := f.db.SeedTenant(t, "Other")
	err := db.InTenantTx(ctx, f.db.App, other, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `INSERT INTO notifications (tenant_id, recipient_id, kind, task_id, division_id, source_id) VALUES ($1, $2, 'mentioned', $3, $4, $5)`,
			f.tenant, e.staffC, e.task, e.divA, uuid.NewV7())
		return err
	})
	if err == nil {
		t.Fatal("WITH CHECK accepted a row of another tenant")
	}
}

func TestCollabTaskAndReviewNotifications(t *testing.T) {
	t.Parallel()
	e := newCollabEnv(t)
	f, h := e.f, e.h
	adminCookie := f.login(t, f.admin)
	path := "/api/v1/tasks/" + e.task.String()

	body := `{"assignee_ids":["` + e.staffA.String() + `","` + e.staffC.String() + `"],"reviewer_ids":["` + e.mgr.String() + `"]}`
	if w := do(h, withIfMatch(http.MethodPatch, path, adminCookie, body, "1")); w.Code != http.StatusOK {
		t.Fatalf("add PIC and reviewer = %d %s", w.Code, w.Body)
	}
	if got := e.kinds(t, e.staffC); len(got) != 1 || got[0] != collab.KindTaskAssigned {
		t.Fatalf("new PIC got %v", got)
	}
	if got := e.kinds(t, e.staffA); len(got) != 0 {
		t.Fatalf("existing PIC notified again: %v", got)
	}
	if got := e.kinds(t, e.mgr); len(got) != 1 || got[0] != collab.KindReviewerAssigned {
		t.Fatalf("new reviewer got %v", got)
	}
	if got := e.kinds(t, f.admin); len(got) != 0 {
		t.Fatalf("actor notified: %v", got)
	}

	review, _ := submitOK(t, h, e.task, e.aCookie)
	if got := e.kinds(t, e.mgr); len(got) != 2 || got[1] != collab.KindReviewRequested {
		t.Fatalf("reviewer after submit got %v", got)
	}
	if got := e.kinds(t, e.staffA); len(got) != 0 {
		t.Fatalf("submitter notified about own submit: %v", got)
	}

	if w := do(h, decideReq(review, e.mgrCookie, `{"decision":"request_revision","notes":"fix it"}`)); w.Code != http.StatusOK {
		t.Fatalf("decide = %d %s", w.Code, w.Body)
	}
	if got := e.kinds(t, e.staffA); len(got) != 1 || got[0] != collab.KindReviewRevisionRequested {
		t.Fatalf("submitter after decision got %v", got)
	}
	if got := e.kinds(t, e.staffC); len(got) != 2 || got[1] != collab.KindReviewRevisionRequested {
		t.Fatalf("co-PIC after decision got %v", got)
	}
	if got := e.kinds(t, e.mgr); len(got) != 2 {
		t.Fatalf("decider notified: %v", got)
	}
	if got := e.kinds(t, e.staffB); len(got) != 0 {
		t.Fatalf("outsider notified: %v", got)
	}
}
