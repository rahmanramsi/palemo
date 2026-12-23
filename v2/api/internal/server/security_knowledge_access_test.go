package server_test

import (
	"context"
	"net/http"
	"net/http/httptest"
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

func mustStatus(t *testing.T, w *httptest.ResponseRecorder, want int) {
	t.Helper()
	if w.Code != want {
		t.Fatalf("status = %d, want %d; body %s", w.Code, want, w.Body)
	}
}

func (f *fixture) seedLinkAudit(t *testing.T, tenant, actor uuid.UUID, action, entityType string, entity, knowledge uuid.UUID) {
	t.Helper()
	fields := audit.Fields{"knowledge_id": knowledge.String(), "target_type": entityType, "target_id": entity.String()}
	ev := audit.Event{Action: action, EntityType: entityType, EntityID: entity, After: fields}
	if action == "knowledge_link.delete" {
		ev.Before, ev.After = fields, nil
	}
	f.recordAudit(t, tenant, actor, ev)
}

func TestKnowledgeLinkRoutesAreGone(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	div := f.seedDivision(t, f.tenant, "A")
	s := f.seedTaskWork(t, f.tenant, div, f.admin, nil)
	item := f.seedKnowledge(t, f.tenant, div, f.admin, "Item")
	for coll, id := range map[string]uuid.UUID{"objectives": s.objective, "kpis": s.kpi, "projects": s.project, "tasks": s.task} {
		base := "/api/v1/" + coll + "/" + id.String()
		problemOf(t, do(h, idemReq(http.MethodPost, base+"/knowledge-links", f.cookie, `{"knowledge_id":"`+item.String()+`"}`)), http.StatusNotFound, httpx.CodeNotFound)
		problemOf(t, do(h, req(http.MethodDelete, base+"/knowledge-links/"+item.String(), f.cookie, "")), http.StatusNotFound, httpx.CodeNotFound)
		w := do(h, req(http.MethodGet, base, f.cookie, ""))
		mustStatus(t, w, http.StatusOK)
		for _, gone := range []string{"knowledge_links", "related_knowledge", "can_link_knowledge", "template_id"} {
			if strings.Contains(w.Body.String(), `"`+gone+`"`) {
				t.Errorf("%s response still has %s", coll, gone)
			}
		}
	}
	w := do(h, req(http.MethodGet, "/api/v1/knowledge/"+item.String(), f.cookie, ""))
	mustStatus(t, w, http.StatusOK)
	if strings.Contains(w.Body.String(), "linked_targets") {
		t.Errorf("knowledge detail still has linked_targets: %s", w.Body)
	}
}

func TestKnowledgeReadRuleParityWithEvidence(t *testing.T) {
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

	evidenceIn := map[uuid.UUID]string{}
	for _, div := range []uuid.UUID{divA, divB, divC} {
		kpi, checkin := f.seedTaskWork(t, f.tenant, div, f.admin, nil).kpi, uuid.NewV7()
		f.exec(t, f.tenant, `INSERT INTO kpi_checkins (id, tenant_id, kpi_id, period_start, value, created_by, updated_by)
			VALUES ($1, $2, $3, date_trunc('year', now())::date, 5, $4, $4)`, checkin, f.tenant, kpi, f.admin)
		for _, it := range items {
			f.exec(t, f.tenant, `INSERT INTO kpi_checkin_evidence (tenant_id, kpi_id, checkin_id, kind, knowledge_id, created_by)
				VALUES ($1, $2, $3, 'knowledge', $4, $5)`, f.tenant, kpi, checkin, it, f.admin)
		}
		evidenceIn[div] = "/api/v1/kpis/" + kpi.String() + "/checkins/" + checkin.String() + "/evidence"
	}
	f.exec(t, f.tenant, `UPDATE knowledge_items SET deleted_at = now() WHERE id = $1`, items[5])

	type evidencePage struct {
		Items []struct {
			Knowledge struct {
				ID       string  `json:"id"`
				Title    *string `json:"title"`
				Readable bool    `json:"readable"`
			} `json:"knowledge"`
		} `json:"items"`
	}
	for name, who := range map[string]struct {
		user, div uuid.UUID
		want      []int
	}{
		"admin":   {f.admin, divA, []int{0, 1, 2, 3, 4}},
		"manager": {mgr, divA, []int{0, 1, 2, 3, 4}},
		"staffA":  {staffA, divA, []int{0, 1, 2}},
		"supB":    {supB, divB, []int{1, 3}},
		"staffC":  {staffC, divC, []int{2, 3, 4}},
	} {
		t.Run(name, func(t *testing.T) {
			cookie := f.login(t, who.user)
			var want, viaGet, viaEvidence []string
			for _, i := range who.want {
				want = append(want, items[i].String())
			}
			for _, it := range items {
				if do(h, req(http.MethodGet, "/api/v1/knowledge/"+it.String(), cookie, "")).Code == http.StatusOK {
					viaGet = append(viaGet, it.String())
				}
			}
			page := decodeJSON[evidencePage](t, do(h, req(http.MethodGet, evidenceIn[who.div], cookie, "")), http.StatusOK)
			if len(page.Items) != len(items) {
				t.Fatalf("%d evidence items, want %d", len(page.Items), len(items))
			}
			for _, e := range page.Items {
				if e.Knowledge.Readable != (e.Knowledge.Title != nil) {
					t.Errorf("title sent = %v but readable = %v", e.Knowledge.Title != nil, e.Knowledge.Readable)
				}
				if e.Knowledge.Readable {
					viaEvidence = append(viaEvidence, e.Knowledge.ID)
				}
			}
			for _, ids := range [][]string{want, viaGet, viaEvidence} {
				slices.Sort(ids)
			}
			if !slices.Equal(viaGet, want) || !slices.Equal(viaEvidence, want) {
				t.Errorf("GET /knowledge %v, evidence %v, want %v", viaGet, viaEvidence, want)
			}
		})
	}
}
