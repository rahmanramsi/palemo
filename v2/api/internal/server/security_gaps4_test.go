package server_test

import (
	"context"
	"net/http"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/server"
)

// API gaps 4 (findings of web round thr_abex47c8tr): JR-1 deleting a
// monitoring KPI keeps the objective's weights, F7 a PATCH /kpis/{id} that
// changes nothing writes nothing, JR-6 knowledge link activity names the
// knowledge item only for readers of it.

func kpiWeights(t *testing.T, f *fixture, obj uuid.UUID) map[uuid.UUID]int {
	t.Helper()
	out := map[uuid.UUID]int{}
	f.db.Seed(t, f.tenant, func(tx pgx.Tx) error {
		rows, err := tx.Query(context.Background(), `SELECT id, weight FROM kpis WHERE objective_id = $1 AND deleted_at IS NULL AND tracking_only = false`, obj)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var id uuid.UUID
			var w int
			if err := rows.Scan(&id, &w); err != nil {
				return err
			}
			out[id] = w
		}
		return rows.Err()
	})
	return out
}

// JR-1: 50/20/30 + one monitoring KPI; deleting the monitoring KPI leaves
// 50/20/30 (no objective.set_kpi_weights event); deleting a scored KPI
// re-splits the rest equally (createKpi rule).
func TestDeleteMonitoringKpiKeepsWeights(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})

	div := f.seedDivision(t, f.tenant, "Ops")
	obj := f.seedObjective(t, f.tenant, div, f.admin, time.Now().Year(), "Grow")
	o := "/api/v1/objectives/" + obj.String()
	create := func(body string) string {
		t.Helper()
		w := do(h, idemReq(http.MethodPost, o+"/kpis", f.cookie, body))
		return decodeJSON[struct {
			ID string `json:"id"`
		}](t, w, http.StatusCreated).ID
	}
	scored := `{"name":"K","unit":"","baseline":0,"target":10,"direction":"higher_is_better","actual_source":"manual"}`
	ids := []string{create(scored), create(scored), create(scored)}
	version := etagOf(t, do(h, req(http.MethodGet, o, f.cookie, "")))
	body := `{"weights":[{"kpi_id":"` + ids[0] + `","weight":50},{"kpi_id":"` + ids[1] + `","weight":20},{"kpi_id":"` + ids[2] + `","weight":30}]}`
	mustStatus(t, do(h, withIfMatch(http.MethodPut, o+"/kpi-weights", f.cookie, body, version)), http.StatusOK)
	mon := create(`{"name":"Watch","unit":"","baseline":0,"target":10,"direction":"higher_is_better","actual_source":"manual","tracking_only":true}`)
	noTarget := create(`{"name":"Trend","unit":"","direction":"higher_is_better","actual_source":"manual"}`)

	want := map[uuid.UUID]int{uuid.MustParse(ids[0]): 50, uuid.MustParse(ids[1]): 20, uuid.MustParse(ids[2]): 30}
	check := func(stage string, want map[uuid.UUID]int) {
		t.Helper()
		got := kpiWeights(t, f, obj)
		delete(got, uuid.MustParse(noTarget)) // no target = monitoring; its stored weight is not scored
		if len(got) != len(want) {
			t.Fatalf("%s: weights %v, want %v", stage, got, want)
		}
		for id, w := range want {
			if got[id] != w {
				t.Fatalf("%s: weights %v, want %v", stage, got, want)
			}
		}
	}
	check("after create monitoring", want)
	events := func() int {
		return f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE action = 'objective.set_kpi_weights' AND entity_id = $1`, obj)
	}
	before := events()

	mustStatus(t, do(h, req(http.MethodDelete, "/api/v1/kpis/"+mon, f.cookie, "")), http.StatusNoContent)
	check("after deleting tracking_only KPI", want)
	mustStatus(t, do(h, req(http.MethodDelete, "/api/v1/kpis/"+noTarget, f.cookie, "")), http.StatusNoContent)
	check("after deleting no-target KPI", want)
	if n := events(); n != before {
		t.Fatalf("set_kpi_weights events %d → %d for monitoring deletes", before, n)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE action = 'kpi.delete' AND entity_id IN ($1, $2)`,
		uuid.MustParse(mon), uuid.MustParse(noTarget)); n != 2 {
		t.Fatalf("kpi.delete audit rows = %d, want 2", n)
	}

	// Deleting a scored KPI re-splits the remaining scored KPIs (50/50).
	mustStatus(t, do(h, req(http.MethodDelete, "/api/v1/kpis/"+ids[0], f.cookie, "")), http.StatusNoContent)
	check("after deleting a scored KPI", map[uuid.UUID]int{uuid.MustParse(ids[1]): 50, uuid.MustParse(ids[2]): 50})
	if n := events(); n != before+1 {
		t.Fatalf("set_kpi_weights events %d → %d for a scored delete, want +1", before, n)
	}
}

