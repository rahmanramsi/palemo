package server_test

import (
	"context"
	"encoding/json"
	"net/http"
	"slices"
	"strconv"
	"testing"
	"time"
	"uuid"

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/collab"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/platform/jobs"
	"github.com/palemo/palemo/v2/api/internal/server"
)

type stateGroupJSON struct {
	SubjectID   string `json:"subject_id"`
	ReceivedAt  string `json:"received_at"`
	UnreadCount int    `json:"unread_count"`
	TotalCount  int    `json:"total_count"`
	Task        *struct {
		Key    string `json:"key"`
		Status string `json:"status"`
	} `json:"task"`
	Latest struct {
		ID         string  `json:"id"`
		Read       bool    `json:"read"`
		ArchivedAt *string `json:"archived_at"`
		ReturnedAt *string `json:"returned_at"`
	} `json:"latest"`
}

type statePageJSON struct {
	Items      []stateGroupJSON `json:"items"`
	NextCursor *string          `json:"next_cursor"`
}

func statePage(t *testing.T, h http.Handler, cookie string, division uuid.UUID, query string) statePageJSON {
	t.Helper()
	w := do(h, req(http.MethodGet, inboxPath("/api/v1/me/notifications", division, query), cookie, ""))
	if w.Code != http.StatusOK {
		t.Fatalf("inbox %s = %d %s", query, w.Code, w.Body)
	}
	var out statePageJSON
	if err := json.Unmarshal(w.Body.Bytes(), &out); err != nil {
		t.Fatal(err)
	}
	return out
}

func (p statePageJSON) ids() []string {
	out := make([]string, 0, len(p.Items))
	for _, it := range p.Items {
		out = append(out, it.SubjectID)
	}
	return out
}

func (p statePageJSON) group(t *testing.T, subject uuid.UUID) stateGroupJSON {
	t.Helper()
	for _, it := range p.Items {
		if it.SubjectID == subject.String() {
			return it
		}
	}
	t.Fatalf("subject %s not in %v", subject, p.ids())
	return stateGroupJSON{}
}

func subjectsBody(ids ...uuid.UUID) string {
	b, _ := json.Marshal(map[string][]uuid.UUID{"subject_ids": ids})
	return string(b)
}

func inboxAction(h http.Handler, cookie, action string, division uuid.UUID, ids ...uuid.UUID) int {
	return do(h, req(http.MethodPost, inboxPath("/api/v1/me/notifications/"+action, division, ""), cookie, subjectsBody(ids...))).Code
}

func (e *collabEnv) notify(t *testing.T, recipient, task uuid.UUID, ago string, read bool) uuid.UUID {
	t.Helper()
	id := uuid.NewV7()
	e.f.exec(t, e.f.tenant, `INSERT INTO notifications (id, tenant_id, recipient_id, kind, task_id, division_id, source_id, actor_id, created_at, read_at)
		SELECT $1, t.tenant_id, $2, 'mentioned', t.id, t.division_id, $1, $5, now() - $3::interval, CASE WHEN $4 THEN now() END
		FROM tasks t WHERE t.id = $6`, id, recipient, ago, read, e.f.admin, task)
	return id
}

func activeArchived(t *testing.T, e *collabEnv, recipient, subject uuid.UUID) (active, archived int) {
	t.Helper()
	active = e.f.countRows(t, e.f.tenant, `SELECT count(*) FROM notifications WHERE recipient_id = $1 AND subject_id = $2 AND archived_at IS NULL`, recipient, subject)
	archived = e.f.countRows(t, e.f.tenant, `SELECT count(*) FROM notifications WHERE recipient_id = $1 AND subject_id = $2 AND archived_at IS NOT NULL`, recipient, subject)
	return active, archived
}

