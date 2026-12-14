package server_test

import (
	"context"
	"encoding/json/v2"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/server"
)

// Owner decision 2026-12-13 #4 (knowledge links) security tests: cross-tenant
// 404, the knowledge read rule in related_knowledge / template links (parity
// with GET /knowledge/{id}), assignee rights limited to their own task, the
// per-target cap, the audit, and template links copied to new projects.

func (f *fixture) seedKnowledge(t *testing.T, tenant, division, author uuid.UUID, title string) uuid.UUID {
	t.Helper()
	id := uuid.NewV7()
	f.db.Seed(t, tenant, func(tx pgx.Tx) error {
		_, err := tx.Exec(context.Background(), `INSERT INTO knowledge_items (id, tenant_id, division_id, author_id, kind, title)
			VALUES ($1, $2, $3, $4, 'guide', $5)`, id, tenant, division, author, title)
		return err
	})
	return id
}

func (f *fixture) shareKnowledge(t *testing.T, tenant, item uuid.UUID, division, team *uuid.UUID) {
	t.Helper()
	f.db.Seed(t, tenant, func(tx pgx.Tx) error {
		_, err := tx.Exec(context.Background(), `INSERT INTO knowledge_shares (tenant_id, item_id, division_id, team_id) VALUES ($1, $2, $3, $4)`,
			tenant, item, division, team)
		return err
	})
}

func (f *fixture) exec(t *testing.T, tenant uuid.UUID, sql string, args ...any) {
	t.Helper()
	f.db.Seed(t, tenant, func(tx pgx.Tx) error {
		_, err := tx.Exec(context.Background(), sql, args...)
		return err
	})
}

func linkReq(coll string, target uuid.UUID, cookie string, item uuid.UUID) *http.Request {
	return idemReq(http.MethodPost, "/api/v1/"+coll+"/"+target.String()+"/knowledge-links", cookie, `{"knowledge_id":"`+item.String()+`"}`)
}

func unlinkReq(coll string, target uuid.UUID, cookie string, item uuid.UUID) *http.Request {
	return req(http.MethodDelete, "/api/v1/"+coll+"/"+target.String()+"/knowledge-links/"+item.String(), cookie, "")
}

func mustStatus(t *testing.T, w *httptest.ResponseRecorder, want int) {
	t.Helper()
	if w.Code != want {
		t.Fatalf("status = %d, want %d; body %s", w.Code, want, w.Body)
	}
}

type relatedEntry struct {
	ID            string `json:"id"`
	InheritedFrom string `json:"inherited_from"`
}

type taskDetailLinks struct {
	RelatedKnowledge []relatedEntry `json:"related_knowledge"`
	Permissions      struct {
		CanLinkKnowledge bool `json:"can_link_knowledge"`
	} `json:"permissions"`
}

func getTaskLinks(t *testing.T, h http.Handler, cookie string, task uuid.UUID) taskDetailLinks {
	t.Helper()
	w := do(h, req(http.MethodGet, "/api/v1/tasks/"+task.String(), cookie, ""))
	mustStatus(t, w, http.StatusOK)
	var d taskDetailLinks
	if err := json.Unmarshal(w.Body.Bytes(), &d); err != nil {
		t.Fatal(err)
	}
	return d
}

func relatedIDs(d taskDetailLinks) []string {
	out := make([]string, 0, len(d.RelatedKnowledge))
	for _, r := range d.RelatedKnowledge {
		out = append(out, r.ID+":"+r.InheritedFrom)
	}
	return out
}

