package server_test

import (
	"context"
	"net/http"
	"strings"
	"testing"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/audit"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/server"
)

// Contract gaps (thr_4hyaunfgyy), lean security tests: an unreadable,
// unknown or other-tenant ?division_id= on GET /tasks and GET /kpis is 404;
// activity id changes carry names only for records the caller may read;
// workspace tab titles follow each record's read rule and are never stored;
// nullable "always sent" fields are sent as null; objective
// activity_version moves with KPI-only changes.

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
		// Readable division: 200 (staff and admin).
		for _, c := range []string{sc, f.cookie} {
			if w := do(h, req(http.MethodGet, l+divA.String(), c, "")); w.Code != http.StatusOK {
				t.Errorf("%s readable = %d %s", l, w.Code, w.Body)
			}
		}
		// Another division for staff, another tenant / unknown / deleted for admin: 404.
		problemOf(t, do(h, req(http.MethodGet, l+divB.String(), sc, "")), http.StatusNotFound, httpx.CodeNotFound)
		for _, d := range []uuid.UUID{oDiv, uuid.NewV7(), gone} {
			problemOf(t, do(h, req(http.MethodGet, l+d.String(), f.cookie, "")), http.StatusNotFound, httpx.CodeNotFound)
		}
		// Contradictory filters on a readable division stay an empty 200.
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
	deletedObj := f.seedObjective(t, f.tenant, divA, f.admin, 2026, "Deleted objective")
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
			// Users: tenant-wide display names; another tenant's user → null.
			if ch := changeOf(t, page, "task.update", "assignee_id"); ch.BeforeName == nil || ch.AfterName != nil {
				t.Errorf("assignee names = %s → %s", strOf(ch.BeforeName), strOf(ch.AfterName))
			}
			// KPI of another division: name only for a caller who reads it.
			ch := changeOf(t, page, "task.update", "kpi_id")
			wantB := map[string]string{"staff": "<nil>", "admin": "Hidden KPI"}[role]
			if strOf(ch.BeforeName) != wantB || strOf(ch.AfterName) != "K" {
				t.Errorf("kpi names = %s → %s", strOf(ch.BeforeName), strOf(ch.AfterName))
			}
			// Another tenant's project is never named.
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
			// Deleted objective → null; null id → null; user → name.
			ch = changeOf(t, page, "kpi.update", "objective_id")
			if ch.BeforeName != nil || strOf(ch.AfterName) != "O" {
				t.Errorf("objective names = %s → %s", strOf(ch.BeforeName), strOf(ch.AfterName))
			}
			if ch := changeOf(t, page, "kpi.update", "pic_id"); ch.BeforeName != nil || ch.AfterName == nil {
				t.Errorf("pic names = %s → %s", strOf(ch.BeforeName), strOf(ch.AfterName))
			}
		})
	}
	// Non-id fields always carry both keys as null.
	ev("task.update", audit.EntityTask, a.task, audit.Fields{"status": "todo"}, audit.Fields{"status": "done"})
	w := do(h, req(http.MethodGet, taskPath+"?limit=1", f.cookie, ""))
	if !strings.Contains(w.Body.String(), `"before_name":null`) || !strings.Contains(w.Body.String(), `"after_name":null`) {
		t.Errorf("status change lacks null names: %s", w.Body)
	}
}

type wtTitles struct {
	Titles map[string]*string `json:"titles"`
}