func TestInboxArchiveUnarchiveAndStates(t *testing.T) {
	t.Parallel()
	e := newCollabEnv(t)
	f, h := e.f, e.h
	f.exec(t, f.tenant, `DELETE FROM notifications`)
	other := e.standaloneTask(t, e.divA, &e.staffA)
	e.notify(t, e.staffC, e.task, "3 hours", true)
	latest := e.notify(t, e.staffC, e.task, "2 hours", false)
	e.notify(t, e.staffC, other, "1 hour", false)
	e.notify(t, e.staffA, e.task, "1 hour", false)

	if got := statePage(t, h, e.cCookie, e.divA, "").ids(); !slices.Equal(got, []string{other.String(), e.task.String()}) {
		t.Fatalf("active = %v", got)
	}
	if n, _ := unreadCount(t, h, e.cCookie, e.divA); n != 2 {
		t.Fatalf("unread before archive = %d", n)
	}
	if c := inboxAction(h, e.cCookie, "archive", e.divA, e.task); c != http.StatusNoContent {
		t.Fatalf("archive = %d", c)
	}
	if c := inboxAction(h, e.cCookie, "archive", e.divA, e.task); c != http.StatusNoContent {
		t.Fatalf("archive replay = %d", c)
	}
	if got := statePage(t, h, e.cCookie, e.divA, "").ids(); !slices.Equal(got, []string{other.String()}) {
		t.Fatalf("active after archive = %v", got)
	}
	arch := statePage(t, h, e.cCookie, e.divA, "?state=archived")
	g := arch.group(t, e.task)
	if len(arch.Items) != 1 || g.TotalCount != 2 || g.UnreadCount != 1 || g.Latest.ID != latest.String() || g.Latest.Read ||
		g.Latest.ArchivedAt == nil || g.Task == nil || g.Task.Status != "todo" {
		t.Fatalf("archived tab = %+v", arch.Items)
	}
	if n, _ := unreadCount(t, h, e.cCookie, e.divA); n != 1 {
		t.Fatalf("unread count with an archived unread subject = %d, want 1", n)
	}
	if a, _ := activeArchived(t, e, e.staffA, e.task); a != 1 {
		t.Fatalf("another recipient's notification archived: active = %d", a)
	}

	beforeReturn := time.Now().UTC()
	if c := inboxAction(h, e.cCookie, "unarchive", e.divA, e.task); c != http.StatusNoContent {
		t.Fatalf("unarchive = %d", c)
	}
	act := statePage(t, h, e.cCookie, e.divA, "")
	if got := act.ids(); !slices.Equal(got, []string{e.task.String(), other.String()}) {
		t.Fatalf("active after unarchive = %v (returned subject must be newest)", got)
	}
	g = act.group(t, e.task)
	received, err := time.Parse(time.RFC3339Nano, g.ReceivedAt)
	if err != nil || received.Before(beforeReturn.Add(-time.Second)) || g.Latest.ReturnedAt == nil || g.Latest.ArchivedAt != nil ||
		g.Latest.Read || g.UnreadCount != 1 || g.TotalCount != 2 {
		t.Fatalf("restored group = %+v (%v)", g, err)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM notifications WHERE recipient_id = $1 AND subject_id = $2 AND read_at IS NOT NULL`,
		e.staffC, e.task); n != 1 {
		t.Fatalf("read state not restored exactly: read = %d, want 1", n)
	}
	if len(statePage(t, h, e.cCookie, e.divA, "?state=archived").Items) != 0 {
		t.Fatal("archived tab not empty after unarchive")
	}

	if c := inboxAction(h, e.cCookie, "archive", e.divA, e.task); c != http.StatusNoContent {
		t.Fatalf("archive again = %d", c)
	}
	mustComment(t, postComment(h, e.task, e.aCookie, "back "+mention(e.staffC)))
	if got := statePage(t, h, e.cCookie, e.divA, "").ids(); !slices.Contains(got, e.task.String()) {
		t.Fatalf("new notification did not make the archived subject active: %v", got)
	}
	if got := statePage(t, h, e.cCookie, e.divA, "?state=archived").ids(); len(got) != 0 {
		t.Fatalf("subject with an active notification still in the archived tab: %v", got)
	}
	if g := statePage(t, h, e.cCookie, e.divA, "").group(t, e.task); g.TotalCount != 1 || g.UnreadCount != 1 {
		t.Fatalf("active group after a new notification = %+v", g)
	}
	if a, ar := activeArchived(t, e, e.staffC, e.task); a != 1 || ar != 2 {
		t.Fatalf("active/archived after new notification = %d/%d, want 1/2", a, ar)
	}
}

func TestInboxMarkUnreadOnlyLatest(t *testing.T) {
	t.Parallel()
	e := newCollabEnv(t)
	f, h := e.f, e.h
	f.exec(t, f.tenant, `DELETE FROM notifications`)
	e.notify(t, e.staffC, e.task, "3 hours", true)
	latest := e.notify(t, e.staffC, e.task, "2 hours", true)
	e.notify(t, e.staffA, e.task, "1 hour", true)
	if c := inboxAction(h, e.cCookie, "unread", e.divA, e.task, uuid.NewV7()); c != http.StatusNoContent {
		t.Fatalf("unread = %d", c)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM notifications WHERE recipient_id = $1 AND read_at IS NULL`, e.staffC); n != 1 {
		t.Fatalf("unread notifications = %d, want only the latest", n)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM notifications WHERE id = $1 AND read_at IS NULL`, latest); n != 1 {
		t.Fatal("latest notification is not the unread one")
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM notifications WHERE recipient_id = $1 AND read_at IS NULL`, e.staffA); n != 0 {
		t.Fatal("another recipient's notification became unread")
	}
	if n, _ := unreadCount(t, h, e.cCookie, e.divA); n != 1 {
		t.Fatalf("unread count = %d", n)
	}
	if c := inboxAction(h, e.cCookie, "read", e.divA, e.task); c != http.StatusNoContent {
		t.Fatalf("read = %d", c)
	}
	inboxAction(h, e.cCookie, "archive", e.divA, e.task)
	if c := inboxAction(h, e.cCookie, "unread", e.divA, e.task); c != http.StatusNoContent {
		t.Fatalf("unread in archive = %d", c)
	}
	g := statePage(t, h, e.cCookie, e.divA, "?state=archived").group(t, e.task)
	if g.Latest.Read || g.UnreadCount != 1 {
		t.Fatalf("archived group after unread = %+v", g)
	}
	if n, _ := unreadCount(t, h, e.cCookie, e.divA); n != 0 {
		t.Fatalf("archived unread counted: %d", n)
	}
}