// Another tenant's targets and items → 404 / 422 not_found; nothing written.
func TestKnowledgeLinksCrossTenant(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})

	other := f.db.SeedTenant(t, "Other")
	otherAdmin := f.addUser(t, other, "admin@other.test", "admin")
	otherDiv := f.seedDivision(t, other, "Secret")
	os := f.seedTaskWork(t, other, otherDiv, otherAdmin, nil)
	otherItem := f.seedKnowledge(t, other, otherDiv, otherAdmin, "Secret item")
	f.exec(t, other, `INSERT INTO knowledge_links (tenant_id, knowledge_id, task_id, created_by) VALUES ($1, $2, $3, $4)`,
		other, otherItem, os.task, otherAdmin)

	ownDiv := f.seedDivision(t, f.tenant, "Ops")
	own := f.seedTaskWork(t, f.tenant, ownDiv, f.admin, nil)
	ownItem := f.seedKnowledge(t, f.tenant, ownDiv, f.admin, "Own item")

	for coll, id := range map[string]uuid.UUID{"objectives": os.objective, "kpis": os.kpi, "projects": os.project, "tasks": os.task} {
		t.Run(coll, func(t *testing.T) {
			problemOf(t, do(h, linkReq(coll, id, f.cookie, ownItem)), http.StatusNotFound, httpx.CodeNotFound)
			problemOf(t, do(h, linkReq(coll, id, f.cookie, otherItem)), http.StatusNotFound, httpx.CodeNotFound)
			problemOf(t, do(h, unlinkReq(coll, id, f.cookie, otherItem)), http.StatusNotFound, httpx.CodeNotFound)
		})
	}
	for coll, id := range map[string]uuid.UUID{"objectives": own.objective, "kpis": own.kpi, "projects": own.project, "tasks": own.task} {
		fieldCode(t, do(h, linkReq(coll, id, f.cookie, otherItem)), "knowledge_id", "not_found")
		problemOf(t, do(h, unlinkReq(coll, id, f.cookie, otherItem)), http.StatusNotFound, httpx.CodeNotFound)
		// Missing knowledge_id → required (same code as other required ids).
		fieldCode(t, do(h, idemReq(http.MethodPost, "/api/v1/"+coll+"/"+id.String()+"/knowledge-links", f.cookie, `{}`)), "knowledge_id", "required")
	}
	if d := getTaskLinks(t, h, f.cookie, own.task); len(d.RelatedKnowledge) != 0 {
		t.Errorf("related_knowledge = %v", relatedIDs(d))
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM knowledge_links WHERE tenant_id = $1`, f.tenant); n != 0 {
		t.Errorf("%d links written in the caller's tenant", n)
	}
	if n := f.countRows(t, other, `SELECT count(*) FROM knowledge_links WHERE tenant_id = $1`, other); n != 1 {
		t.Errorf("other tenant links = %d, want 1 (untouched)", n)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE action LIKE 'knowledge_link.%'`); n != 0 {
		t.Errorf("%d audit rows for rejected link requests", n)
	}
}