func TestWorkspaceTabTitlesFollowReadRules(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	divA, divB := f.seedDivision(t, f.tenant, "Ops"), f.seedDivision(t, f.tenant, "Hidden division")
	staff := f.addUser(t, f.tenant, "staff@example.test", "staff")
	teamA := f.seedTeam(t, f.tenant, divA, "Ops Team", staff)
	a := f.seedTaskWork(t, f.tenant, divA, f.admin, nil)
	b := f.seedTaskWork(t, f.tenant, divB, f.admin, nil)        // unreadable for staff
	bMine := f.seedTaskWork(t, f.tenant, divB, f.admin, &staff) // readable as assignee only
	kShared, kHidden, kGone := uuid.NewV7(), uuid.NewV7(), uuid.NewV7()
	reviewA, reviewB := uuid.NewV7(), uuid.NewV7()
	f.db.Seed(t, f.tenant, func(tx pgx.Tx) error {
		ctx := context.Background()
		for _, st := range []struct {
			sql  string
			args []any
		}{
			{`UPDATE tasks SET title = 'My task in B' WHERE id = $1`, []any{bMine.task}},
			{`UPDATE kpis SET name = 'My KPI in B', pic_id = $2 WHERE id = $1`, []any{bMine.kpi, staff}},
			{`UPDATE projects SET name = 'Hidden project' WHERE id = $1`, []any{b.project}},
			{`INSERT INTO knowledge_items (id, tenant_id, division_id, author_id, kind, title, body_markdown)
				VALUES ($1, $3, $4, $5, 'guide', 'Shared guide', ''), ($2, $3, $4, $5, 'guide', 'Hidden guide', ''),
				       ($6, $3, $7, $5, 'guide', 'Deleted guide', '')`,
				[]any{kShared, kHidden, f.tenant, divB, f.admin, kGone, divA}},
			{`UPDATE knowledge_items SET deleted_at = now() WHERE id = $1`, []any{kGone}},
			{`INSERT INTO knowledge_shares (tenant_id, item_id, team_id) VALUES ($1, $2, $3)`, []any{f.tenant, kShared, teamA}},
			{`INSERT INTO reviews (id, tenant_id, task_id, division_id, submission_no, assignee_id, submitted_by, reviewer_pool, status)
				VALUES ($1, $3, $4, $5, 1, $7, $7, 'managers', 'pending'), ($2, $3, $6, $8, 1, $7, $7, 'managers', 'pending')`,
				[]any{reviewA, reviewB, f.tenant, a.task, divA, b.task, f.admin, divB}},
		} {
			if _, err := tx.Exec(ctx, st.sql, st.args...); err != nil {
				return err
			}
		}
		return nil
	})
	other := f.db.SeedTenant(t, "Other")
	oS := f.seedTaskWork(t, other, f.seedDivision(t, other, "X"), f.addUser(t, other, "admin@other.test", "admin"), nil)

	type tab struct {
		route, params, want string
	}
	p := func(k string, id uuid.UUID) string { return `{"` + k + `":"` + id.String() + `"}` }
	tabs := map[uuid.UUID]tab{}
	add := func(route, params, want string) { tabs[uuid.NewV7()] = tab{route, params, want} }
	add("/_app/objectives/$objectiveId/", p("objectiveId", a.objective), "O")
	add("/_app/objectives/$objectiveId/kpis/$kpiId/edit", `{"objectiveId":"`+a.objective.String()+`","kpiId":"`+a.kpi.String()+`"}`, "K")
	add("/_app/projects/$projectId", p("projectId", b.project), "<nil>")
	add("/_app/tasks/$taskId", p("taskId", bMine.task), "My task in B")
	add("/_app/knowledge/$id/", p("id", kShared), "Shared guide")
	add("/_app/knowledge/$id/edit", p("id", kHidden), "<nil>")
	add("/_app/reviews/$reviewId", p("reviewId", reviewA), "Secret task")
	add("/_app/org/divisions/$divisionId/", p("divisionId", divB), "<nil>")
	// Still 8 tabs max: deleted and other-tenant records are checked in a second state.
	var parts []string
	for id, tb := range tabs {
		parts = append(parts, wtTab(id, tb.route, tb.params, `{}`))
	}
	sc := f.login(t, staff)
	w := do(h, withIfMatch(http.MethodPut, wtPath, sc, wtState("null", parts...), "0"))
	put := decodeJSON[wtTitles](t, w, http.StatusOK)
	got := decodeJSON[wtTitles](t, do(h, req(http.MethodGet, wtPath, sc, "")), http.StatusOK)
	for _, body := range []wtTitles{put, got} {
		if len(body.Titles) != len(tabs) {
			t.Fatalf("titles = %v", body.Titles)
		}
		for id, tb := range tabs {
			if g := strOf(body.Titles[id.String()]); g != tb.want {
				t.Errorf("%s title = %q, want %q", tb.route, g, tb.want)
			}
		}
	}
	for _, leak := range []string{"Hidden project", "Hidden guide", "Hidden division"} {
		if strings.Contains(w.Body.String(), leak) {
			t.Errorf("tabs leak %q", leak)
		}
	}
	// WT-7: titles are never stored.
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM user_workspace_tabs WHERE state::text LIKE '%Shared guide%' OR state::text LIKE '%titles%'`); n != 0 {
		t.Errorf("titles stored (%d rows)", n)
	}

	// Deleted, other-tenant and unreadable-review records, plus a route without a record → null.
	ids := []uuid.UUID{uuid.NewV7(), uuid.NewV7(), uuid.NewV7(), uuid.NewV7(), uuid.NewV7()}
	body := wtState("null",
		wtTab(ids[0], "/_app/knowledge/$id/", p("id", kGone), `{}`),
		wtTab(ids[1], "/_app/tasks/$taskId", p("taskId", oS.task), `{}`),
		wtTab(ids[2], "/_app/reviews/$reviewId", p("reviewId", reviewB), `{}`),
		wtTab(ids[3], "/_app/my-work", `{}`, `{}`),
		wtTab(ids[4], "/_app/objectives/$objectiveId/", p("objectiveId", oS.objective), `{}`),
		wtTab(uuid.NewV7(), "/_app/objectives/$objectiveId/kpis/$kpiId/edit",
			`{"objectiveId":"`+bMine.objective.String()+`","kpiId":"`+bMine.kpi.String()+`"}`, `{}`))
	w = do(h, withIfMatch(http.MethodPut, wtPath, sc, body, "1"))
	res := decodeJSON[wtTitles](t, w, http.StatusOK)
	// The KPI's PIC reads it outside its division (like getKpi).
	if !strings.Contains(w.Body.String(), `"My KPI in B"`) {
		t.Errorf("PIC's KPI tab has no title: %s", w.Body)
	}
	for _, id := range ids {
		if v, ok := res.Titles[id.String()]; !ok || v != nil {
			t.Errorf("tab %s title = %v (present %v), want null", id, strOf(v), ok)
		}
	}
	if strings.Contains(w.Body.String(), "Secret task") || strings.Contains(w.Body.String(), "Deleted guide") {
		t.Errorf("tabs leak a hidden title: %s", w.Body)
	}
	// The admin reads the review and the division.
	ac := f.cookie
	w = do(h, withIfMatch(http.MethodPut, wtPath, ac, wtState("null",
		wtTab(ids[2], "/_app/reviews/$reviewId", p("reviewId", reviewB), `{}`),
		wtTab(ids[0], "/_app/org/divisions/$divisionId/", p("divisionId", divB), `{}`)), "0"))
	res = decodeJSON[wtTitles](t, w, http.StatusOK)
	if strOf(res.Titles[ids[2].String()]) != "Secret task" || strOf(res.Titles[ids[0].String()]) != "Hidden division" {
		t.Errorf("admin titles = %v", res.Titles)
	}
}

func TestNullableFieldsAlwaysSent(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	div := f.seedDivision(t, f.tenant, "Ops")
	s := f.seedTaskWork(t, f.tenant, div, f.admin, nil)
	for _, path := range []string{"/api/v1/projects/" + s.project.String(), "/api/v1/projects"} {
		body := do(h, req(http.MethodGet, path, f.cookie, "")).Body.String()
		for _, k := range []string{`"status_reason":null`, `"status_changed_at":null`, `"status_changed_by":null`, `"created_by_user":{`} {
			if !strings.Contains(body, k) {
				t.Errorf("%s lacks %s: %s", path, k, body)
			}
		}
	}
	for _, path := range []string{"/api/v1/objectives/" + s.objective.String(), "/api/v1/objectives"} {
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
	obj := f.seedObjective(t, f.tenant, div, f.admin, 2026, "Grow")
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
	if w := do(h, withIfMatch(http.MethodPatch, "/api/v1/kpis/"+kpi.String(), f.cookie, `{"actual":42}`, "1")); w.Code != http.StatusOK {
		t.Fatalf("kpi actual = %d %s", w.Code, w.Body)
	}
	after := decodeJSON[detail](t, do(h, req(http.MethodGet, o, f.cookie, "")), http.StatusOK)
	if after.Version != before.Version || after.ActivityVersion <= before.ActivityVersion {
		t.Errorf("before %+v, after %+v: activity_version must move while version stays", before, after)
	}
}
