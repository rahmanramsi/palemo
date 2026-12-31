package server_test

import (
	"context"
	"fmt"
	"net/http"
	"net/url"
	"slices"
	"testing"
	"uuid"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/palemo/palemo/api/internal/api/handlers"
	"github.com/palemo/palemo/api/internal/server"
)

type rangeWorld struct {
	*stWorld
	base string
	ids  map[string]uuid.UUID
}

func newRangeWorld(t *testing.T) *rangeWorld {
	t.Helper()
	w := &rangeWorld{stWorld: newSubtaskWorld(t), ids: map[string]uuid.UUID{}}
	w.base = "division_id=" + w.div.String() + "&range_from=2030-03-04&range_to=2030-04-14"
	for name, dates := range map[string]string{
		"spans":        `"start_date":"2030-01-01","due_date":"2030-12-31"`,
		"ends first":   `"start_date":"2030-02-01","due_date":"2030-03-04"`,
		"starts last":  `"start_date":"2030-04-14","due_date":"2030-05-01"`,
		"due only":     `"due_date":"2030-03-20"`,
		"before":       `"start_date":"2030-02-01","due_date":"2030-03-03"`,
		"after":        `"start_date":"2030-04-15","due_date":"2030-05-01"`,
		"due after":    `"due_date":"2030-04-15"`,
		"start only":   `"start_date":"2030-03-10"`,
		"done":         `"due_date":"2030-03-20"`,
		"archived":     `"due_date":"2030-03-20"`,
		"deleted":      `"due_date":"2030-03-20"`,
		"closed place": `"due_date":"2030-03-20","project_id":"` + w.alt.String() + `"`,
	} {
		w.ids[name] = stCreate(t, w.h, w.f.cookie, `{"division_id":"`+w.div.String()+`","title":"Range `+name+`",`+dates+`}`).ID
	}
	w.setStatus(t, w.ids["done"], "done")
	w.f.exec(t, w.f.tenant, `UPDATE tasks SET archived_at = now(), archived_by = $2, status = 'done', completed_at = now() WHERE id = $1`, w.ids["archived"], w.f.admin)
	deleteTaskOK(t, w.h, w.ids["deleted"], w.f.cookie)
	w.f.exec(t, w.f.tenant, `UPDATE projects SET status = 'cancelled' WHERE id = $1`, w.alt)
	w.ids["sub"] = stCreate(t, w.h, w.f.cookie, `{"division_id":"`+w.div.String()+`","parent_task_id":"`+w.parent.ID.String()+
		`","title":"Range sub","assignee_ids":["`+w.staff.String()+`"],"due_date":"2030-03-21"}`).ID
	w.ids["archived sub"] = stCreate(t, w.h, w.f.cookie, `{"division_id":"`+w.div.String()+`","parent_task_id":"`+w.parent.ID.String()+
		`","title":"Range archived sub","assignee_ids":["`+w.staff.String()+`"],"due_date":"2030-03-21"}`).ID
	w.f.exec(t, w.f.tenant, `UPDATE tasks SET archived_at = now(), archived_by = $2, archived_with_parent = true WHERE id = $1`, w.ids["archived sub"], w.f.admin)
	return w
}

func (w *rangeWorld) wantNames(t *testing.T, got []stTask, names ...string) {
	t.Helper()
	ids := stIDs(got)
	if len(got) != len(names) {
		t.Errorf("tasks = %d, want %d %v", len(got), len(names), names)
	}
	for _, n := range names {
		if !ids[w.ids[n]] {
			t.Errorf("%q is missing", n)
		}
	}
	for n, id := range w.ids {
		if ids[id] && !slices.Contains(names, n) {
			t.Errorf("%q is listed", n)
		}
	}
}

func TestTaskRangeListsOverlappingOpenTasks(t *testing.T) {
	t.Parallel()
	w := newRangeWorld(t)
	overlapping := []string{"spans", "ends first", "starts last", "due only"}
	for _, c := range []string{w.f.cookie, w.staffC} {
		w.wantNames(t, stListAll(t, w.h, c, w.base), overlapping...)
	}
	w.wantNames(t, stListAll(t, w.h, w.staffC, w.base+"&open=true&sort=due&no_project=true"), overlapping...)
	w.wantNames(t, stListAll(t, w.h, w.staffC, w.base+"&q=only"), "due only")
	w.wantNames(t, stListAll(t, w.h, w.staffC, "division_id="+w.div.String()+"&range_from=2030-03-20&range_to=2030-03-20"), "spans", "due only")

	var paged []stTask
	cursor := ""
	for range overlapping {
		p := stPage1(t, w.h, w.staffC, "/api/v1/tasks?"+w.base+"&limit=1"+cursor)
		paged = append(paged, p.Items...)
		if p.NextCursor == nil {
			break
		}
		cursor = "&cursor=" + url.QueryEscape(*p.NextCursor)
	}
	w.wantNames(t, paged, overlapping...)
	if len(paged) == 4 && (paged[0].ID != w.ids["ends first"] || paged[3].ID != w.ids["spans"]) {
		t.Error("the range is not ordered by due date")
	}
	first := stPage1(t, w.h, w.staffC, "/api/v1/tasks?"+w.base+"&limit=1")
	mustStatus(t, do(w.h, req(http.MethodGet, "/api/v1/tasks?division_id="+w.div.String()+"&range_from=2030-03-05&range_to=2030-04-14&limit=1&cursor="+
		url.QueryEscape(*first.NextCursor), w.staffC, "")), http.StatusBadRequest)
}

