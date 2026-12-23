package server_test

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"slices"
	"testing"
	"uuid"

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/server"
)

type reviewQueueTaskJSON struct {
	ID   string `json:"id"`
	Task struct {
		ID       string `json:"id"`
		Assignee *struct {
			ID string `json:"id"`
		} `json:"assignee"`
		Assignees []struct {
			ID        string `json:"id"`
			Name      string `json:"name"`
			IsPrimary bool   `json:"is_primary"`
		} `json:"assignees"`
	} `json:"task"`
}

func (r reviewQueueTaskJSON) picIDs() []string {
	out := make([]string, 0, len(r.Task.Assignees))
	for _, a := range r.Task.Assignees {
		out = append(out, a.ID)
	}
	return out
}

func decodeQueueItem(t *testing.T, w *httptest.ResponseRecorder) reviewQueueTaskJSON {
	t.Helper()
	if w.Code != http.StatusOK {
		t.Fatalf("review = %d %s", w.Code, w.Body)
	}
	var r reviewQueueTaskJSON
	if err := json.Unmarshal(w.Body.Bytes(), &r); err != nil {
		t.Fatal(err)
	}
	return r
}

func TestReviewQueueCarriesAllPICs(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	div := f.seedDivision(t, f.tenant, "Ops")
	s1 := f.addUser(t, f.tenant, "s1@example.test", "staff")
	s2 := f.addUser(t, f.tenant, "s2@example.test", "staff")
	s3 := f.addUser(t, f.tenant, "s3@example.test", "staff")
	sup := f.addUser(t, f.tenant, "sup@example.test", "supervisor")
	f.seedTeam(t, f.tenant, div, "Team", s1, s2, s3)
	f.seedSupervisor(t, f.tenant, div, sup, f.admin)
	supC := f.login(t, sup)
	cookies := map[uuid.UUID]string{s1: f.login(t, s1), s2: f.login(t, s2), s3: f.login(t, s3)}

	cases := [][]uuid.UUID{{s2, s1, s3}, {s1}, {s3, s2}}
	want := map[string][]string{}
	reviewOf := map[string]string{}
	for _, pics := range cases {
		tk := decodeTask(t, do(h, withIdemKey(req(http.MethodPost, "/api/v1/tasks", supC,
			`{"division_id":"`+div.String()+`","title":"Shared","assignee_ids":`+idList(pics...)+`}`))), http.StatusCreated)
		rv, _ := submitOK(t, h, uuid.MustParse(tk.ID), cookies[pics[0]])
		ids := make([]string, 0, len(pics))
		for _, p := range pics {
			ids = append(ids, p.String())
		}
		want[tk.ID] = ids
		reviewOf[tk.ID] = rv
	}

	check := func(what string, r reviewQueueTaskJSON) {
		t.Helper()
		exp, ok := want[r.Task.ID]
		if !ok {
			return
		}
		got := r.picIDs()
		if !slices.Equal(got, exp) || !r.Task.Assignees[0].IsPrimary || r.Task.Assignees[0].Name == "" ||
			r.Task.Assignee == nil || r.Task.Assignee.ID != exp[0] {
			t.Fatalf("%s: task %s assignees = %+v (assignee %+v), want %v", what, r.Task.ID, r.Task.Assignees, r.Task.Assignee, exp)
		}
		for _, a := range r.Task.Assignees[1:] {
			if a.IsPrimary {
				t.Fatalf("%s: secondary PIC marked primary: %+v", what, r.Task.Assignees)
			}
		}
	}

	w := do(h, req(http.MethodGet, "/api/v1/me/reviews?status=pending&division_id="+div.String(), supC, ""))
	if w.Code != http.StatusOK {
		t.Fatalf("queue = %d %s", w.Code, w.Body)
	}
	var page struct {
		Items []reviewQueueTaskJSON `json:"items"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &page); err != nil {
		t.Fatal(err)
	}
	if len(page.Items) != len(cases) {
		t.Fatalf("queue items = %d, want %d", len(page.Items), len(cases))
	}
	for _, it := range page.Items {
		check("queue", it)
	}

	for task, rv := range reviewOf {
		check("get review", decodeQueueItem(t, do(h, req(http.MethodGet, "/api/v1/reviews/"+rv, supC, ""))))
		submitter := cookies[uuid.MustParse(want[task][0])]
		check("update notes", decodeQueueItem(t, do(h, withIdemKey(req(http.MethodPost, "/api/v1/reviews/"+rv+"/notes", submitter,
			`{"submit_notes":"Ready"}`)))))
	}
}