// F7: a PATCH that changes nothing is a no-op (same ETag, no audit row),
// for the full-field path and the PIC actual-only path; If-Match and
// authorization still apply; another tenant's KPI stays 404.
func TestKpiPatchWithoutChangeIsNoop(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})

	div := f.seedDivision(t, f.tenant, "Ops")
	pic := f.addUser(t, f.tenant, "pic@example.test", "staff")
	f.seedTeam(t, f.tenant, div, "Ops Team", pic)
	obj := f.seedObjective(t, f.tenant, div, f.admin, time.Now().Year(), "Grow")
	kpi := f.seedKPI(t, f.tenant, div, obj, f.admin, &pic)
	path := "/api/v1/kpis/" + kpi.String()
	audits := func() int {
		return f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE entity_id = $1`, kpi)
	}
	v0 := etagOf(t, do(h, req(http.MethodGet, path, f.cookie, "")))
	n0 := audits()

	same := `{"name":"Revenue","baseline":0,"target":100,"actual_source":"manual","pic_id":"` + pic.String() + `"}`
	w := do(h, withIfMatch(http.MethodPatch, path, f.cookie, same, v0))
	if v := etagOf(t, w); v != v0 {
		t.Fatalf("no-op PATCH changed the ETag %s → %s", v0, v)
	}
	if n := audits(); n != n0 {
		t.Fatalf("no-op PATCH wrote %d audit rows", n-n0)
	}
	// Stale If-Match is still 412 even when nothing would change.
	problemOf(t, do(h, withIfMatch(http.MethodPatch, path, f.cookie, same, "999")), http.StatusPreconditionFailed, httpx.CodeVersionMismatch)

	// PIC actual-only: the first value changes (version +1, audited), the
	// same value again is a no-op.
	picCookie := f.login(t, pic)
	v1 := etagOf(t, do(h, withIfMatch(http.MethodPatch, path, picCookie, `{"actual":42}`, v0)))
	if v1 == v0 || audits() != n0+1 {
		t.Fatalf("real change: ETag %s → %s, audits %d → %d", v0, v1, n0, audits())
	}
	if v := etagOf(t, do(h, withIfMatch(http.MethodPatch, path, picCookie, `{"actual":42}`, v1))); v != v1 || audits() != n0+1 {
		t.Fatalf("no-op actual PATCH: ETag %s → %s, audits %d", v1, v, audits())
	}
	// A no-op body never widens rights: the PIC still may not send other fields.
	problemOf(t, do(h, withIfMatch(http.MethodPatch, path, picCookie, `{"name":"Revenue"}`, v1)), http.StatusForbidden, httpx.CodeForbidden)

	other := f.db.SeedTenant(t, "Other")
	oAdmin := f.addUser(t, other, "admin@other.test", "admin")
	oDiv := f.seedDivision(t, other, "X")
	oObj := f.seedObjective(t, other, oDiv, oAdmin, time.Now().Year(), "O")
	oKpi := f.seedKPI(t, other, oDiv, oObj, oAdmin, nil)
	problemOf(t, do(h, withIfMatch(http.MethodPatch, "/api/v1/kpis/"+oKpi.String(), f.cookie, `{"name":"Revenue"}`, "1")),
		http.StatusNotFound, httpx.CodeNotFound)
}

type linkActivityPage struct {
	Items []struct {
		Action  string `json:"action"`
		Changes []struct {
			Field      string  `json:"field"`
			Before     any     `json:"before"`
			After      any     `json:"after"`
			BeforeName *string `json:"before_name"`
			AfterName  *string `json:"after_name"`
		} `json:"changes"`
	} `json:"items"`
}

// knowledgeNames maps knowledge id → after_name (create) / before_name
// (delete) of the page's knowledge_link entries, "" for a null name.
func knowledgeNames(t *testing.T, p linkActivityPage, action string) map[string]string {
	t.Helper()
	out := map[string]string{}
	for _, it := range p.Items {
		if it.Action != action {
			continue
		}
		for _, c := range it.Changes {
			if c.Field != "knowledge_id" {
				continue
			}
			id, name := c.After, c.AfterName
			if action == "knowledge_link.delete" {
				id, name = c.Before, c.BeforeName
			}
			s, _ := id.(string)
			out[s] = ""
			if name != nil {
				out[s] = *name
			}
		}
	}
	return out
}

// JR-6: knowledge_link.create/delete entries in the activity of a project,
// KPI, objective and task carry knowledge_id; the name is the knowledge
// title only for a caller who may read the item (else null, the title never
// appears in the body).
func TestKnowledgeLinkActivityNames(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})

	divA, divB := f.seedDivision(t, f.tenant, "A"), f.seedDivision(t, f.tenant, "B")
	staff := f.addUser(t, f.tenant, "staff@example.test", "staff")
	f.seedTeam(t, f.tenant, divA, "TA", staff)
	staffCookie := f.login(t, staff)
	s := f.seedTaskWork(t, f.tenant, divA, f.admin, &staff)
	iA := f.seedKnowledge(t, f.tenant, divA, f.admin, "A item")
	iB := f.seedKnowledge(t, f.tenant, divB, f.admin, "B secret title")

	targets := map[string]uuid.UUID{"projects": s.project, "kpis": s.kpi, "objectives": s.objective, "tasks": s.task}
	for coll, id := range targets {
		for _, it := range []uuid.UUID{iA, iB} {
			mustStatus(t, do(h, linkReq(coll, id, f.cookie, it)), http.StatusCreated)
		}
		mustStatus(t, do(h, unlinkReq(coll, id, f.cookie, iA)), http.StatusNoContent)
	}
	for coll, id := range targets {
		path := "/api/v1/" + coll + "/" + id.String() + "/activity"
		t.Run(coll, func(t *testing.T) {
			w := do(h, req(http.MethodGet, path, staffCookie, ""))
			if strings.Contains(w.Body.String(), "B secret title") {
				t.Fatalf("unreadable knowledge title leaked: %s", w.Body)
			}
			p := decodeJSON[linkActivityPage](t, w, http.StatusOK)
			got := knowledgeNames(t, p, "knowledge_link.create")
			if got[iA.String()] != "A item" || got[iB.String()] != "" || len(got) != 2 {
				t.Errorf("staff create names = %v", got)
			}
			if del := knowledgeNames(t, p, "knowledge_link.delete"); del[iA.String()] != "A item" || len(del) != 1 {
				t.Errorf("staff delete names = %v", del)
			}
			adm := knowledgeNames(t, decodeJSON[linkActivityPage](t, do(h, req(http.MethodGet, path, f.cookie, "")), http.StatusOK), "knowledge_link.create")
			if adm[iB.String()] != "B secret title" || adm[iA.String()] != "A item" {
				t.Errorf("admin create names = %v", adm)
			}
		})
	}
	// Deleted knowledge: no name for anyone.
	f.exec(t, f.tenant, `UPDATE knowledge_items SET deleted_at = now() WHERE id = $1`, iB)
	got := knowledgeNames(t, decodeJSON[linkActivityPage](t, do(h, req(http.MethodGet, "/api/v1/projects/"+s.project.String()+"/activity", f.cookie, "")), http.StatusOK), "knowledge_link.create")
	if got[iB.String()] != "" {
		t.Errorf("deleted knowledge named: %v", got)
	}

	// Another tenant's records: activity 404.
	other := f.db.SeedTenant(t, "Other")
	oAdmin := f.addUser(t, other, "admin@other.test", "admin")
	oS := f.seedTaskWork(t, other, f.seedDivision(t, other, "X"), oAdmin, nil)
	for coll, id := range map[string]uuid.UUID{"projects": oS.project, "kpis": oS.kpi, "objectives": oS.objective, "tasks": oS.task} {
		problemOf(t, do(h, req(http.MethodGet, "/api/v1/"+coll+"/"+id.String()+"/activity", f.cookie, "")), http.StatusNotFound, httpx.CodeNotFound)
	}
}
