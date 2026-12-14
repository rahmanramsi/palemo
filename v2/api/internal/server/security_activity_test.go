package server_test

import (
	"context"
	"net/http"
	"slices"
	"strings"
	"testing"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/audit"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/server"
)

// Project status who/when/why (F-before-060) and record activity
// (F-before-032) security tests (PLAN §7, lean): status_reason only with
// status cancelled (422), If-Match 428/412, role rights unchanged,
// cross-tenant 404; activity follows the record's read rule (other tenant /
// other division 404, every role that reads the record gets 200), never
// shows free text or other records' events.

type userRef struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

type projectStatusBody struct {
	Status          string   `json:"status"`
	StatusReason    *string  `json:"status_reason"`
	StatusChangedAt *string  `json:"status_changed_at"`
	StatusChangedBy *userRef `json:"status_changed_by"`
	CreatedByUser   *userRef `json:"created_by_user"`
}

func TestProjectStatusReason(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	div, divB := f.seedDivision(t, f.tenant, "Ops"), f.seedDivision(t, f.tenant, "Other")
	staff := f.addUser(t, f.tenant, "staff@example.test", "staff")
	staffB := f.addUser(t, f.tenant, "staffb@example.test", "staff")
	f.seedTeam(t, f.tenant, div, "Ops Team", staff)
	f.seedTeam(t, f.tenant, divB, "B Team", staffB)
	prj := f.seedProject(t, f.tenant, div, f.admin, "Launch")
	path := "/api/v1/projects/" + prj.String()

	// Read: never changed → nulls; creator resolved.
	got := decodeJSON[projectStatusBody](t, do(h, req(http.MethodGet, path, f.cookie, "")), http.StatusOK)
	if got.StatusChangedAt != nil || got.StatusChangedBy != nil || got.StatusReason != nil ||
		got.CreatedByUser == nil || got.CreatedByUser.ID != f.admin.String() || got.CreatedByUser.Name != "Admin" {
		t.Fatalf("initial project = %+v", got)
	}

	// 422: a reason without status cancelled (absent or another status).
	fieldCode(t, do(h, withIfMatch(http.MethodPatch, path, f.cookie, `{"status_reason":"x"}`, "1")), "status_reason", "not_allowed")
	fieldCode(t, do(h, withIfMatch(http.MethodPatch, path, f.cookie, `{"status":"active","status_reason":"x"}`, "1")), "status_reason", "not_allowed")
	fieldCode(t, do(h, withIfMatch(http.MethodPatch, path, f.cookie, `{"status":"cancelled","status_reason":"   "}`, "1")), "status_reason", "required")
	fieldCode(t, do(h, withIfMatch(http.MethodPatch, path, f.cookie, `{"status":"cancelled","status_reason":"`+strings.Repeat("x", 501)+`"}`, "1")), "status_reason", "too_long")
	// 428 / 412.
	if w := do(h, req(http.MethodPatch, path, f.cookie, `{"status":"cancelled","status_reason":"No budget"}`)); w.Code != http.StatusPreconditionRequired {
		t.Fatalf("missing If-Match = %d %s", w.Code, w.Body)
	}
	problemOf(t, do(h, withIfMatch(http.MethodPatch, path, f.cookie, `{"status":"cancelled","status_reason":"No budget"}`, "9")),
		http.StatusPreconditionFailed, httpx.CodeVersionMismatch)
	// Role rights unchanged: a division member who did not create it → 403;
	// another division's staff → 404; another tenant → 404.
	problemOf(t, do(h, withIfMatch(http.MethodPatch, path, f.login(t, staff), `{"status":"cancelled","status_reason":"x"}`, "1")),
		http.StatusForbidden, httpx.CodeForbidden)
	problemOf(t, do(h, withIfMatch(http.MethodPatch, path, f.login(t, staffB), `{"status":"cancelled","status_reason":"x"}`, "1")),
		http.StatusNotFound, httpx.CodeNotFound)
	other := f.db.SeedTenant(t, "Other")
	otherAdmin := f.addUser(t, other, "admin@other.test", "admin")
	otherPrj := f.seedProject(t, other, f.seedDivision(t, other, "X"), otherAdmin, "Secret")
	problemOf(t, do(h, withIfMatch(http.MethodPatch, "/api/v1/projects/"+otherPrj.String(), f.cookie, `{"status":"cancelled","status_reason":"x"}`, "1")),
		http.StatusNotFound, httpx.CodeNotFound)
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM projects WHERE version = 1 AND status = 'active'`); n != 1 {
		t.Fatalf("rejected requests changed the project")
	}

	// Cancel with a reason: trimmed, who/when recorded, audited.
	got = decodeJSON[projectStatusBody](t, do(h, withIfMatch(http.MethodPatch, path, f.cookie, `{"status":"cancelled","status_reason":"  No budget  "}`, "1")), http.StatusOK)
	if got.Status != "cancelled" || got.StatusReason == nil || *got.StatusReason != "No budget" || got.StatusChangedAt == nil ||
		got.StatusChangedBy == nil || got.StatusChangedBy.ID != f.admin.String() || got.StatusChangedBy.Name != "Admin" {
		t.Fatalf("cancelled project = %+v", got)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE action = 'project.update'
		AND after->>'status' = 'cancelled' AND after->>'status_reason' = 'No budget' AND before->'status_reason' = 'null'::jsonb`); n != 1 {
		t.Errorf("project.update audit lacks the reason (%d rows)", n)
	}
	// Reopen: reason cleared, who/when updated; list items carry the fields.
	got = decodeJSON[projectStatusBody](t, do(h, withIfMatch(http.MethodPatch, path, f.cookie, `{"status":"active"}`, "2")), http.StatusOK)
	if got.Status != "active" || got.StatusReason != nil || got.StatusChangedAt == nil || got.StatusChangedBy == nil {
		t.Fatalf("reopened project = %+v", got)
	}
	list := decodeJSON[struct {
		Items []projectStatusBody `json:"items"`
	}](t, do(h, req(http.MethodGet, "/api/v1/projects", f.cookie, "")), http.StatusOK)
	if len(list.Items) != 1 || list.Items[0].StatusChangedBy == nil || list.Items[0].CreatedByUser == nil {
		t.Fatalf("list items = %+v", list.Items)
	}
}

