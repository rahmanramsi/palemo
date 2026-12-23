package server_test

import (
	"net/http"
	"net/http/httptest"
	"slices"
	"testing"
	"uuid"

	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/tasks"
)

type candidatePage struct {
	Items []map[string]any `json:"items"`
	Next  *string          `json:"next_cursor"`
}

func (e *memberEdit) candidates(t *testing.T, who, query string) candidatePage {
	t.Helper()
	return decodeJSON[candidatePage](t, do(e.h, req(http.MethodGet,
		"/api/v1/people?purpose=reviewer&division_id="+e.div.String()+query, e.cookies[who], "")), http.StatusOK)
}

func (p candidatePage) ids(t *testing.T) []string {
	t.Helper()
	out := make([]string, 0, len(p.Items))
	for _, it := range p.Items {
		id, ok := it["id"].(string)
		if !ok {
			t.Fatalf("candidate without id: %v", it)
		}
		out = append(out, id)
		for k := range it {
			if !slices.Contains([]string{"id", "name", "tenant_role"}, k) {
				t.Errorf("candidate exposes %s", k)
			}
		}
	}
	slices.Sort(out)
	return out
}

func TestCreateFormReviewerCandidatesEqualAcceptedPeople(t *testing.T) {
	t.Parallel()
	e := newMemberEdit(t)
	gone := e.addUser(t, e.tenant, "gone@example.test", "manager")
	e.exec(t, e.tenant, `UPDATE users SET deactivated_at = now() WHERE id = $1`, gone)
	parent, kpiParent := e.task(t, ""), e.task(t, "project_id = NULL, kpi_id = $2", e.kpi)
	forms := map[string]func(who, reviewers string) *httptest.ResponseRecorder{
		"standalone": func(who, r string) *httptest.ResponseRecorder { return e.create(who, "tasks", r) },
		"KPI": func(who, r string) *httptest.ResponseRecorder {
			return e.create(who, "tasks", `,"kpi_id":"`+e.kpi.String()+`"`+r)
		},
		"project": func(who, r string) *httptest.ResponseRecorder {
			return e.create(who, "tasks", `,"project_id":"`+e.project.String()+`"`+r)
		},
		"sub-task": func(who, r string) *httptest.ResponseRecorder {
			return e.create(who, "tasks", `,"parent_task_id":"`+parent.String()+`"`+r)
		},
		"KPI sub-task": func(who, r string) *httptest.ResponseRecorder {
			return e.create(who, "tasks", `,"parent_task_id":"`+kpiParent.String()+`"`+r)
		},
		"series": func(who, r string) *httptest.ResponseRecorder {
			return e.create(who, "recurring-series", dailySeries()+r)
		},
	}
	everyone := []uuid.UUID{e.member, e.pic, e.support, e.creator, e.sup, e.mgr, e.admin, e.outsider, e.foreign, gone}
	for _, who := range []string{"member", "sup", "mgr", "admin"} {
		listed := e.candidates(t, who, "&limit=50").ids(t)
		if len(listed) != 7 || !slices.Contains(listed, e.mgr.String()) {
			t.Fatalf("%s is offered %v", who, listed)
		}
		for name, create := range forms {
			accepted := []string{e.userID(who).String()}
			for _, u := range everyone {
				w := create(who, `,"reviewer_ids":`+idList(u))
				switch {
				case u == e.userID(who):
					problemOf(t, w, http.StatusUnprocessableEntity, tasks.CodeReviewerIsSelf)
				case w.Code == http.StatusCreated:
					accepted = append(accepted, u.String())
				default:
					problemOf(t, w, http.StatusUnprocessableEntity, tasks.CodeReviewerNotAllowed)
				}
			}
			slices.Sort(accepted)
			if !slices.Equal(listed, accepted) {
				t.Errorf("%s in %s: offered %v, accepted %v", who, name, listed, accepted)
			}
		}
	}
}

func TestReviewerCandidatesAreScopedBoundedAndSearchable(t *testing.T) {
	t.Parallel()
	e := newMemberEdit(t)
	for _, who := range hiddenFrom {
		if got := e.candidates(t, who, "&limit=50").ids(t); len(got) != 0 {
			t.Errorf("%s is offered %v", who, got)
		}
		if w := e.create(who, "tasks", `,"reviewer_ids":`+idList(e.mgr)); w.Code/100 != 4 {
			t.Errorf("%s created a task: %d", who, w.Code)
		}
	}
	for _, who := range []string{"member", "sup"} {
		if got := e.candidates(t, who, "&q=mgr").ids(t); !slices.Equal(got, []string{e.mgr.String()}) {
			t.Errorf("%s searching the manager = %v", who, got)
		}
		if got := e.candidates(t, who, "&q=out").ids(t); len(got) != 0 {
			t.Errorf("%s finds someone of another division: %v", who, got)
		}
		if p := e.candidates(t, who, "&limit=2"); len(p.Items) != 2 || p.Next == nil {
			t.Errorf("%s page of 2 = %d items", who, len(p.Items))
		}
	}
	if w := do(e.h, req(http.MethodGet, "/api/v1/people?purpose=reviewer", e.cookies["member"], "")); w.Code != http.StatusBadRequest {
		t.Errorf("candidates without a division = %d", w.Code)
	}
}

func TestCreatorWhoIsPICPicksAManagerExceptForSeries(t *testing.T) {
	t.Parallel()
	e := newMemberEdit(t)
	for _, who := range []string{"member", "sup"} {
		body := `,"assignee_ids":` + idList(e.userID(who)) + `,"reviewer_ids":` + idList(e.mgr)
		wantStatus(t, e.create(who, "tasks", body), http.StatusCreated)
		problemOf(t, e.create(who, "recurring-series", body+dailySeries()), http.StatusForbidden, authz.CodeForbidden)
	}
}
