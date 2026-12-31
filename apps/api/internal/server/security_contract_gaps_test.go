package server_test

import (
	"context"
	"net/http"
	"strings"
	"testing"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/api/internal/api/handlers"
	"github.com/palemo/palemo/api/internal/audit"
	"github.com/palemo/palemo/api/internal/platform/httpx"
	"github.com/palemo/palemo/api/internal/server"
)

func TestListDivisionFilterNotFound(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	divA, divB := f.seedDivision(t, f.tenant, "Ops"), f.seedDivision(t, f.tenant, "Other")
	staff := f.addUser(t, f.tenant, "staff@example.test", "staff")
	f.seedTeam(t, f.tenant, divA, "Ops Team", staff)
	f.seedTaskWork(t, f.tenant, divA, f.admin, &staff)
	f.seedTaskWork(t, f.tenant, divB, f.admin, nil)
	other := f.db.SeedTenant(t, "Other")
	oDiv := f.seedDivision(t, other, "X")
	gone := f.seedDivision(t, f.tenant, "Gone")
	f.db.Seed(t, f.tenant, func(tx pgx.Tx) error {
		_, err := tx.Exec(context.Background(), `UPDATE divisions SET deleted_at = now() WHERE id = $1`, gone)
		return err
	})
	sc := f.login(t, staff)
	lists := []string{"/api/v1/tasks?division_id=", "/api/v1/tasks?overdue=true&division_id=", "/api/v1/kpis?division_id="}
	for _, l := range lists {
		for _, c := range []string{sc, f.cookie} {
			if w := do(h, req(http.MethodGet, l+divA.String(), c, "")); w.Code != http.StatusOK {
				t.Errorf("%s readable = %d %s", l, w.Code, w.Body)
			}
		}
		problemOf(t, do(h, req(http.MethodGet, l+divB.String(), sc, "")), http.StatusNotFound, httpx.CodeNotFound)
		for _, d := range []uuid.UUID{oDiv, uuid.NewV7(), gone} {
			problemOf(t, do(h, req(http.MethodGet, l+d.String(), f.cookie, "")), http.StatusNotFound, httpx.CodeNotFound)
		}
	}
	if ids := listIDs(t, do(h, req(http.MethodGet, "/api/v1/tasks?overdue=true&status=done&division_id="+divA.String(), sc, ""))); len(ids) != 0 {
		t.Errorf("overdue+done = %v", ids)
	}
}

type namedChange struct {
	Field      string  `json:"field"`
	Before     any     `json:"before"`
	After      any     `json:"after"`
	BeforeName *string `json:"before_name"`
	AfterName  *string `json:"after_name"`
}

type namedActivity struct {
	Items []struct {
		Action  string        `json:"action"`
		Changes []namedChange `json:"changes"`
	} `json:"items"`
}

func changeOf(t *testing.T, page namedActivity, action, field string) namedChange {
	t.Helper()
	for _, it := range page.Items {
		if it.Action != action {
			continue
		}
		for _, c := range it.Changes {
			if c.Field == field {
				return c
			}
		}
	}
	t.Fatalf("no %s change %s in %+v", action, field, page.Items)
	return namedChange{}
}

func strOf(p *string) string {
	if p == nil {
		return "<nil>"
	}
	return *p
}