type activityPage struct {
	Items []struct {
		ID     string   `json:"id"`
		Actor  *userRef `json:"actor"`
		Action string   `json:"action"`
		Entity struct {
			Type string  `json:"type"`
			ID   string  `json:"id"`
			Name *string `json:"name"`
		} `json:"entity"`
		Fields  []string `json:"fields"`
		Changes []struct {
			Field  string `json:"field"`
			Before any    `json:"before"`
			After  any    `json:"after"`
		} `json:"changes"`
	} `json:"items"`
	NextCursor *string `json:"next_cursor"`
	PrevCursor *string `json:"prev_cursor"`
}

// Activity read rule: every role that reads the record gets 200, other
// division staff and another tenant 404; entries of children are included,
// unrelated records never, free text never.
func TestRecordActivityReadRule(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	div, divB := f.seedDivision(t, f.tenant, "Ops"), f.seedDivision(t, f.tenant, "Other")
	staff := f.addUser(t, f.tenant, "staff@example.test", "staff")
	staffB := f.addUser(t, f.tenant, "staffb@example.test", "staff")
	sup := f.addUser(t, f.tenant, "sup@example.test", "supervisor")
	mgr := f.addUser(t, f.tenant, "mgr@example.test", "manager")
	team := f.seedTeam(t, f.tenant, div, "Ops Team", staff)
	f.seedTeam(t, f.tenant, divB, "B Team", staffB)
	f.seedSupervisor(t, f.tenant, div, sup, f.admin)
	s := f.seedTaskWork(t, f.tenant, div, f.admin, &staff)
	sB := f.seedTaskWork(t, f.tenant, divB, f.admin, nil)
	deletedItem := uuid.NewV7()

	ev := func(action, typ string, id uuid.UUID, before, after audit.Fields) {
		f.recordAudit(t, f.tenant, f.admin, audit.Event{Action: action, EntityType: typ, EntityID: id, Before: before, After: after})
	}
	ev("task.update", audit.EntityTask, s.task, audit.Fields{"title": "Old secret title", "status": "todo", "version": 1},
		audit.Fields{"title": "New secret title", "status": "in_progress", "version": 2})
	ev("checklist_item.update", audit.EntityChecklistItem, s.item, audit.Fields{"done": false}, audit.Fields{"done": true})
	ev("checklist_item.create", audit.EntityChecklistItem, deletedItem, nil, audit.Fields{"task_id": s.task.String(), "title": "Gone", "done": false})
	ev("checklist_item.delete", audit.EntityChecklistItem, deletedItem, audit.Fields{"task_id": s.task.String(), "title": "Gone", "done": false}, nil)
	ev("kpi.update", audit.EntityKPI, s.kpi, audit.Fields{"actual": 1.0, "name": "K"}, audit.Fields{"actual": 5.0, "name": "K2"})
	ev("project.update", audit.EntityProject, s.project, audit.Fields{"status": "active", "description": "Secret desc"},
		audit.Fields{"status": "cancelled", "description": "Secret desc 2", "status_reason": "Secret reason"})
	ev("team.set_members", audit.EntityTeam, team, audit.Fields{"member_ids": []string{}}, audit.Fields{"member_ids": []string{staff.String()}})
	ev("division.update", audit.EntityDivision, div, audit.Fields{"vision_bytes": 1, "vision_sha256": "aa"}, audit.Fields{"vision_bytes": 2, "vision_sha256": "bb"})
	// Unrelated: another division's task, and another tenant's events.
	ev("task.update", audit.EntityTask, sB.task, audit.Fields{"status": "todo"}, audit.Fields{"status": "done"})
	other := f.db.SeedTenant(t, "Other")
	otherAdmin := f.addUser(t, other, "admin@other.test", "admin")
	oDiv := f.seedDivision(t, other, "X")
	oS := f.seedTaskWork(t, other, oDiv, otherAdmin, nil)

	paths := map[string]string{
		"task":      "/api/v1/tasks/" + s.task.String() + "/activity",
		"project":   "/api/v1/projects/" + s.project.String() + "/activity",
		"objective": "/api/v1/objectives/" + s.objective.String() + "/activity",
		"division":  "/api/v1/divisions/" + div.String() + "/activity",
	}
	readers := map[string]string{"admin": f.cookie, "manager": f.login(t, mgr), "supervisor": f.login(t, sup), "staff": f.login(t, staff)}
	for kind, p := range paths {
		for role, c := range readers {
			t.Run(kind+"/"+role, func(t *testing.T) {
				page := decodeJSON[activityPage](t, do(h, req(http.MethodGet, p, c, "")), http.StatusOK)
				if len(page.Items) == 0 {
					t.Fatalf("no activity for %s", kind)
				}
				for _, it := range page.Items {
					if it.Entity.ID == sB.task.String() {
						t.Errorf("activity shows another division's task")
					}
					for _, c := range it.Changes {
						if c.Field == "title" || c.Field == "description" || c.Field == "status_reason" || c.Field == "name" || c.Field == "vision" {
							t.Errorf("free-text value exposed: %+v", c)
						}
					}
				}
			})
		}
		problemOf(t, do(h, req(http.MethodGet, p, f.login(t, staffB), "")), http.StatusNotFound, httpx.CodeNotFound)
	}
	for _, p := range []string{
		"/api/v1/tasks/" + oS.task.String() + "/activity",
		"/api/v1/projects/" + oS.project.String() + "/activity",
		"/api/v1/objectives/" + oS.objective.String() + "/activity",
		"/api/v1/divisions/" + oDiv.String() + "/activity",
	} {
		problemOf(t, do(h, req(http.MethodGet, p, f.cookie, "")), http.StatusNotFound, httpx.CodeNotFound)
	}
	problemOf(t, do(h, req(http.MethodGet, paths["task"]+"?limit=51", f.cookie, "")), http.StatusBadRequest, httpx.CodeInvalidParameter)

	// Task: own event + checklist (incl. the deleted item) + nothing else.
	page := decodeJSON[activityPage](t, do(h, req(http.MethodGet, paths["task"], f.cookie, "")), http.StatusOK)
	var actions []string
	for _, it := range page.Items {
		actions = append(actions, it.Action+":"+it.Entity.ID)
		if it.Action == "task.update" {
			if !slices.Equal(it.Fields, []string{"status", "title"}) || len(it.Changes) != 1 || it.Changes[0].Field != "status" ||
				it.Changes[0].Before != "todo" || it.Changes[0].After != "in_progress" || it.Actor == nil || it.Actor.Name != "Admin" {
				t.Errorf("task.update entry = %+v", it)
			}
			if it.Entity.Name == nil || *it.Entity.Name != "Secret task" {
				t.Errorf("task entity name = %v", it.Entity.Name)
			}
		}
	}
	want := []string{"checklist_item.delete:" + deletedItem.String(), "checklist_item.create:" + deletedItem.String(),
		"checklist_item.update:" + s.item.String(), "task.update:" + s.task.String()}
	if !slices.Equal(actions, want) {
		t.Errorf("task activity = %v, want %v", actions, want)
	}
	// Paging: limit 1 walks the same entries, newest first, both cursors.
	p1 := decodeJSON[activityPage](t, do(h, req(http.MethodGet, paths["task"]+"?limit=1", f.cookie, "")), http.StatusOK)
	if len(p1.Items) != 1 || p1.NextCursor == nil || p1.PrevCursor != nil {
		t.Fatalf("first page = %+v", p1)
	}
	p2 := decodeJSON[activityPage](t, do(h, req(http.MethodGet, paths["task"]+"?limit=1&cursor="+*p1.NextCursor, f.cookie, "")), http.StatusOK)
	if len(p2.Items) != 1 || p2.Items[0].ID != page.Items[1].ID || p2.PrevCursor == nil {
		t.Fatalf("second page = %+v", p2)
	}
	// A cursor of one record does not page another record.
	problemOf(t, do(h, req(http.MethodGet, paths["project"]+"?cursor="+*p1.NextCursor, f.cookie, "")), http.StatusBadRequest, httpx.CodeInvalidCursor)

	// Objective includes its KPI's actual update (value shown, name not).
	page = decodeJSON[activityPage](t, do(h, req(http.MethodGet, paths["objective"], f.cookie, "")), http.StatusOK)
	if len(page.Items) != 1 || page.Items[0].Entity.Type != "kpi" || len(page.Items[0].Changes) != 1 ||
		page.Items[0].Changes[0].Field != "actual" || !slices.Equal(page.Items[0].Fields, []string{"actual", "name"}) {
		t.Errorf("objective activity = %+v", page.Items)
	}
	// Division: team members (ids) and vision by name only.
	page = decodeJSON[activityPage](t, do(h, req(http.MethodGet, paths["division"], f.cookie, "")), http.StatusOK)
	if len(page.Items) != 2 || page.Items[0].Action != "division.update" || !slices.Equal(page.Items[0].Fields, []string{"vision"}) ||
		len(page.Items[0].Changes) != 0 || page.Items[1].Action != "team.set_members" || len(page.Items[1].Changes) != 1 {
		t.Errorf("division activity = %+v", page.Items)
	}
	// Project: status value shown, description and reason by name only.
	page = decodeJSON[activityPage](t, do(h, req(http.MethodGet, paths["project"], f.cookie, "")), http.StatusOK)
	if len(page.Items) != 1 || !slices.Equal(page.Items[0].Fields, []string{"description", "status", "status_reason"}) ||
		len(page.Items[0].Changes) != 1 || page.Items[0].Changes[0].Field != "status" {
		t.Errorf("project activity = %+v", page.Items)
	}
	// No secret leaks in any body.
	for _, p := range paths {
		body := do(h, req(http.MethodGet, p, f.cookie, "")).Body.String()
		for _, leak := range []string{"Secret desc", "Secret reason", "secret title", "admin@example.test"} {
			if strings.Contains(body, leak) {
				t.Errorf("%s leaks %q", p, leak)
			}
		}
	}
	// The deleted task is gone from the view (404), like getTask.
	f.db.Seed(t, f.tenant, func(tx pgx.Tx) error {
		_, err := tx.Exec(context.Background(), `UPDATE tasks SET deleted_at = now() WHERE id = $1`, s.task)
		return err
	})
	problemOf(t, do(h, req(http.MethodGet, paths["task"], f.cookie, "")), http.StatusNotFound, httpx.CodeNotFound)
}

