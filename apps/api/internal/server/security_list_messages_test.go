package server_test

import (
	"encoding/json/v2"
	"net/http"
	"testing"
	"uuid"
)

func TestReviewQueueUnreadAndTaskFacts(t *testing.T) {
	t.Parallel()
	e := newUndoEnv(t, nil)
	type row struct {
		Unread *bool `json:"unread"`
		Task   struct {
			Key      string `json:"key"`
			Priority string `json:"priority"`
		} `json:"task"`
	}
	queue := func(status string) row {
		t.Helper()
		w := do(e.h, req(http.MethodGet, "/api/v1/me/reviews?division_id="+e.div.String()+"&status="+status, e.supCookie, ""))
		mustStatus(t, w, http.StatusOK)
		var b struct {
			Items []row `json:"items"`
		}
		if err := json.Unmarshal(w.Body.Bytes(), &b); err != nil || len(b.Items) != 1 || b.Items[0].Unread == nil {
			t.Fatalf("queue = %v %s", err, w.Body)
		}
		return b.Items[0]
	}
	w := do(e.h, req(http.MethodGet, "/api/v1/tasks/"+e.s.task.String(), e.supCookie, ""))
	mustStatus(t, w, http.StatusOK)
	var detail struct {
		Key      string `json:"key"`
		Priority string `json:"priority"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &detail); err != nil {
		t.Fatal(err)
	}
	key := detail.Key
	r := queue("pending")
	if !*r.Unread || key == "" || r.Task.Key != key || r.Task.Priority != detail.Priority {
		t.Fatalf("pending row = %+v, task = %+v", r, detail)
	}
	e.decide(t, `{"decision":"request_revision","notes":"Check totals"}`)
	if r = queue("decided"); *r.Unread || r.Task.Key != key || r.Task.Priority != detail.Priority {
		t.Fatalf("decided row = %+v, task = %+v", r, detail)
	}
}

func TestCompactProjectAndPeopleCounts(t *testing.T) {
	t.Parallel()
	e := newUndoEnv(t, nil)
	f := e.f
	add := func(status string, parent *uuid.UUID, project *uuid.UUID, pic uuid.UUID) uuid.UUID {
		id := uuid.NewV7()
		f.exec(t, f.tenant, `INSERT INTO tasks (id, tenant_id, division_id, project_id, title, status, completed_at, assignee_id, created_by, number, parent_task_id)
			VALUES ($1, $2, $3, $4, 'T', $5::text, CASE WHEN $5::text = 'done' THEN now() END, $6, $7, (('x' || substr(md5(random()::text), 1, 13))::bit(52)::bigint + 1), $8)`,
			id, f.tenant, e.div, project, status, pic, f.admin, parent)
		return id
	}
	add("done", nil, &e.s.project, e.staff)
	add("rejected", nil, &e.s.project, e.staff)
	add("todo", &e.s.task, &e.s.project, e.staff)
	add("backlog", nil, nil, e.staff)
	other := f.seedDivision(t, f.tenant, "B")
	f.addMember(t, f.tenant, other, e.staff, "staff")
	f.exec(t, f.tenant, `INSERT INTO tasks (tenant_id, division_id, title, assignee_id, created_by, number) VALUES ($1, $2, 'Elsewhere', $3, $4, 9)`, f.tenant, other, e.staff, f.admin)

	var projects projListPage
	w := do(e.h, req(http.MethodGet, "/api/v1/projects?fields=compact&division_id="+e.div.String(), e.staffCookie, ""))
	mustStatus(t, w, http.StatusOK)
	if err := json.Unmarshal(w.Body.Bytes(), &projects); err != nil || len(projects.Items) != 1 {
		t.Fatalf("projects = %v %s", err, w.Body)
	}
	if p := projects.Items[0]; p["tasks_total"] != float64(2) || p["tasks_done"] != float64(1) {
		t.Errorf("project counts = %v of %v, want 1 of 2", p["tasks_done"], p["tasks_total"])
	}

	counts := func(query, cookie string) map[string]*int {
		t.Helper()
		w := do(e.h, req(http.MethodGet, "/api/v1/people"+query, cookie, ""))
		mustStatus(t, w, http.StatusOK)
		var b struct {
			Items []struct {
				ID   string `json:"id"`
				Open *int   `json:"open_task_count"`
			} `json:"items"`
		}
		if err := json.Unmarshal(w.Body.Bytes(), &b); err != nil {
			t.Fatal(err)
		}
		out := map[string]*int{}
		for _, p := range b.Items {
			out[p.ID] = p.Open
		}
		return out
	}
	in := "?division_id=" + e.div.String()
	got := counts(in, e.staffCookie)
	if n := got[e.staff.String()]; n == nil || *n != 2 {
		t.Errorf("open tasks of the PIC = %v, want 2", n)
	}
	if n := got[e.sup.String()]; n == nil || *n != 0 {
		t.Errorf("open tasks of the supervisor = %v, want 0", n)
	}
	for _, query := range []string{"", in + "&purpose=reviewer"} {
		for id, n := range counts(query, e.staffCookie) {
			if n != nil {
				t.Errorf("GET /people%s sends a count for %s", query, id)
			}
		}
	}
	outsider := f.addUser(t, f.tenant, "out@example.test", "staff")
	f.addMember(t, f.tenant, other, outsider, "staff")
	if got := counts(in, f.login(t, outsider)); len(got) != 0 {
		t.Errorf("a member of another division sees %v", got)
	}
}