// related_knowledge: direct + KPI + project links, dedup (task wins), direct
// first, only items the caller may read, deleted items hidden; linked_targets
// only lists records the caller may read. Add/remove are audited with ids.
func TestRelatedKnowledgeHonoursReadRule(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})

	divA, divB := f.seedDivision(t, f.tenant, "A"), f.seedDivision(t, f.tenant, "B")
	staff := f.addUser(t, f.tenant, "staff@example.test", "staff")
	f.seedTeam(t, f.tenant, divA, "TA", staff)
	staffCookie := f.login(t, staff)
	s := f.seedTaskWork(t, f.tenant, divA, f.admin, &staff) // project task assigned to staff
	kpiTask := uuid.NewV7()
	f.exec(t, f.tenant, `INSERT INTO tasks (id, tenant_id, division_id, kpi_id, title, assignee_id, created_by) VALUES ($1, $2, $3, $4, 'KPI task', $5, $6)`,
		kpiTask, f.tenant, divA, s.kpi, staff, f.admin)
	// A task in division B linked to the same item: staff may not read it.
	sb := f.seedTaskWork(t, f.tenant, divB, f.admin, nil)

	iA := f.seedKnowledge(t, f.tenant, divA, f.admin, "A item")
	iAuthor := f.seedKnowledge(t, f.tenant, divB, staff, "Authored in B")
	iB := f.seedKnowledge(t, f.tenant, divB, f.admin, "B secret")
	iDel := f.seedKnowledge(t, f.tenant, divA, f.admin, "Deleted later")
	iKpi := f.seedKnowledge(t, f.tenant, divA, f.admin, "KPI item")

	w := do(h, linkReq("tasks", s.task, f.cookie, iA))
	mustStatus(t, w, http.StatusCreated)
	if loc := w.Header().Get("Location"); loc != "/api/v1/tasks/"+s.task.String()+"/knowledge-links/"+iA.String() {
		t.Errorf("Location = %q", loc)
	}
	mustStatus(t, do(h, linkReq("tasks", s.task, f.cookie, iA)), http.StatusOK) // already linked
	for _, it := range []uuid.UUID{iA, iAuthor, iB, iDel} {
		mustStatus(t, do(h, linkReq("projects", s.project, f.cookie, it)), http.StatusCreated)
	}
	mustStatus(t, do(h, linkReq("kpis", s.kpi, f.cookie, iKpi)), http.StatusCreated)
	mustStatus(t, do(h, linkReq("tasks", sb.task, f.cookie, iA)), http.StatusCreated)
	f.exec(t, f.tenant, `UPDATE knowledge_items SET deleted_at = now() WHERE id = $1`, iDel)

	// Newest link first after the direct one: iB (admin only), iAuthor.
	got := relatedIDs(getTaskLinks(t, h, staffCookie, s.task))
	want := []string{iA.String() + ":task", iAuthor.String() + ":project"}
	if !slices.Equal(got, want) {
		t.Errorf("staff related_knowledge = %v, want %v", got, want)
	}
	got = relatedIDs(getTaskLinks(t, h, f.cookie, s.task))
	want = []string{iA.String() + ":task", iB.String() + ":project", iAuthor.String() + ":project"}
	if !slices.Equal(got, want) {
		t.Errorf("admin related_knowledge = %v, want %v", got, want)
	}
	if got := relatedIDs(getTaskLinks(t, h, staffCookie, kpiTask)); !slices.Equal(got, []string{iKpi.String() + ":kpi"}) {
		t.Errorf("KPI task related_knowledge = %v", got)
	}

	// linked_targets of iA: staff sees the task and project in A, not the task in B.
	var kd struct {
		LinkedTargets []struct {
			Type string `json:"type"`
			ID   string `json:"id"`
		} `json:"linked_targets"`
	}
	w = do(h, req(http.MethodGet, "/api/v1/knowledge/"+iA.String(), staffCookie, ""))
	mustStatus(t, w, http.StatusOK)
	if err := json.Unmarshal(w.Body.Bytes(), &kd); err != nil {
		t.Fatal(err)
	}
	var targets []string
	for _, x := range kd.LinkedTargets {
		targets = append(targets, x.Type+":"+x.ID)
	}
	slices.Sort(targets)
	wantT := []string{"project:" + s.project.String(), "task:" + s.task.String()}
	slices.Sort(wantT)
	if !slices.Equal(targets, wantT) {
		t.Errorf("staff linked_targets = %v, want %v", targets, wantT)
	}

	// Audit: ids only, on the target entity.
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE action = 'knowledge_link.create'
		AND entity_type = 'project' AND entity_id = $1 AND after->>'knowledge_id' IS NOT NULL AND after ? 'target_id'`, s.project); n != 4 {
		t.Errorf("project link audit rows = %d, want 4", n)
	}
	mustStatus(t, do(h, unlinkReq("tasks", s.task, f.cookie, iA)), http.StatusNoContent)
	problemOf(t, do(h, unlinkReq("tasks", s.task, f.cookie, iA)), http.StatusNotFound, httpx.CodeNotFound)
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE action = 'knowledge_link.delete' AND entity_type = 'task' AND entity_id = $1`, s.task); n != 1 {
		t.Errorf("unlink audit rows = %d, want 1", n)
	}
	// Removing the direct link: the (older) project link of iA is inherited now.
	want = []string{iAuthor.String() + ":project", iA.String() + ":project"}
	if got := relatedIDs(getTaskLinks(t, h, staffCookie, s.task)); !slices.Equal(got, want) {
		t.Errorf("after unlink related_knowledge = %v, want %v", got, want)
	}
}

