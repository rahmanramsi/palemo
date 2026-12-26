package server_test

import (
	"context"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/audit"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
)

type feedPage struct {
	Items []struct {
		Kind    string    `json:"kind"`
		At      time.Time `json:"at"`
		Count   int       `json:"count"`
		Comment *struct {
			ID      string `json:"id"`
			Body    string `json:"body"`
			CanEdit bool   `json:"can_edit"`
		} `json:"comment"`
		Activity *struct {
			ID     string   `json:"id"`
			Action string   `json:"action"`
			Fields []string `json:"fields"`
		} `json:"activity"`
	} `json:"items"`
	NextCursor *string `json:"next_cursor"`
	CanComment bool    `json:"can_comment"`
}

func feedPath(task uuid.UUID) string { return "/api/v1/tasks/" + task.String() + "/feed" }

func (e *collabEnv) seedComment(t *testing.T, tenant, task, author uuid.UUID, body string, at time.Time) uuid.UUID {
	t.Helper()
	id := uuid.NewV7()
	e.f.db.Seed(t, tenant, func(tx pgx.Tx) error {
		_, err := tx.Exec(context.Background(), `INSERT INTO task_comments (id, tenant_id, task_id, author_id, body, created_at)
			VALUES ($1, $2, $3, $4, $5, $6)`, id, tenant, task, author, body, at)
		return err
	})
	return id
}

func (e *collabEnv) seedTaskEvent(t *testing.T, tenant, task, actor uuid.UUID, action, after string, at time.Time) uuid.UUID {
	t.Helper()
	id := uuid.NewV7()
	e.f.db.Seed(t, tenant, func(tx pgx.Tx) error {
		_, err := tx.Exec(context.Background(), `INSERT INTO audit_events (id, tenant_id, actor_type, actor_id, action, entity_type, entity_id, after, created_at)
			VALUES ($1, $2, 'user', $3, $4, $5, $6, $7::jsonb, $8)`, id, tenant, actor, action, audit.EntityTask, task, after, at)
		return err
	})
	return id
}

func TestTaskFeedReadRuleMatchesCommentsAndActivity(t *testing.T) {
	t.Parallel()
	e := newCollabEnv(t)
	f, h := e.f, e.h
	now := time.Now().UTC().Truncate(time.Microsecond)
	other := f.db.SeedTenant(t, "Other")
	otherAdmin := f.addUser(t, other, "admin@other.test", "admin")
	foreign := f.seedTaskWork(t, other, f.seedDivision(t, other, "Secret"), otherAdmin, &otherAdmin)
	e.seedComment(t, other, foreign.task, otherAdmin, "foreign secret", now)
	e.seedTaskEvent(t, other, foreign.task, otherAdmin, "task.update", `{"description_length": 4}`, now)
	e.seedComment(t, f.tenant, e.task, e.staffA, "division text", now)

	for name, r := range map[string]*http.Request{
		"other tenant":   req(http.MethodGet, feedPath(foreign.task), f.cookie, ""),
		"other division": req(http.MethodGet, feedPath(e.task), e.bCookie, ""),
		"unknown task":   req(http.MethodGet, feedPath(uuid.NewV7()), f.cookie, ""),
	} {
		w := do(h, r)
		if strings.Contains(w.Body.String(), "secret") || strings.Contains(w.Body.String(), "division text") {
			t.Errorf("%s: leaks text", name)
		}
		problemOf(t, w, http.StatusNotFound, httpx.CodeNotFound)
	}
	if w := do(h, req(http.MethodGet, feedPath(e.task), "", "")); w.Code != http.StatusUnauthorized {
		t.Errorf("anonymous = %d", w.Code)
	}
	for name, cookie := range map[string]string{"staff": e.aCookie, "colleague": e.cCookie, "manager": e.mgrCookie, "admin": f.cookie} {
		got := decodeJSON[feedPage](t, do(h, req(http.MethodGet, feedPath(e.task), cookie, "")), http.StatusOK)
		if len(got.Items) != 1 || got.Items[0].Comment == nil || got.Items[0].Comment.Body != "division text" || !got.CanComment {
			t.Errorf("%s: feed = %+v", name, got)
		}
		if got.Items[0].Comment.CanEdit != (name == "staff") {
			t.Errorf("%s: can_edit = %v", name, got.Items[0].Comment.CanEdit)
		}
	}
	project := f.seedTaskWork(t, f.tenant, e.divA, f.admin, nil)
	if got := decodeJSON[feedPage](t, do(h, req(http.MethodGet, feedPath(project.task), e.aCookie, "")), http.StatusOK); got.CanComment {
		t.Error("a reader outside the project team may comment")
	}
	f.db.Seed(t, f.tenant, func(tx pgx.Tx) error {
		_, err := tx.Exec(context.Background(), `UPDATE tasks SET deleted_at = now() WHERE id = $1`, e.task)
		return err
	})
	problemOf(t, do(h, req(http.MethodGet, feedPath(e.task), f.cookie, "")), http.StatusNotFound, httpx.CodeNotFound)
}