func TestActivityRefNamesFollowReadRules(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	divA, divB := f.seedDivision(t, f.tenant, "Ops"), f.seedDivision(t, f.tenant, "Other")
	staff := f.addUser(t, f.tenant, "staff@example.test", "staff")
	staffB := f.addUser(t, f.tenant, "staffb@example.test", "staff")
	f.seedTeam(t, f.tenant, divA, "Ops Team", staff)
	f.seedTeam(t, f.tenant, divB, "B Team", staffB)
	a := f.seedTaskWork(t, f.tenant, divA, f.admin, &staff)
	b := f.seedTaskWork(t, f.tenant, divB, f.admin, nil)
	f.db.Seed(t, f.tenant, func(tx pgx.Tx) error {
		_, err := tx.Exec(context.Background(), `UPDATE kpis SET name = 'Hidden KPI' WHERE id = $1`, b.kpi)
		if err == nil {
			_, err = tx.Exec(context.Background(), `UPDATE projects SET name = 'Hidden project' WHERE id = $1`, b.project)
		}
		return err
	})
	missionB := f.seedMission(t, f.tenant, divB, 2, "Hidden mission text", false)
	missionA := f.seedMission(t, f.tenant, divA, 2, strings.Repeat("m", 300), false)
	deletedObj := f.seedObjective(t, f.tenant, divA, f.admin, currentYear(), "Deleted objective")
	f.db.Seed(t, f.tenant, func(tx pgx.Tx) error {
		_, err := tx.Exec(context.Background(), `UPDATE objectives SET deleted_at = now() WHERE id = $1`, deletedObj)
		return err
	})
	other := f.db.SeedTenant(t, "Other")
	otherAdmin := f.addUser(t, other, "admin@other.test", "admin")
	oS := f.seedTaskWork(t, other, f.seedDivision(t, other, "X"), otherAdmin, nil)

	ev := func(action, typ string, id uuid.UUID, before, after audit.Fields) {
		f.recordAudit(t, f.tenant, f.admin, audit.Event{Action: action, EntityType: typ, EntityID: id, Before: before, After: after})
	}
	ev("task.update", audit.EntityTask, a.task,
		audit.Fields{"assignee_id": staffB.String(), "kpi_id": b.kpi.String(), "project_id": oS.project.String()},
		audit.Fields{"assignee_id": otherAdmin.String(), "kpi_id": a.kpi.String(), "project_id": a.project.String()})
	ev("objective.update", audit.EntityObjective, a.objective,
		audit.Fields{"mission_id": missionB.String()}, audit.Fields{"mission_id": missionA.String()})
	ev("kpi.update", audit.EntityKPI, a.kpi,
		audit.Fields{"objective_id": deletedObj.String(), "pic_id": nil}, audit.Fields{"objective_id": a.objective.String(), "pic_id": staff.String()})

	taskPath := "/api/v1/tasks/" + a.task.String() + "/activity"
	objPath := "/api/v1/objectives/" + a.objective.String() + "/activity"
	for role, c := range map[string]string{"staff": f.login(t, staff), "admin": f.cookie} {
		t.Run(role, func(t *testing.T) {
			w := do(h, req(http.MethodGet, taskPath, c, ""))
			for _, leak := range []string{"Hidden project", "admin@other.test"} {
				if strings.Contains(w.Body.String(), leak) {
					t.Errorf("task activity leaks %q", leak)
				}
			}
			page := decodeJSON[namedActivity](t, w, http.StatusOK)
			if ch := changeOf(t, page, "task.update", "assignee_id"); ch.BeforeName == nil || ch.AfterName != nil {
				t.Errorf("assignee names = %s → %s", strOf(ch.BeforeName), strOf(ch.AfterName))
			}
			ch := changeOf(t, page, "task.update", "kpi_id")
			wantB := map[string]string{"staff": "<nil>", "admin": "Hidden KPI"}[role]
			if strOf(ch.BeforeName) != wantB || strOf(ch.AfterName) != "K" {
				t.Errorf("kpi names = %s → %s", strOf(ch.BeforeName), strOf(ch.AfterName))
			}
			if ch := changeOf(t, page, "task.update", "project_id"); ch.BeforeName != nil || strOf(ch.AfterName) != "P" {
				t.Errorf("project names = %s → %s", strOf(ch.BeforeName), strOf(ch.AfterName))
			}

			w = do(h, req(http.MethodGet, objPath, c, ""))
			if role == "staff" && strings.Contains(w.Body.String(), "Hidden mission text") {
				t.Errorf("objective activity leaks another division's mission")
			}
			page = decodeJSON[namedActivity](t, w, http.StatusOK)
			ch = changeOf(t, page, "objective.update", "mission_id")
			wantM := map[string]string{"staff": "<nil>", "admin": "Hidden mission text"}[role]
			if strOf(ch.BeforeName) != wantM || ch.AfterName == nil || len([]rune(*ch.AfterName)) != 200 {
				t.Errorf("mission names = %s → %q", strOf(ch.BeforeName), strOf(ch.AfterName))
			}
			ch = changeOf(t, page, "kpi.update", "objective_id")
			if ch.BeforeName != nil || strOf(ch.AfterName) != "O" {
				t.Errorf("objective names = %s → %s", strOf(ch.BeforeName), strOf(ch.AfterName))
			}
			if ch := changeOf(t, page, "kpi.update", "pic_id"); ch.BeforeName != nil || ch.AfterName == nil {
				t.Errorf("pic names = %s → %s", strOf(ch.BeforeName), strOf(ch.AfterName))
			}
		})
	}
	ev("task.update", audit.EntityTask, a.task, audit.Fields{"status": "todo"}, audit.Fields{"status": "done"})
	w := do(h, req(http.MethodGet, taskPath+"?limit=1", f.cookie, ""))
	if !strings.Contains(w.Body.String(), `"before_name":null`) || !strings.Contains(w.Body.String(), `"after_name":null`) {
		t.Errorf("status change lacks null names: %s", w.Body)
	}
}