// The assignee links/unlinks on their own task only; another readable task
// → 403, an unreadable one → 404; an unreadable item is 422 not_found.
func TestAssigneeLinksOnlyOwnTask(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})

	divA, divB := f.seedDivision(t, f.tenant, "A"), f.seedDivision(t, f.tenant, "B")
	staff := f.addUser(t, f.tenant, "staff@example.test", "staff")
	peer := f.addUser(t, f.tenant, "peer@example.test", "staff")
	f.seedTeam(t, f.tenant, divA, "TA", staff, peer)
	cookie := f.login(t, staff)

	own := f.seedTaskWork(t, f.tenant, divA, f.admin, &staff)
	others := f.seedTaskWork(t, f.tenant, divA, f.admin, &peer)
	hidden := f.seedTaskWork(t, f.tenant, divB, f.admin, nil)
	item := f.seedKnowledge(t, f.tenant, divA, f.admin, "Readable")
	secret := f.seedKnowledge(t, f.tenant, divB, f.admin, "Unreadable")

	if !getTaskLinks(t, h, cookie, own.task).Permissions.CanLinkKnowledge {
		t.Error("assignee: can_link_knowledge = false on own task")
	}
	if getTaskLinks(t, h, cookie, others.task).Permissions.CanLinkKnowledge {
		t.Error("can_link_knowledge = true on another member's task")
	}
	mustStatus(t, do(h, linkReq("tasks", own.task, cookie, item)), http.StatusCreated)
	fieldCode(t, do(h, linkReq("tasks", own.task, cookie, secret)), "knowledge_id", "not_found")
	problemOf(t, do(h, linkReq("tasks", others.task, cookie, item)), http.StatusForbidden, "forbidden")
	problemOf(t, do(h, linkReq("tasks", hidden.task, cookie, item)), http.StatusNotFound, httpx.CodeNotFound)
	// Not the creator of the project/KPI/objective: no link rights there.
	problemOf(t, do(h, linkReq("projects", own.project, cookie, item)), http.StatusForbidden, "forbidden")
	problemOf(t, do(h, linkReq("kpis", own.kpi, cookie, item)), http.StatusForbidden, "forbidden")
	problemOf(t, do(h, linkReq("objectives", own.objective, cookie, item)), http.StatusForbidden, "forbidden")

	// Someone else's link on the peer's task cannot be removed by staff.
	mustStatus(t, do(h, linkReq("tasks", others.task, f.cookie, item)), http.StatusCreated)
	problemOf(t, do(h, unlinkReq("tasks", others.task, cookie, item)), http.StatusForbidden, "forbidden")
	mustStatus(t, do(h, unlinkReq("tasks", own.task, cookie, item)), http.StatusNoContent)
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM knowledge_links WHERE task_id = $1`, others.task); n != 1 {
		t.Errorf("peer task links = %d, want 1", n)
	}
}

// At most 10 direct links per target (422 knowledge_link_limit).
func TestKnowledgeLinkCap(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	div := f.seedDivision(t, f.tenant, "A")
	s := f.seedTaskWork(t, f.tenant, div, f.admin, nil)
	for i := range 11 {
		item := f.seedKnowledge(t, f.tenant, div, f.admin, "Item "+string(rune('a'+i)))
		w := do(h, linkReq("objectives", s.objective, f.cookie, item))
		if i < 10 {
			mustStatus(t, w, http.StatusCreated)
			continue
		}
		problemOf(t, w, http.StatusUnprocessableEntity, "knowledge_link_limit")
	}
	w := do(h, req(http.MethodGet, "/api/v1/objectives/"+s.objective.String(), f.cookie, ""))
	mustStatus(t, w, http.StatusOK)
	var d struct {
		KnowledgeLinks []struct {
			ID string `json:"id"`
		} `json:"knowledge_links"`
		Permissions struct {
			CanLinkKnowledge bool `json:"can_link_knowledge"`
		} `json:"permissions"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &d); err != nil {
		t.Fatal(err)
	}
	if len(d.KnowledgeLinks) != 10 || !d.Permissions.CanLinkKnowledge {
		t.Errorf("objective knowledge_links = %d, can_link_knowledge = %v", len(d.KnowledgeLinks), d.Permissions.CanLinkKnowledge)
	}
}

