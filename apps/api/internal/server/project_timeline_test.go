package server_test

import (
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"
	"uuid"

	"github.com/palemo/palemo/api/internal/api/gen"
	"github.com/palemo/palemo/api/internal/api/handlers"
	"github.com/palemo/palemo/api/internal/server"
)

type tlWorld struct {
	f               *fixture
	h               http.Handler
	div             uuid.UUID
	project         uuid.UUID
	ana, budi       uuid.UUID
	staffC, outside string
	names           map[uuid.UUID]string
}

func newTimelineWorld(t *testing.T) *tlWorld {
	t.Helper()
	f := newFixture(t)
	w := &tlWorld{f: f, h: f.handler(t, handlers.New(f.deps()), server.Options{}), names: map[uuid.UUID]string{}}
	w.div = f.seedDivision(t, f.tenant, "Work")
	other := f.seedDivision(t, f.tenant, "Elsewhere")
	w.ana, w.budi = f.addUser(t, f.tenant, "ana@example.test", "staff"), f.addUser(t, f.tenant, "budi@example.test", "staff")
	f.addMember(t, f.tenant, w.div, w.ana, "staff")
	f.addMember(t, f.tenant, w.div, w.budi, "staff")
	w.staffC = f.login(t, w.ana)
	outsider := f.addUser(t, f.tenant, "outsider@example.test", "staff")
	f.addMember(t, f.tenant, other, outsider, "staff")
	w.outside = f.login(t, outsider)
	w.project = f.seedProject(t, f.tenant, w.div, f.admin, "Plan")
	alt := f.seedProject(t, f.tenant, w.div, f.admin, "Other plan")
	ana, budi := `,"assignee_ids":["`+w.ana.String()+`"]`, `,"assignee_ids":["`+w.budi.String()+`"]`
	both := `,"assignee_ids":["` + w.ana.String() + `","` + w.budi.String() + `"]`
	w.add(t, w.project, "early", `,"start_date":"2030-01-05","due_date":"2030-01-20"`+ana)
	w.add(t, w.project, "spans", `,"start_date":"2030-01-01","due_date":"2030-12-31"`+both)
	w.add(t, w.project, "single", `,"due_date":"2030-05-10"`+budi)
	w.add(t, w.project, "doing", `,"status":"in_progress","due_date":"2030-05-11"`)
	w.add(t, w.project, "undated", ana)
	w.add(t, w.project, "startonly", `,"start_date":"2030-05-01"`)
	w.add(t, alt, "elsewhere", `,"due_date":"2030-05-10"`)
	archived := w.add(t, w.project, "archived", `,"due_date":"2030-05-10"`)
	f.exec(t, f.tenant, `UPDATE tasks SET archived_at = now(), archived_by = $2, status = 'done', completed_at = now() WHERE id = $1`, archived.ID, f.admin)
	return w
}

func (w *tlWorld) add(t *testing.T, project uuid.UUID, title, extra string) stTask {
	t.Helper()
	x := stCreate(t, w.h, w.f.cookie, `{"division_id":"`+w.div.String()+`","project_id":"`+project.String()+`","title":"`+title+`"`+extra+`}`)
	w.names[x.ID] = title
	return x
}

func (w *tlWorld) path(query string) string {
	return "/api/v1/projects/" + w.project.String() + "/timeline?" + query
}

func (w *tlWorld) get(t *testing.T, cookie, query string) gen.ProjectTimeline {
	t.Helper()
	return getJSON[gen.ProjectTimeline](t, w.h, cookie, w.path(query))
}

func (w *tlWorld) rows(tl gen.ProjectTimeline) string {
	out := make([]string, 0, len(tl.Rows))
	for _, r := range tl.Rows {
		out = append(out, fmt.Sprintf("%s/%d=%s", r.Group, r.Row, w.names[r.TaskId]))
	}
	slices.Sort(out)
	return strings.Join(out, " ")
}

func tlGroups(tl gen.ProjectTimeline) string {
	out := make([]string, 0, len(tl.Groups))
	for _, g := range tl.Groups {
		out = append(out, fmt.Sprintf("%s:%d", g.Key, g.Total))
	}
	return strings.Join(out, " ")
}

const tlQuarter = "from=2030-04-01&to=2030-06-30"