func TestTaskFeedPagesMatchTheSeparateLists(t *testing.T) {
	t.Parallel()
	e := newCollabEnv(t)
	f, h := e.f, e.h
	start := time.Now().UTC().Truncate(time.Microsecond).Add(-time.Hour)
	at := func(minute int) time.Time { return start.Add(time.Duration(minute) * time.Minute) }
	var want []string
	add := func(id uuid.UUID) { want = append(want, id.String()) }
	for i := range 7 {
		add(e.seedComment(t, f.tenant, e.task, e.staffA, "c"+strconv.Itoa(i), at(i*3)))
		add(e.seedTaskEvent(t, f.tenant, e.task, e.staffA, "task.update", `{"due_date": "2026-12-`+strconv.Itoa(10+i)+`"}`, at(i*3+1)))
		add(e.seedTaskEvent(t, f.tenant, e.task, e.staffC, "task.update", `{"title_length": 4}`, at(i*3+1)))
	}
	e.seedTaskEvent(t, f.tenant, e.standaloneTask(t, e.divA, nil), e.staffA, "task.update", `{"title_length": 9}`, at(5))

	var got []string
	var previous time.Time
	path := feedPath(e.task) + "?limit=4"
	for pages := 0; ; pages++ {
		if pages > 10 {
			t.Fatal("paging does not end")
		}
		page := decodeJSON[feedPage](t, do(h, req(http.MethodGet, path, e.aCookie, "")), http.StatusOK)
		if len(page.Items) > 4 {
			t.Fatalf("page holds %d items", len(page.Items))
		}
		for _, it := range page.Items {
			if !previous.IsZero() && it.At.After(previous) {
				t.Errorf("%v comes after %v", it.At, previous)
			}
			previous = it.At
			if it.Kind == "comment" {
				got = append(got, it.Comment.ID)
			} else {
				got = append(got, it.Activity.ID)
			}
		}
		if page.NextCursor == nil {
			break
		}
		path = feedPath(e.task) + "?limit=4&cursor=" + *page.NextCursor
	}
	slices.Sort(want)
	sorted := slices.Clone(got)
	slices.Sort(sorted)
	if !slices.Equal(sorted, want) {
		t.Fatalf("feed returned %d items, want each of %d exactly once", len(got), len(want))
	}
	next := decodeJSON[feedPage](t, do(h, req(http.MethodGet, feedPath(e.task)+"?limit=4", e.aCookie, "")), http.StatusOK).NextCursor
	second := e.standaloneTask(t, e.divA, nil)
	problemOf(t, do(h, req(http.MethodGet, feedPath(second)+"?cursor="+*next, e.aCookie, "")), http.StatusBadRequest, httpx.CodeInvalidCursor)
	for _, kind := range []string{"comment", "activity"} {
		path := feedPath(e.task) + "?limit=3&kind=" + kind
		seen := 0
		for next := path; next != ""; {
			page := decodeJSON[feedPage](t, do(h, req(http.MethodGet, next, e.aCookie, "")), http.StatusOK)
			next = ""
			for _, it := range page.Items {
				seen++
				if it.Kind != kind {
					t.Errorf("kind %s returned a %s", kind, it.Kind)
				}
			}
			if !page.CanComment {
				t.Errorf("kind %s hides can_comment", kind)
			}
			if page.NextCursor != nil {
				next = path + "&cursor=" + *page.NextCursor
			}
			if seen > len(want) {
				t.Fatalf("kind %s does not end", kind)
			}
		}
		if total := map[string]int{"comment": 7, "activity": 14}[kind]; seen != total {
			t.Errorf("kind %s returned %d items, want %d", kind, seen, total)
		}
	}
	problemOf(t, do(h, req(http.MethodGet, feedPath(e.task)+"?kind=comment&cursor="+*next, e.aCookie, "")), http.StatusBadRequest, httpx.CodeInvalidCursor)
	if w := do(h, req(http.MethodGet, feedPath(e.task)+"?kind=other", e.aCookie, "")); w.Code != http.StatusBadRequest {
		t.Errorf("unknown kind = %d", w.Code)
	}
	for _, limit := range []string{"0", "51"} {
		if w := do(h, req(http.MethodGet, feedPath(e.task)+"?limit="+limit, e.aCookie, "")); w.Code != http.StatusBadRequest {
			t.Errorf("limit %s = %d", limit, w.Code)
		}
	}
}