// The SQL knowledge read predicate of the link reads (KR) equals GET
// /knowledge/{id} for every rule (division, author, division share, team
// share, deleted share target, deleted item, admin/manager), checked through
// ProjectTemplateTask.knowledge; a project created from the template copies
// the links to its tasks.
func TestKnowledgeLinkReadParity(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})

	divA, divB, divC, divD := f.seedDivision(t, f.tenant, "A"), f.seedDivision(t, f.tenant, "B"),
		f.seedDivision(t, f.tenant, "C"), f.seedDivision(t, f.tenant, "D")
	mgr := f.addUser(t, f.tenant, "mgr@example.test", "manager")
	staffA := f.addUser(t, f.tenant, "a@example.test", "staff")
	supB := f.addUser(t, f.tenant, "supb@example.test", "supervisor")
	staffC := f.addUser(t, f.tenant, "c@example.test", "staff")
	f.seedTeam(t, f.tenant, divA, "TA", staffA)
	f.seedSupervisor(t, f.tenant, divB, supB, f.admin)
	teamC := f.seedTeam(t, f.tenant, divC, "TC", staffC)
	mgrCookie := f.login(t, mgr)

	items := []uuid.UUID{
		f.seedKnowledge(t, f.tenant, divA, mgr, "in A"),
		f.seedKnowledge(t, f.tenant, divB, staffA, "authored by staffA in B"),
		f.seedKnowledge(t, f.tenant, divC, mgr, "C shared to A"),
		f.seedKnowledge(t, f.tenant, divB, mgr, "B shared to team C"),
		f.seedKnowledge(t, f.tenant, divC, mgr, "C shared to deleted D"),
		f.seedKnowledge(t, f.tenant, divD, mgr, "in D"),
	}
	f.shareKnowledge(t, f.tenant, items[2], &divA, nil)
	f.shareKnowledge(t, f.tenant, items[3], nil, &teamC)
	f.shareKnowledge(t, f.tenant, items[4], &divD, nil)
	f.exec(t, f.tenant, `UPDATE divisions SET deleted_at = now() WHERE id = $1`, divD)

	ids := make([]string, len(items))
	for i, it := range items {
		ids[i] = `"` + it.String() + `"`
	}
	w := do(h, idempotent(req(http.MethodPost, "/api/v1/project-templates", mgrCookie, `{"name":"Links","tasks":[
		{"title":"T0","offset_start_days":0,"offset_due_days":1,"knowledge_ids":[`+strings.Join(ids, ",")+`]},
		{"title":"T1","offset_start_days":0,"offset_due_days":1}]}`), "tpl-links"))
	mustStatus(t, w, http.StatusCreated)
	var tpl struct {
		ID string `json:"id"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &tpl); err != nil {
		t.Fatal(err)
	}
	// A deleted item is never listed; an unknown id is rejected.
	f.exec(t, f.tenant, `UPDATE knowledge_items SET deleted_at = now() WHERE id = $1`, items[5])
	fieldCode(t, do(h, idempotent(req(http.MethodPost, "/api/v1/project-templates", mgrCookie, `{"name":"Bad","tasks":[
		{"title":"T0","offset_start_days":0,"offset_due_days":1,"knowledge_ids":["`+uuid.NewV7().String()+`"]}]}`), "tpl-bad")),
		"tasks[0].knowledge_ids[0]", "not_found")

	for name, user := range map[string]uuid.UUID{"admin": f.admin, "manager": mgr, "staffA": staffA, "supB": supB, "staffC": staffC} {
		t.Run(name, func(t *testing.T) {
			cookie := f.login(t, user)
			var viaGet []string
			for _, it := range items {
				if do(h, req(http.MethodGet, "/api/v1/knowledge/"+it.String(), cookie, "")).Code == http.StatusOK {
					viaGet = append(viaGet, it.String())
				}
			}
			w := do(h, req(http.MethodGet, "/api/v1/project-templates/"+tpl.ID, cookie, ""))
			mustStatus(t, w, http.StatusOK)
			var d struct {
				Tasks []struct {
					Knowledge []struct {
						ID string `json:"id"`
					} `json:"knowledge"`
				} `json:"tasks"`
			}
			if err := json.Unmarshal(w.Body.Bytes(), &d); err != nil {
				t.Fatal(err)
			}
			var viaKR []string
			for _, k := range d.Tasks[0].Knowledge {
				viaKR = append(viaKR, k.ID)
			}
			slices.Sort(viaGet)
			slices.Sort(viaKR)
			if !slices.Equal(viaGet, viaKR) {
				t.Errorf("GET /knowledge readable %v, link read predicate %v", viaGet, viaKR)
			}
			if len(d.Tasks[1].Knowledge) != 0 {
				t.Errorf("task 1 knowledge = %v", d.Tasks[1].Knowledge)
			}
		})
	}

	// Project from the template (manager): task 0 gets the live links.
	w = do(h, idempotent(req(http.MethodPost, "/api/v1/projects", mgrCookie, `{"division_id":"`+divA.String()+
		`","name":"From tpl","start_date":"2026-07-01","finish_date":"2026-07-31","template_id":"`+tpl.ID+`"}`), "prj-links"))
	mustStatus(t, w, http.StatusCreated)
	var prj struct {
		ID string `json:"id"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &prj); err != nil {
		t.Fatal(err)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM knowledge_links l JOIN tasks t ON t.id = l.task_id
		WHERE t.project_id = $1 AND t.position = 0`, uuid.MustParse(prj.ID)); n != len(items)-1 {
		t.Errorf("copied links on task 0 = %d, want %d (deleted item skipped)", n, len(items)-1)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM knowledge_links l JOIN tasks t ON t.id = l.task_id
		WHERE t.project_id = $1 AND t.position = 1`, uuid.MustParse(prj.ID)); n != 0 {
		t.Errorf("copied links on task 1 = %d, want 0", n)
	}
}