func TestInboxActionsScopeAndInput(t *testing.T) {
	t.Parallel()
	e := newCollabEnv(t)
	f, h := e.f, e.h
	other := f.db.SeedTenant(t, "Other")
	foreign := f.seedDivision(t, other, "Foreign")
	e.notify(t, e.staffA, e.task, "1 hour", false)
	for _, d := range []uuid.UUID{e.divB, foreign, uuid.NewV7()} {
		for _, a := range []string{"unread", "archive", "unarchive"} {
			if c := inboxAction(h, e.aCookie, a, d, e.task); c != http.StatusNotFound {
				t.Errorf("%s in %s = %d, want 404", a, d, c)
			}
		}
		r := req(http.MethodPost, inboxPath("/api/v1/me/notifications/bulk", d, ""), e.aCookie, `{"action":"archive_all"}`)
		r.Header.Set("Idempotency-Key", "k-"+uuid.NewV7().String())
		problemOf(t, do(h, r), http.StatusNotFound, httpx.CodeNotFound)
		problemOf(t, do(h, req(http.MethodGet, inboxPath("/api/v1/me/notifications", d, "?state=archived"), e.aCookie, "")),
			http.StatusNotFound, httpx.CodeNotFound)
	}
	if a, _ := activeArchived(t, e, e.staffA, e.task); a != 1 {
		t.Fatal("out-of-scope actions changed notifications")
	}
	ids := make([]uuid.UUID, 101)
	for i := range ids {
		ids[i] = uuid.NewV7()
	}
	for name, body := range map[string]string{"empty": `{"subject_ids":[]}`, "too many": subjectsBody(ids...),
		"duplicate": subjectsBody(e.task, e.task)} {
		w := do(h, req(http.MethodPost, inboxPath("/api/v1/me/notifications/archive", e.divA, ""), e.aCookie, body))
		if w.Code != http.StatusBadRequest && w.Code != http.StatusUnprocessableEntity {
			t.Errorf("%s subject_ids = %d %s", name, w.Code, w.Body)
		}
	}
	problemOf(t, do(h, req(http.MethodGet, inboxPath("/api/v1/me/notifications", e.divA, "?state=snoozed"), e.aCookie, "")),
		http.StatusBadRequest, httpx.CodeInvalidParameter)
	r := req(http.MethodPost, inboxPath("/api/v1/me/notifications/bulk", e.divA, ""), e.aCookie, `{"action":"delete_all"}`)
	r.Header.Set("Idempotency-Key", "k-"+uuid.NewV7().String())
	if w := do(h, r); w.Code != http.StatusUnprocessableEntity && w.Code != http.StatusBadRequest {
		t.Fatalf("unknown bulk action = %d %s", w.Code, w.Body)
	}
	if w := do(h, req(http.MethodPost, inboxPath("/api/v1/me/notifications/bulk", e.divA, ""), e.aCookie, `{"action":"read"}`)); w.Code != http.StatusBadRequest {
		t.Fatalf("bulk without Idempotency-Key = %d %s", w.Code, w.Body)
	}
	if w := do(h, req(http.MethodGet, inboxPath("/api/v1/me/notifications", e.divA, "?state=archived&limit=1&cursor="+cursorOf(t, h, e)), e.aCookie, "")); w.Code != http.StatusBadRequest {
		t.Fatalf("active cursor reused for the archived tab = %d", w.Code)
	}
	if w := do(h, req(http.MethodPost, "/api/v1/me/notifications/archive?division_id="+e.divA.String(), "", subjectsBody(e.task))); w.Code != http.StatusUnauthorized {
		t.Fatalf("anonymous archive = %d", w.Code)
	}
}

