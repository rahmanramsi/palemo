package server_test

import (
	"encoding/json"
	"net/http"
	"net/url"
	"slices"
	"testing"
	"uuid"
)

type inboxPageJSON struct {
	Items []struct {
		SubjectID   string `json:"subject_id"`
		UnreadCount int    `json:"unread_count"`
		TotalCount  int    `json:"total_count"`
	} `json:"items"`
	NextCursor *string `json:"next_cursor"`
	PrevCursor *string `json:"prev_cursor"`
}

func inboxPage(t *testing.T, h http.Handler, cookie string, division uuid.UUID, query string) inboxPageJSON {
	t.Helper()
	w := do(h, req(http.MethodGet, inboxPath("/api/v1/me/notifications", division, query), cookie, ""))
	if w.Code != http.StatusOK {
		t.Fatalf("inbox %s = %d %s", query, w.Code, w.Body)
	}
	var out inboxPageJSON
	if err := json.Unmarshal(w.Body.Bytes(), &out); err != nil {
		t.Fatal(err)
	}
	return out
}

func TestNotificationInboxGroupsPageInLatestOrder(t *testing.T) {
	t.Parallel()
	e := newCollabEnv(t)
	f, h := e.f, e.h
	obj := f.seedObjective(t, f.tenant, e.divA, f.admin, 2027, "Grow")
	kpi := f.seedCheckinKPI(t, f.tenant, e.divA, obj, f.admin, &e.staffC)
	f.exec(t, f.tenant, `DELETE FROM notifications WHERE recipient_id = $1`, e.staffC)
	add := func(kind string, task, kpiID *uuid.UUID, division *uuid.UUID, scope *string, ago string, read bool) {
		f.exec(t, f.tenant, `INSERT INTO notifications (tenant_id, recipient_id, kind, task_id, kpi_id, division_id, digest_scope,
			overdue_count, review_count, source_id, actor_id, created_at, read_at)
			VALUES ($1, $2, $3, $4, $5, $6, $7, CASE WHEN $3 = 'team_digest' THEN 1 END, CASE WHEN $3 = 'team_digest' THEN 0 END,
			$8, CASE WHEN $3 = 'team_digest' THEN NULL ELSE $9::uuid END, now() - $10::interval, CASE WHEN $11 THEN now() END)`,
			f.tenant, e.staffC, kind, task, kpiID, division, scope, uuid.NewV7(), f.admin, ago, read)
	}
	org := "organization"
	add("comment_added", &e.task, nil, &e.divA, nil, "5 hours", true)
	add("comment_added", &e.task, nil, &e.divA, nil, "30 minutes", false)
	add("mentioned", &e.task, nil, &e.divA, nil, "20 minutes", false)
	add("kpi_feedback", nil, &kpi, &e.divA, nil, "10 minutes", true)
	add("team_digest", nil, nil, nil, &org, "1 hour", false)
	add("team_digest", nil, nil, nil, &org, "3 hours", true)

	type group struct {
		id            string
		unread, total int
	}
	walk := func(filter string) []group {
		var out []group
		var last inboxPageJSON
		cursor := ""
		for i := 0; i < 10; i++ {
			q := "?limit=1" + filter + cursor
			last = inboxPage(t, h, e.cCookie, e.divA, q)
			for _, it := range last.Items {
				out = append(out, group{it.SubjectID, it.UnreadCount, it.TotalCount})
			}
			if last.NextCursor == nil {
				break
			}
			cursor = "&cursor=" + url.QueryEscape(*last.NextCursor)
		}
		var back []group
		for i := 0; i < 10 && last.PrevCursor != nil; i++ {
			last = inboxPage(t, h, e.cCookie, e.divA, "?limit=1"+filter+"&cursor="+url.QueryEscape(*last.PrevCursor))
			for _, it := range last.Items {
				back = append([]group{{it.SubjectID, it.UnreadCount, it.TotalCount}}, back...)
			}
		}
		if len(out) > 0 && !slices.Equal(back, out[:len(out)-1]) {
			t.Fatalf("backward pages %s = %v, want %v", filter, back, out[:len(out)-1])
		}
		return out
	}
	taskG, kpiG, orgG := group{e.task.String(), 2, 3}, group{kpi.String(), 0, 1}, group{f.tenant.String(), 1, 2}
	if got, want := walk(""), []group{kpiG, taskG, orgG}; !slices.Equal(got, want) {
		t.Fatalf("all = %v, want %v", got, want)
	}
	if got, want := walk("&filter=unread"), []group{taskG, orgG}; !slices.Equal(got, want) {
		t.Fatalf("unread = %v, want %v", got, want)
	}
}