func TestNullableFieldsAlwaysSent(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	div := f.seedDivision(t, f.tenant, "Ops")
	s := f.seedTaskWork(t, f.tenant, div, f.admin, nil)
	for _, path := range []string{"/api/v1/projects/" + s.project.String(), "/api/v1/projects?division_id=" + div.String()} {
		body := do(h, req(http.MethodGet, path, f.cookie, "")).Body.String()
		for _, k := range []string{`"status_reason":null`, `"status_changed_at":null`, `"status_changed_by":null`, `"created_by_user":{`} {
			if !strings.Contains(body, k) {
				t.Errorf("%s lacks %s: %s", path, k, body)
			}
		}
	}
	for _, path := range []string{"/api/v1/objectives/" + s.objective.String(), "/api/v1/objectives?division_id=" + div.String()} {
		if body := do(h, req(http.MethodGet, path, f.cookie, "")).Body.String(); !strings.Contains(body, `"created_by_user":`) {
			t.Errorf("%s lacks created_by_user: %s", path, body)
		}
	}
}

func TestObjectiveActivityVersionFollowsKpis(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	div := f.seedDivision(t, f.tenant, "Ops")
	obj := f.seedObjective(t, f.tenant, div, f.admin, currentYear(), "Grow")
	kpi := f.seedKPI(t, f.tenant, div, obj, f.admin, nil)
	type detail struct {
		Version         int   `json:"version"`
		ActivityVersion int64 `json:"activity_version"`
	}
	o := "/api/v1/objectives/" + obj.String()
	before := decodeJSON[detail](t, do(h, req(http.MethodGet, o, f.cookie, "")), http.StatusOK)
	if before.ActivityVersion < int64(before.Version)+1 {
		t.Fatalf("activity_version = %+v", before)
	}
	if w := do(h, withIfMatch(http.MethodPatch, "/api/v1/kpis/"+kpi.String(), f.cookie, `{"target":42}`, "1")); w.Code != http.StatusOK {
		t.Fatalf("kpi target = %d %s", w.Code, w.Body)
	}
	after := decodeJSON[detail](t, do(h, req(http.MethodGet, o, f.cookie, "")), http.StatusOK)
	if after.Version != before.Version || after.ActivityVersion <= before.ActivityVersion {
		t.Errorf("before %+v, after %+v: activity_version must move while version stays", before, after)
	}
}