func TestTaskFeedLeavesOutReorderingButAuditKeepsIt(t *testing.T) {
	t.Parallel()
	e := newCollabEnv(t)
	f, h := e.f, e.h
	at := time.Now().UTC().Truncate(time.Microsecond).Add(-time.Hour)
	e.seedTaskEvent(t, f.tenant, e.task, e.staffA, "task.update", `{"title_length": 4}`, at)
	for i := range 10 {
		e.seedTaskEvent(t, f.tenant, e.task, e.staffA, "task.reorder", `{"board_rank": "a`+strconv.Itoa(i)+`"}`, at.Add(time.Duration(i+1)*time.Minute))
	}
	got := decodeJSON[feedPage](t, do(h, req(http.MethodGet, feedPath(e.task)+"?limit=1", e.aCookie, "")), http.StatusOK)
	if len(got.Items) != 1 || got.NextCursor != nil || !slices.Equal(got.Items[0].Activity.Fields, []string{"title_length"}) && !slices.Equal(got.Items[0].Activity.Fields, []string{"title"}) {
		t.Fatalf("feed = %+v", got)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE action = 'task.reorder' AND entity_id = $1`, e.task); n != 10 {
		t.Errorf("audit rows = %d, want 10", n)
	}
}

func TestTaskFeedCollapsesAutosavedDescriptionButAuditKeepsEachSave(t *testing.T) {
	t.Parallel()
	e := newCollabEnv(t)
	f, h := e.f, e.h
	path := "/api/v1/tasks/" + e.task.String()
	for i := range 6 {
		w := do(h, withIfMatch(http.MethodPatch, path, e.aCookie, `{"description":"Secret draft `+strconv.Itoa(i)+`"}`, strconv.Itoa(i+1)))
		if w.Code != http.StatusOK {
			t.Fatalf("save %d = %d %s", i, w.Code, w.Body)
		}
	}
	w := do(h, req(http.MethodGet, feedPath(e.task), e.cCookie, ""))
	if strings.Contains(w.Body.String(), "Secret draft") {
		t.Error("feed leaks the description")
	}
	got := decodeJSON[feedPage](t, w, http.StatusOK)
	if len(got.Items) != 1 || got.Items[0].Count != 6 || !slices.Equal(got.Items[0].Activity.Fields, []string{"description"}) {
		t.Fatalf("feed = %+v", got.Items)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE action = 'task.update' AND entity_id = $1`, e.task); n != 6 {
		t.Errorf("audit rows = %d, want 6", n)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM notifications`); n != 0 {
		t.Errorf("description saves sent %d notifications", n)
	}
}

func TestTaskFeedShowsEachSubmissionOnceWhileAuditKeepsBothEvents(t *testing.T) {
	t.Parallel()
	e := newCollabEnv(t)
	f, h := e.f, e.h
	path := "/api/v1/tasks/" + e.task.String()
	for _, step := range []struct{ path, body string }{
		{"/submit", `{"notes":"please check"}`},
		{"/move", `{"status":"in_progress"}`},
		{"/move", `{"status":"review"}`},
	} {
		if w := do(h, withIdemKey(req(http.MethodPost, path+step.path, e.aCookie, step.body))); w.Code != http.StatusOK && w.Code != http.StatusCreated {
			t.Fatalf("%s %s = %d %s", step.path, step.body, w.Code, w.Body)
		}
	}
	all := func(limit string) []string {
		var actions []string
		next := feedPath(e.task) + "?limit=" + limit
		for range 20 {
			page := decodeJSON[feedPage](t, do(h, req(http.MethodGet, next, e.aCookie, "")), http.StatusOK)
			for _, it := range page.Items {
				actions = append(actions, it.Activity.Action)
			}
			if page.NextCursor == nil {
				return actions
			}
			next = feedPath(e.task) + "?limit=" + limit + "&cursor=" + *page.NextCursor
		}
		t.Fatal("paging does not end")
		return nil
	}
	whole := all("50")
	submissions := 0
	for _, action := range whole {
		if action == "review.submit" {
			submissions++
		}
	}
	if submissions != 2 || slices.Contains(whole, "task.submit") {
		t.Fatalf("feed = %v, want each submission once", whole)
	}
	for _, limit := range []string{"1", "2", "3"} {
		if got := all(limit); !slices.Equal(got, whole) {
			t.Errorf("limit %s = %v, want %v", limit, got, whole)
		}
	}
	for _, action := range []string{"task.submit", "review.submit"} {
		if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE action = $1`, action); n != 2 {
			t.Errorf("%s audit rows = %d, want 2", action, n)
		}
	}
}