func TestTimelineRowsStayPutWhateverTheRange(t *testing.T) {
	t.Parallel()
	w := newTimelineWorld(t)
	tl := w.get(t, w.staffC, tlQuarter)
	if got := tlGroups(tl); got != "todo:3 in_progress:1" {
		t.Fatalf("groups = %q", got)
	}
	year := w.get(t, w.staffC, "from=2030-01-01&to=2030-12-31")
	if tlGroups(year) != tlGroups(tl) || len(year.Tasks) != 4 || len(tl.Tasks) != 3 {
		t.Fatalf("groups %q / %q, tasks %d / %d", tlGroups(year), tlGroups(tl), len(year.Tasks), len(tl.Tasks))
	}
	at := map[uuid.UUID]int32{}
	for _, r := range year.Rows {
		at[r.TaskId] = r.Row
	}
	for _, r := range tl.Rows {
		if at[r.TaskId] != r.Row {
			t.Errorf("%s is on row %d in the quarter and %d in the year", w.names[r.TaskId], r.Row, at[r.TaskId])
		}
	}
	if tl.UndatedTotal != 2 {
		t.Fatalf("undated_total = %d, want 2", tl.UndatedTotal)
	}
	first, _ := tl.FirstDate.Get()
	last, _ := tl.LastDate.Get()
	if first.String() != "2030-01-01" || last.String() != "2030-12-31" {
		t.Fatalf("dates = %s to %s", first, last)
	}
	undated := getJSON[gen.TaskList](t, w.h, w.staffC, "/api/v1/tasks?division_id="+w.div.String()+"&project_id="+w.project.String()+"&due=none&sort=board&archived=false")
	if len(undated.Items) != int(tl.UndatedTotal) {
		t.Fatalf("undated list = %d, want %d", len(undated.Items), tl.UndatedTotal)
	}
	var paged gen.ProjectTimeline
	cursor := ""
	for range 5 {
		p := w.get(t, w.staffC, tlQuarter+"&limit=1"+cursor)
		paged.Rows, paged.Tasks = append(paged.Rows, p.Rows...), append(paged.Tasks, p.Tasks...)
		next, err := p.NextCursor.Get()
		if err != nil {
			break
		}
		cursor = "&cursor=" + next
	}
	if w.rows(paged) != w.rows(tl) || len(paged.Tasks) != len(tl.Tasks) {
		t.Fatalf("pages = %q, want %q", w.rows(paged), w.rows(tl))
	}
	wantStatus(t, do(w.h, req(http.MethodGet, w.path("from=2030-04-02&to=2030-06-30"+cursor), w.staffC, "")), http.StatusBadRequest)
}

func TestTimelineGroupsByAssigneeAndFilters(t *testing.T) {
	t.Parallel()
	w := newTimelineWorld(t)
	tl := w.get(t, w.staffC, tlQuarter+"&group_by=assignee")
	ana, budi := w.ana.String(), w.budi.String()
	if got, want := tlGroups(tl), ana+":2 "+budi+":2 none:1"; got != want {
		t.Fatalf("groups = %q, want %q", got, want)
	}
	seen := map[string]int{}
	for _, r := range tl.Rows {
		seen[w.names[r.TaskId]]++
	}
	if seen["spans"] != 2 || seen["single"] != 1 || seen["doing"] != 1 || len(tl.Tasks) != 3 {
		t.Fatalf("rows = %v with %d tasks", seen, len(tl.Tasks))
	}
	for query, want := range map[string]string{
		"&assignee_id=" + budi:                  "todo:2",
		"&unassigned=true":                      "in_progress:1",
		"&status=in_progress":                   "in_progress:1",
		"&q=single":                             "todo:1",
		"&due=none":                             "",
		"&label_id=" + uuid.NewV7().String():    "",
		"&status=todo&assignee_id=" + ana + "&": "todo:2",
	} {
		if got := tlGroups(w.get(t, w.staffC, tlQuarter+query)); got != want {
			t.Errorf("%s: groups = %q, want %q", query, got, want)
		}
	}
	if n := w.get(t, w.staffC, tlQuarter+"&due=week").UndatedTotal; n != 0 {
		t.Errorf("undated_total with a due window = %d, want 0", n)
	}
	w.f.exec(t, w.f.tenant, `UPDATE projects SET status = 'cancelled' WHERE id = $1`, w.project)
	if got := len(w.get(t, w.staffC, tlQuarter).Tasks); got != 3 {
		t.Fatalf("tasks of a cancelled project = %d, want 3", got)
	}
}

func TestTimelineRejectsBadRangesAndStrangers(t *testing.T) {
	t.Parallel()
	w := newTimelineWorld(t)
	for _, q := range []string{"", "from=2030-01-01", "from=2030-02-01&to=2030-01-01", "from=2030-01-01&to=2031-02-05", tlQuarter + "&limit=101",
		tlQuarter + "&limit=0", tlQuarter + "&group_by=label", tlQuarter + "&cursor=abc", tlQuarter + "&unassigned=true&assignee_id=" + w.ana.String()} {
		wantStatus(t, do(w.h, req(http.MethodGet, w.path(q), w.staffC, "")), http.StatusBadRequest)
	}
	wantStatus(t, do(w.h, req(http.MethodGet, w.path("from=2030-01-01&to=2031-02-04"), w.staffC, "")), http.StatusOK)
	tenant := w.f.db.SeedTenant(t, "Other")
	theirs := w.f.loginIn(t, tenant, w.f.addUser(t, tenant, "admin@other.test", "admin"))
	for _, c := range []string{w.outside, theirs} {
		wantStatus(t, do(w.h, req(http.MethodGet, w.path(tlQuarter), c, "")), http.StatusNotFound)
	}
	wantStatus(t, do(w.h, req(http.MethodGet, "/api/v1/projects/"+uuid.NewV7().String()+"/timeline?"+tlQuarter, w.staffC, "")), http.StatusNotFound)
	w.f.exec(t, w.f.tenant, `UPDATE projects SET deleted_at = now() WHERE id = $1`, w.project)
	wantStatus(t, do(w.h, req(http.MethodGet, w.path(tlQuarter), w.staffC, "")), http.StatusNotFound)
}