// Assignee-only read path and review child events: a task assignee outside
// the task's division reads the task activity (200) but not the project,
// objective or division (404); review.submit/review.decide entries appear
// with only the allowed value changes, and note text never appears.
func TestRecordActivityAssigneeAndReviews(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	div, divB := f.seedDivision(t, f.tenant, "Ops"), f.seedDivision(t, f.tenant, "Other")
	asg := f.addUser(t, f.tenant, "asg@example.test", "staff")
	f.seedTeam(t, f.tenant, divB, "B Team", asg)
	s := f.seedTaskWork(t, f.tenant, div, f.admin, &asg)
	review := uuid.NewV7()
	f.db.Seed(t, f.tenant, func(tx pgx.Tx) error {
		_, err := tx.Exec(context.Background(), `INSERT INTO reviews (id, tenant_id, task_id, division_id, submission_no, assignee_id,
			submitted_by, reviewer_pool, submit_notes, status, notes, decided_by, decided_at)
			VALUES ($1, $2, $3, $4, 1, $5, $5, 'division_supervisors', 'Secret submit note', 'revision_requested',
			'Secret review note', $6, now())`, review, f.tenant, s.task, div, asg, f.admin)
		return err
	})
	ev := func(action string, before, after audit.Fields) {
		f.recordAudit(t, f.tenant, f.admin, audit.Event{Action: action, EntityType: audit.EntityReview, EntityID: review, Before: before, After: after})
	}
	// submit_notes / notes as raw text are not what the service records
	// (it records *_length); they are here to prove the filter.
	ev("review.submit", nil, audit.Fields{"task_id": s.task.String(), "submission_no": 1, "status": "pending",
		"reviewer_pool": "designated", "assignee_id": asg.String(), "reviewer_count": 2,
		"submit_notes_length": 18, "submit_notes": "Secret submit note"})
	ev("review.decide", audit.Fields{"status": "pending", "decided_by": nil},
		audit.Fields{"status": "revision_requested", "decided_by": f.admin.String(), "decision": "revision_requested",
			"task_id": s.task.String(), "notes_length": 18, "notes": "Secret review note"})

	c := f.login(t, asg)
	taskPath := "/api/v1/tasks/" + s.task.String() + "/activity"
	w := do(h, req(http.MethodGet, taskPath, c, ""))
	page := decodeJSON[activityPage](t, w, http.StatusOK)
	for _, leak := range []string{"Secret submit note", "Secret review note"} {
		if strings.Contains(w.Body.String(), leak) {
			t.Errorf("task activity leaks %q", leak)
		}
	}
	allowed := map[string][]string{
		// task_id: shown with the task title since api-gaps-3 #6.
		"review.submit": {"assignee_id", "reviewer_count", "reviewer_pool", "status", "submission_no", "task_id"},
		"review.decide": {"decided_by", "decision", "status", "task_id"},
	}
	wantFields := map[string]string{"review.submit": "submit_notes", "review.decide": "notes"}
	seen := 0
	for _, it := range page.Items {
		want, ok := allowed[it.Action]
		if !ok {
			continue
		}
		seen++
		if it.Entity.Type != audit.EntityReview || it.Entity.ID != review.String() {
			t.Errorf("%s entity = %+v", it.Action, it.Entity)
		}
		var got []string
		for _, ch := range it.Changes {
			got = append(got, ch.Field)
		}
		slices.Sort(got)
		if !slices.Equal(got, want) {
			t.Errorf("%s changes = %v, want %v", it.Action, got, want)
		}
		if !slices.Contains(it.Fields, wantFields[it.Action]) || slices.Contains(it.Fields, wantFields[it.Action]+"_length") {
			t.Errorf("%s fields = %v", it.Action, it.Fields)
		}
	}
	if seen != 2 {
		t.Errorf("review entries = %d, want 2 (%+v)", seen, page.Items)
	}
	for _, p := range []string{
		"/api/v1/projects/" + s.project.String() + "/activity",
		"/api/v1/objectives/" + s.objective.String() + "/activity",
		"/api/v1/divisions/" + div.String() + "/activity",
	} {
		problemOf(t, do(h, req(http.MethodGet, p, c, "")), http.StatusNotFound, httpx.CodeNotFound)
	}
}