func TestTaskRangeSubtasksOnlyInOwnAssignedView(t *testing.T) {
	t.Parallel()
	w := newRangeWorld(t)
	mine := w.base + "&assignee_id=" + w.staff.String()
	w.wantNames(t, stListAll(t, w.h, w.staffC, mine))
	got := stListAll(t, w.h, w.staffC, mine+"&include_subtasks=true")
	w.wantNames(t, got, "sub")
	if len(got) == 1 && (got[0].Parent == nil || got[0].Parent.ID != w.parent.ID || got[0].Parent.Title != "Parent alpha") {
		t.Errorf("parent = %+v", got[0].Parent)
	}
	w.wantNames(t, stListAll(t, w.h, w.staffC, mine+"&include_subtasks=true&q=range"), "sub")
	w.f.exec(t, w.f.tenant, `INSERT INTO task_followers (tenant_id, task_id, user_id, reason) VALUES ($1, $2, $3, 'manual') ON CONFLICT DO NOTHING`,
		w.f.tenant, w.ids["sub"], w.staff)
	w.wantNames(t, stListAll(t, w.h, w.staffC, mine+"&include_subtasks=true&followed=true"), "sub")

	for _, query := range []string{w.base + "&include_subtasks=true", w.base + "&include_subtasks=true&assignee_id=" + w.f.admin.String(),
		"division_id=" + w.div.String() + "&include_subtasks=true&assignee_id=" + w.staff.String()} {
		wantProblemField(t, do(w.h, req(http.MethodGet, "/api/v1/tasks?"+query, w.staffC, "")), http.StatusBadRequest, "invalid_parameter", "include_subtasks")
	}
}

func TestTaskRangeLimitsAndScope(t *testing.T) {
	t.Parallel()
	w := newRangeWorld(t)
	div := "division_id=" + w.div.String()
	for _, query := range []string{
		div + "&range_from=2030-03-04", div + "&range_to=2030-03-04",
		div + "&range_from=2030-03-04&range_to=2030-03-03", div + "&range_from=2030-03-04&range_to=2030-04-15",
		w.base + "&overdue=true", w.base + "&due=week", w.base + "&sort=title", w.base + "&sort=board", w.base + "&sort=board&archived=true",
	} {
		wantProblemField(t, do(w.h, req(http.MethodGet, "/api/v1/tasks?"+query, w.staffC, "")), http.StatusBadRequest, "invalid_parameter", "range_from")
	}
	for _, query := range []string{w.base + "&parent_id=" + w.parent.ID.String(), div + "&range_from=x&range_to=y", w.base + "&limit=101"} {
		mustStatus(t, do(w.h, req(http.MethodGet, "/api/v1/tasks?"+query, w.staffC, "")), http.StatusBadRequest)
	}
	other := w.f.db.SeedTenant(t, "Other")
	foreign := w.f.loginIn(t, other, w.f.addUser(t, other, "foreign@example.test", "admin"))
	for _, cookie := range []string{w.outsiderC, foreign} {
		problemOf(t, do(w.h, req(http.MethodGet, "/api/v1/tasks?"+w.base, cookie, "")), http.StatusNotFound, "not_found")
	}
}

func TestTaskRangeDoesNotQueryPerTask(t *testing.T) {
	t.Parallel()
	w := newRangeWorld(t)
	tracer := &countingTracer{}
	cfg := w.f.db.App.Config()
	cfg.ConnConfig.Tracer = tracer
	pool, err := pgxpool.NewWithConfig(context.Background(), cfg)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	deps := w.f.deps()
	deps.Pool = pool
	h := w.f.handler(t, handlers.New(deps), server.Options{})
	path := "/api/v1/tasks?" + w.base + "&limit=100&include_subtasks=true&assignee_id=" + w.staff.String()
	count := func() int64 {
		mustStatus(t, do(h, req(http.MethodGet, path, w.staffC, "")), http.StatusOK)
		start := tracer.n.Load()
		mustStatus(t, do(h, req(http.MethodGet, path, w.staffC, "")), http.StatusOK)
		return tracer.n.Load() - start
	}
	few := count()
	for i := range 20 {
		parent := stCreate(t, w.h, w.f.cookie, fmt.Sprintf(`{"division_id":"%s","title":"Many %d"}`, w.div, i))
		stCreate(t, w.h, w.f.cookie, fmt.Sprintf(`{"division_id":"%s","title":"Many sub %d","parent_task_id":"%s","assignee_ids":["%s"],"due_date":"2030-03-22"}`,
			w.div, i, parent.ID, w.staff))
	}
	if many := count(); many != few || few == 0 {
		t.Errorf("%d queries for one task, %d for 21", few, many)
	}
}

func TestTaskSpanMovesInOneVersionStep(t *testing.T) {
	t.Parallel()
	w := newRangeWorld(t)
	x := stGet(t, w.h, w.f.cookie, w.ids["ends first"])
	const move = `{"start_date":"2030-02-05","due_date":"2030-03-08"}`
	after := stDecode(t, stPatch(w.h, w.f.cookie, x, move), http.StatusOK)
	if after.Version != x.Version+1 {
		t.Fatalf("version %d -> %d, want one step", x.Version, after.Version)
	}
	if n := w.f.countRows(t, w.f.tenant, `SELECT count(*) FROM audit_events WHERE entity_id = $1 AND action = 'task.update'
		AND after ->> 'start_date' = '2030-02-05' AND after ->> 'due_date' = '2030-03-08'`, x.ID); n != 1 {
		t.Errorf("the move was audited %d times", n)
	}
	problemOf(t, stPatch(w.h, w.f.cookie, x, move), http.StatusPreconditionFailed, "version_mismatch")
}