func cursorOf(t *testing.T, h http.Handler, e *collabEnv) string {
	t.Helper()
	e.notify(t, e.staffA, e.standaloneTask(t, e.divA, &e.staffA), "2 hours", false)
	p := statePage(t, h, e.aCookie, e.divA, "?limit=1")
	if p.NextCursor == nil {
		t.Fatal("no next cursor")
	}
	return *p.NextCursor
}

func bulk(t *testing.T, h http.Handler, cookie string, division uuid.UUID, action, key string) (int, string, *string) {
	t.Helper()
	r := req(http.MethodPost, inboxPath("/api/v1/me/notifications/bulk", division, ""), cookie, `{"action":"`+action+`"}`)
	r.Header.Set("Idempotency-Key", key)
	w := do(h, r)
	var b struct {
		Status string  `json:"status"`
		JobID  *string `json:"job_id"`
	}
	if w.Code/100 == 2 {
		if err := json.Unmarshal(w.Body.Bytes(), &b); err != nil {
			t.Fatal(err)
		}
	}
	return w.Code, b.Status, b.JobID
}

func TestInboxBulkActionsInline(t *testing.T) {
	t.Parallel()
	e := newCollabEnv(t)
	f, h := e.f, e.h
	f.exec(t, f.tenant, `DELETE FROM notifications`)
	f.addMember(t, f.tenant, e.divB, e.staffC, "staff")
	readT, unreadT, doneT, rejT := e.task, e.standaloneTask(t, e.divA, &e.staffA), e.standaloneTask(t, e.divA, &e.staffA), e.standaloneTask(t, e.divA, &e.staffA)
	bTask := e.standaloneTask(t, e.divB, &e.staffB)
	f.exec(t, f.tenant, `UPDATE tasks SET status = 'done', completed_at = now() WHERE id = $1`, doneT)
	f.exec(t, f.tenant, `UPDATE tasks SET status = 'rejected' WHERE id = $1`, rejT)
	e.notify(t, e.staffC, readT, "4 hours", true)
	e.notify(t, e.staffC, unreadT, "3 hours", false)
	e.notify(t, e.staffC, doneT, "2 hours", false)
	e.notify(t, e.staffC, rejT, "1 hour", true)
	e.notify(t, e.staffC, bTask, "1 hour", false)
	e.notify(t, e.staffA, unreadT, "1 hour", false)
	f.exec(t, f.tenant, `INSERT INTO notifications (tenant_id, recipient_id, kind, source_id, division_id, digest_scope, overdue_count, review_count)
		VALUES ($1, $2, 'team_digest', $3, NULL, 'organization', 1, 0)`, f.tenant, e.mgr, uuid.NewV7())

	active := func() []string {
		ids := statePage(t, h, e.cCookie, e.divA, "").ids()
		slices.Sort(ids)
		return ids
	}
	sorted := func(ids ...uuid.UUID) []string {
		out := make([]string, 0, len(ids))
		for _, id := range ids {
			out = append(out, id.String())
		}
		slices.Sort(out)
		return out
	}
	if c := inboxAction(h, e.cCookie, "archive", e.divA, doneT, rejT); c != http.StatusNoContent {
		t.Fatalf("archive = %d", c)
	}
	if got := active(); !slices.Equal(got, sorted(readT, unreadT)) {
		t.Fatalf("after archive = %v", got)
	}
	if c, st, job := bulk(t, h, e.cCookie, e.divA, "read", "k-r-"+uuid.NewV7().String()); c != http.StatusOK || st != "done" || job != nil {
		t.Fatalf("read = %d %s %v", c, st, job)
	}
	if n, _ := unreadCount(t, h, e.cCookie, e.divA); n != 0 {
		t.Fatalf("unread after bulk read = %d", n)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM notifications WHERE recipient_id = $1 AND subject_id = $2 AND read_at IS NULL`, e.staffC, doneT); n != 1 {
		t.Fatal("bulk read changed an archived notification")
	}
	key := "k-all-" + uuid.NewV7().String()
	if c, _, _ := bulk(t, h, e.cCookie, e.divA, "archive_all", key); c != http.StatusOK {
		t.Fatalf("archive_all = %d", c)
	}
	if got := active(); len(got) != 0 {
		t.Fatalf("after archive_all = %v", got)
	}
	if got := statePage(t, h, e.cCookie, e.divB, "").ids(); !slices.Equal(got, []string{bTask.String()}) {
		t.Fatalf("bulk in A changed division B: %v", got)
	}
	if a, _ := activeArchived(t, e, e.staffA, unreadT); a != 1 {
		t.Fatal("bulk changed another recipient")
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM notifications WHERE recipient_id = $1 AND archived_at IS NULL`, e.mgr); n != 1 {
		t.Fatal("bulk changed another recipient's organization digest")
	}

	e.notify(t, e.staffC, readT, "0 seconds", false)
	if c, st, _ := bulk(t, h, e.cCookie, e.divA, "archive_all", key); c != http.StatusOK || st != "done" {
		t.Fatalf("replay = %d %s", c, st)
	}
	if got := active(); !slices.Equal(got, sorted(readT)) {
		t.Fatalf("idempotent replay ran the action again: active = %v", got)
	}
	if c, _, _ := bulk(t, h, e.cCookie, e.divA, "read", key); c != http.StatusUnprocessableEntity {
		t.Fatalf("same key with another action = %d, want 422", c)
	}

	f.exec(t, f.tenant, `INSERT INTO notifications (tenant_id, recipient_id, kind, source_id, division_id, digest_scope, overdue_count, review_count)
		VALUES ($1, $2, 'team_digest', $3, NULL, 'organization', 1, 0)`, f.tenant, e.mgr, uuid.NewV7())
	if c, _, _ := bulk(t, h, e.mgrCookie, e.divB, "archive_all", "k-org-"+uuid.NewV7().String()); c != http.StatusOK {
		t.Fatalf("manager archive_all = %d", c)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM notifications WHERE recipient_id = $1 AND archived_at IS NULL`, e.mgr); n != 0 {
		t.Fatalf("organization digests not archived: %d active", n)
	}
}

func TestInboxBulkOverOneBatchRunsAsJob(t *testing.T) {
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
	other := f.addUser(t, f.tenant, "other@example.test", "staff")
	f.addMember(t, f.tenant, div, user, "staff")
	cookie := f.login(t, user)
	subjects := 2*collab.BulkBatchSize + 7
	f.exec(t, f.tenant, `INSERT INTO tasks (id, tenant_id, division_id, title, assignee_id, created_by, number)
		SELECT gen_random_uuid(), $1, $2, 'T' || g, $3, $3, g FROM generate_series(1, $4::int) g`, f.tenant, div, user, subjects)
	f.exec(t, f.tenant, `INSERT INTO notifications (tenant_id, recipient_id, kind, task_id, division_id, source_id, created_at)
		SELECT t.tenant_id, r.id, 'task_assigned', t.id, t.division_id, gen_random_uuid(), now() - interval '1 minute'
		FROM tasks t CROSS JOIN unnest($2::uuid[]) AS r(id) WHERE t.division_id = $1`, div, []uuid.UUID{user, other})

	code, status, job := bulk(t, h, cookie, div, "archive_all", "k-job-"+uuid.NewV7().String())
	if code != http.StatusAccepted || status != "queued" || job == nil || *job == "" {
		t.Fatalf("bulk over one batch = %d %s %v", code, status, job)
	}
	jobID, err := strconv.ParseInt(*job, 10, 64)
	if err != nil {
		t.Fatal(err)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM notifications WHERE recipient_id = $1 AND archived_at IS NOT NULL`, user); n != 0 {
		t.Fatalf("queued bulk archived %d inline", n)
	}
	var raw []byte
	if err := f.db.Owner.QueryRow(ctx, `SELECT args FROM river_job WHERE id = $1 AND kind = 'collab_inbox_bulk'`, jobID).Scan(&raw); err != nil {
		t.Fatal(err)
	}
	var args collab.BulkArgs
	if err := json.Unmarshal(raw, &args); err != nil || args.UserID != user || args.DivisionID != div || args.TenantID != f.tenant ||
		args.Action != "archive_all" || args.Batch != collab.BulkBatchSize {
		t.Fatalf("job args = %+v (%v)", args, err)
	}
	if err := collab.RunBulk(ctx, f.db.App, args); err != nil {
		t.Fatal(err)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM notifications WHERE recipient_id = $1 AND archived_at IS NULL`, user); n != 0 {
		t.Fatalf("active after job = %d", n)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM notifications WHERE recipient_id = $1 AND archived_at IS NULL`, other); n != subjects {
		t.Fatalf("job touched another recipient: active = %d", n)
	}
	page := statePage(t, h, cookie, div, "?state=archived&limit=100")
	if len(page.Items) != 100 || page.NextCursor == nil {
		t.Fatalf("archived tab page = %d items", len(page.Items))
	}

	f.exec(t, f.tenant, `UPDATE notifications SET archived_at = NULL WHERE recipient_id = $1`, user)
	if code, _, _ := bulk(t, h, cookie, div, "read", "k-job-read-"+uuid.NewV7().String()); code != http.StatusAccepted {
		t.Fatalf("bulk read over one batch = %d", code)
	}
	if err := collab.RunBulk(ctx, f.db.App, collab.BulkArgs{TenantID: f.tenant, UserID: user, DivisionID: div, Action: "read",
		Cutoff: time.Now(), Batch: collab.BulkBatchSize}); err != nil {
		t.Fatal(err)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM notifications WHERE recipient_id = $1 AND read_at IS NULL`, user); n != 0 {
		t.Fatalf("unread after job = %d", n)
	}
}

func TestInboxPruneKeepsNewest2000Active(t *testing.T) {
	t.Parallel()
	e := newCollabEnv(t)
	f := e.f
	f.exec(t, f.tenant, `DELETE FROM notifications`)
	f.addMember(t, f.tenant, e.divB, e.staffC, "staff")
	taskB := e.standaloneTask(t, e.divB, &e.staffB)
	over := collab.MaxActivePerInbox + 5
	f.exec(t, f.tenant, `INSERT INTO notifications (tenant_id, recipient_id, kind, task_id, division_id, source_id, created_at, read_at)
		SELECT t.tenant_id, $2, 'mentioned', t.id, t.division_id, gen_random_uuid(), now() - (g || ' seconds')::interval,
		       CASE WHEN g % 2 = 0 THEN now() END
		FROM tasks t CROSS JOIN generate_series(1, $3::int) g WHERE t.id = $1`, e.task, e.staffC, over)
	f.exec(t, f.tenant, `INSERT INTO notifications (tenant_id, recipient_id, kind, task_id, division_id, source_id)
		SELECT t.tenant_id, $2, 'mentioned', t.id, t.division_id, gen_random_uuid() FROM tasks t CROSS JOIN generate_series(1, 10) WHERE t.id = $1`,
		taskB, e.staffC)
	n, err := collab.PruneInboxes(context.Background(), f.db.App)
	if err != nil || n != 5 {
		t.Fatalf("pruned %d (%v), want 5", n, err)
	}
	if a := f.countRows(t, f.tenant, `SELECT count(*) FROM notifications WHERE recipient_id = $1 AND division_id = $2 AND archived_at IS NULL`,
		e.staffC, e.divA); a != collab.MaxActivePerInbox {
		t.Fatalf("active in A = %d", a)
	}
	if k := f.countRows(t, f.tenant, `SELECT count(*) FROM notifications WHERE recipient_id = $1 AND archived_at IS NOT NULL
		AND created_at > (SELECT min(created_at) FROM notifications WHERE recipient_id = $1 AND archived_at IS NULL)`, e.staffC); k != 0 {
		t.Fatalf("pruning archived %d notifications newer than an active one", k)
	}
	if a := f.countRows(t, f.tenant, `SELECT count(*) FROM notifications WHERE recipient_id = $1 AND division_id = $2 AND archived_at IS NULL`,
		e.staffC, e.divB); a != 10 {
		t.Fatalf("division B pruned: %d", a)
	}
	if n, err := collab.PruneInboxes(context.Background(), f.db.App); err != nil || n != 0 {
		t.Fatalf("second prune = %d (%v)", n, err)
	}
}

func TestInboxRetentionUnchangedForArchived(t *testing.T) {
	t.Parallel()
	e := newCollabEnv(t)
	f := e.f
	f.exec(t, f.tenant, `DELETE FROM notifications`)
	add := func(ago string, read bool) uuid.UUID {
		id := e.notify(t, e.staffC, e.task, ago, read)
		f.exec(t, f.tenant, `UPDATE notifications SET archived_at = now() WHERE id = $1`, id)
		return id
	}
	readOld, unreadMid, unreadOld, readNew := add("91 days", true), add("100 days", false), add("181 days", false), add("10 days", true)
	if _, err := collab.PurgeExpired(context.Background(), f.db.App, time.Now()); err != nil {
		t.Fatal(err)
	}
	for id, want := range map[uuid.UUID]int{readOld: 0, unreadMid: 1, unreadOld: 0, readNew: 1} {
		if n := f.countRows(t, f.tenant, `SELECT count(*) FROM notifications WHERE id = $1`, id); n != want {
			t.Errorf("notification %s kept = %d, want %d", id, n, want)
		}
	}
}

func TestInboxCountEqualsListWithUnreadableAndArchived(t *testing.T) {
	t.Parallel()
	e := newCollabEnv(t)
	f, h := e.f, e.h
	f.exec(t, f.tenant, `DELETE FROM notifications`)
	gone, archived, kept := e.standaloneTask(t, e.divA, &e.staffA), e.standaloneTask(t, e.divA, &e.staffA), e.standaloneTask(t, e.divA, &e.staffA)
	e.notify(t, e.staffC, gone, "1 minute", false)
	e.notify(t, e.staffC, archived, "2 minutes", false)
	e.notify(t, e.staffC, kept, "3 minutes", false)
	e.notify(t, e.staffC, e.task, "4 minutes", true)
	f.exec(t, f.tenant, `UPDATE tasks SET deleted_at = now() WHERE id = $1`, gone)
	inboxAction(h, e.cCookie, "archive", e.divA, archived)
	inboxAction(h, e.cCookie, "archive", e.divA, gone)

	n, _ := unreadCount(t, h, e.cCookie, e.divA)
	unread := statePage(t, h, e.cCookie, e.divA, "?filter=unread")
	if n != 1 || len(unread.Items) != n || unread.Items[0].SubjectID != kept.String() {
		t.Fatalf("count %d, unread list %v", n, unread.ids())
	}
	if got := statePage(t, h, e.cCookie, e.divA, "").ids(); !slices.Equal(got, []string{kept.String(), e.task.String()}) {
		t.Fatalf("active list = %v", got)
	}
	if got := statePage(t, h, e.cCookie, e.divA, "?state=archived").ids(); !slices.Equal(got, []string{archived.String()}) {
		t.Fatalf("archived list = %v (unreadable task must be left out)", got)
	}

	f.exec(t, f.tenant, `INSERT INTO tasks (id, tenant_id, division_id, title, assignee_id, created_by, number, deleted_at)
		SELECT gen_random_uuid(), $1, $2, 'gone', $3, $3, 100000 + g, now() FROM generate_series(1, 150) g`, f.tenant, e.divA, e.staffA)
	f.exec(t, f.tenant, `INSERT INTO notifications (tenant_id, recipient_id, kind, task_id, division_id, source_id, created_at)
		SELECT t.tenant_id, $1, 'mentioned', t.id, t.division_id, gen_random_uuid(), now() FROM tasks t WHERE t.title = 'gone'`, e.staffC)
	n, _ = unreadCount(t, h, e.cCookie, e.divA)
	first := statePage(t, h, e.cCookie, e.divA, "?filter=unread&limit=1")
	if n != 1 || len(first.Items) != 1 || first.Items[0].SubjectID != kept.String() {
		t.Fatalf("with 150 newer unreadable groups: count %d, first page %v", n, first.ids())
	}
}
