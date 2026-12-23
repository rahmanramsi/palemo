package server_test

import (
	"context"
	"encoding/json/v2"
	"net/http"
	"slices"
	"testing"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/server"
)

type dsMe struct {
	TenantRole  *string `json:"tenant_role"`
	Memberships []struct {
		DivisionID string `json:"division_id"`
		Role       string `json:"role"`
	} `json:"memberships"`
	ActiveDivisionID *string `json:"active_division_id"`
}

func dsGetMe(t *testing.T, h http.Handler, cookie string) dsMe {
	t.Helper()
	w := do(h, req(http.MethodGet, "/api/v1/me", cookie, ""))
	var m dsMe
	if w.Code != http.StatusOK || json.Unmarshal(w.Body.Bytes(), &m) != nil {
		t.Fatalf("GET /me = %d %s", w.Code, w.Body)
	}
	return m
}

func dsActive(m dsMe) string {
	if m.ActiveDivisionID == nil {
		return ""
	}
	return *m.ActiveDivisionID
}

func (f *fixture) dsStoredActive(t *testing.T, user uuid.UUID) string {
	t.Helper()
	var d *uuid.UUID
	f.db.Seed(t, f.tenant, func(tx pgx.Tx) error {
		return tx.QueryRow(context.Background(), `SELECT active_division_id FROM users WHERE id = $1`, user).Scan(&d)
	})
	if d == nil {
		return ""
	}
	return d.String()
}

func dsPatchActive(cookie string, division uuid.UUID) *http.Request {
	return req(http.MethodPatch, "/api/v1/me", cookie, `{"active_division_id":"`+division.String()+`"}`)
}

func TestMeActiveDivision(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	archived := f.dsDivision(t, f.tenant, "Aardvark")
	alpha, beta, gamma := f.dsDivision(t, f.tenant, "Alpha"), f.dsDivision(t, f.tenant, "Beta"), f.dsDivision(t, f.tenant, "Gamma")
	deleted := f.dsDivision(t, f.tenant, "Deleted")
	f.exec(t, f.tenant, `UPDATE divisions SET archived_at = now() WHERE id = $1`, archived)
	other := f.db.SeedTenant(t, "Other")
	foreignDiv := f.dsDivision(t, other, "Alpha")

	staff := f.addUser(t, f.tenant, "me-staff@example.test", "")
	f.addMember(t, f.tenant, beta, staff, "staff")
	f.addMember(t, f.tenant, alpha, staff, "supervisor")
	f.addMember(t, f.tenant, archived, staff, "staff")
	f.addMember(t, f.tenant, deleted, staff, "staff")
	f.exec(t, f.tenant, `UPDATE divisions SET deleted_at = now() WHERE id = $1`, deleted)
	mgr := f.addUser(t, f.tenant, "me-mgr@example.test", "manager")
	memberAdmin := f.addUser(t, f.tenant, "me-admin2@example.test", "admin")
	f.addMember(t, f.tenant, gamma, memberAdmin, "staff")
	nobody := f.addUser(t, f.tenant, "me-nobody@example.test", "")
	staffC, mgrC := f.login(t, staff), f.login(t, mgr)

	me := dsGetMe(t, h, staffC)
	if dsActive(me) != alpha.String() {
		t.Fatalf("default active division = %s, want Alpha (first non-archived membership by name)", dsActive(me))
	}
	var ids []string
	for _, m := range me.Memberships {
		ids = append(ids, m.DivisionID+":"+m.Role)
	}
	slices.Sort(ids)
	want := []string{alpha.String() + ":supervisor", beta.String() + ":staff", archived.String() + ":staff"}
	slices.Sort(want)
	if !slices.Equal(ids, want) || me.TenantRole != nil {
		t.Fatalf("memberships = %v tenant_role %v, want %v (archived included, deleted excluded)", ids, me.TenantRole, want)
	}
	if f.dsStoredActive(t, staff) != "" {
		t.Fatal("GET /me stored an active division")
	}

	auditsBefore := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE actor_id = $1`, staff)
	if w := do(h, dsPatchActive(staffC, beta)); w.Code != http.StatusOK {
		t.Fatalf("PATCH active Beta = %d %s", w.Code, w.Body)
	}
	if got := dsActive(dsGetMe(t, h, staffC)); got != beta.String() || f.dsStoredActive(t, staff) != beta.String() {
		t.Fatalf("active after PATCH = %s (stored %s), want Beta", got, f.dsStoredActive(t, staff))
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE actor_id = $1`, staff); n != auditsBefore {
		t.Fatalf("PATCH /me active_division_id wrote %d audit events", n-auditsBefore)
	}

	for name, d := range map[string]uuid.UUID{"not a member": gamma, "archived": archived, "deleted": deleted,
		"unknown": uuid.NewV7(), "other tenant": foreignDiv} {
		w := do(h, dsPatchActive(staffC, d))
		p := problemOf(t, w, http.StatusUnprocessableEntity, httpx.CodeValidation)
		if len(p.Errors) != 1 || p.Errors[0].Field != "active_division_id" || p.Errors[0].Code != "not_found" {
			t.Fatalf("PATCH active %s: errors %+v", name, p.Errors)
		}
	}
	if f.dsStoredActive(t, staff) != beta.String() {
		t.Fatal("a refused PATCH changed the stored active division")
	}

	f.exec(t, f.tenant, `UPDATE divisions SET archived_at = now() WHERE id = $1`, beta)
	if got := dsActive(dsGetMe(t, h, staffC)); got != alpha.String() {
		t.Fatalf("active with an archived stored division = %s, want Alpha", got)
	}
	if f.dsStoredActive(t, staff) != beta.String() {
		t.Fatal("GET /me rewrote the stored active division")
	}
	f.exec(t, f.tenant, `UPDATE divisions SET archived_at = NULL WHERE id = $1`, beta)
	f.exec(t, f.tenant, `DELETE FROM division_members WHERE division_id = $1 AND user_id = $2`, beta, staff)
	if got := dsActive(dsGetMe(t, h, f.login(t, staff))); got != alpha.String() {
		t.Fatalf("active with an unreadable stored division = %s, want Alpha", got)
	}

	if got := dsActive(dsGetMe(t, h, mgrC)); got != alpha.String() {
		t.Fatalf("manager default = %s, want Alpha (first non-archived division of the tenant)", got)
	}
	if w := do(h, dsPatchActive(mgrC, gamma)); w.Code != http.StatusOK {
		t.Fatalf("manager PATCH Gamma = %d %s", w.Code, w.Body)
	}
	if got := dsActive(dsGetMe(t, h, mgrC)); got != gamma.String() {
		t.Fatalf("manager active = %s, want Gamma", got)
	}
	problemOf(t, do(h, dsPatchActive(mgrC, archived)), http.StatusUnprocessableEntity, httpx.CodeValidation)
	if got := dsActive(dsGetMe(t, h, f.cookie)); got != alpha.String() {
		t.Fatalf("admin without membership default = %s, want Alpha", got)
	}
	if got := dsActive(dsGetMe(t, h, f.login(t, memberAdmin))); got != gamma.String() {
		t.Fatalf("admin who is a member of Gamma default = %s, want Gamma", got)
	}
	nb := dsGetMe(t, h, f.login(t, nobody))
	if nb.ActiveDivisionID != nil || len(nb.Memberships) != 0 || nb.TenantRole != nil {
		t.Fatalf("user without division = %+v", nb)
	}
}

type dsKnowledgeItem struct {
	ID          string `json:"id"`
	Permissions struct {
		CanEdit   bool `json:"can_edit"`
		CanDelete bool `json:"can_delete"`
	} `json:"permissions"`
}

func TestSharedKnowledgeOnlyForTargetMembers(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	divA, divB, divC := f.dsDivision(t, f.tenant, "Alpha"), f.dsDivision(t, f.tenant, "Beta"), f.dsDivision(t, f.tenant, "Gamma")
	author := f.addUser(t, f.tenant, "sk-author@example.test", "")
	supB := f.addUser(t, f.tenant, "sk-supb@example.test", "")
	staffB := f.addUser(t, f.tenant, "sk-staffb@example.test", "")
	teamB := f.addUser(t, f.tenant, "sk-teamb@example.test", "")
	staffC := f.addUser(t, f.tenant, "sk-staffc@example.test", "")
	f.addMember(t, f.tenant, divA, author, "staff")
	f.addMember(t, f.tenant, divB, supB, "supervisor")
	f.addMember(t, f.tenant, divB, staffB, "staff")
	f.addMember(t, f.tenant, divB, teamB, "staff")
	f.addMember(t, f.tenant, divC, staffC, "staff")
	team := uuid.NewV7()
	f.db.Seed(t, f.tenant, func(tx pgx.Tx) error {
		ctx := context.Background()
		if _, err := tx.Exec(ctx, `INSERT INTO teams (id, tenant_id, division_id, name) VALUES ($1, $2, $3, 'Inner')`, team, f.tenant, divB); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `INSERT INTO team_members (tenant_id, division_id, team_id, user_id) VALUES ($1, $2, $3, $4)`, f.tenant, divB, team, teamB)
		return err
	})
	authorC := f.login(t, author)
	create := func(body string) uuid.UUID {
		return dsLocationID(t, do(h, dsIdem(http.MethodPost, "/api/v1/knowledge", authorC, body)), "create knowledge")
	}
	A := divA.String()
	toDivision := create(`{"division_id":"` + A + `","kind":"guide","title":"For Beta","status":"published","body_markdown":"x","shares":[{"type":"division","id":"` + divB.String() + `"}]}`)
	toTeam := create(`{"division_id":"` + A + `","kind":"guide","title":"For Inner","status":"published","body_markdown":"x","shares":[{"type":"team","id":"` + team.String() + `"}]}`)
	draft := create(`{"division_id":"` + A + `","kind":"guide","title":"Draft","status":"draft","body_markdown":"x","shares":[{"type":"division","id":"` + divB.String() + `"}]}`)
	private := create(`{"division_id":"` + A + `","kind":"guide","title":"Own","status":"published","body_markdown":"x"}`)
	supBC, staffBC, teamBC, staffCC := f.login(t, supB), f.login(t, staffB), f.login(t, teamB), f.login(t, staffC)

	readable := map[string]map[uuid.UUID]bool{
		"supervisor of B": {toDivision: true}, "staff of B": {toDivision: true}, "team member in B": {toDivision: true, toTeam: true}, "staff of C": {},
	}
	cookies := map[string]string{"supervisor of B": supBC, "staff of B": staffBC, "team member in B": teamBC, "staff of C": staffCC}
	for who, can := range readable {
		c := cookies[who]
		for _, item := range []uuid.UUID{toDivision, toTeam, draft, private} {
			w := do(h, req(http.MethodGet, "/api/v1/knowledge/"+item.String(), c, ""))
			switch {
			case can[item] && w.Code != http.StatusOK:
				t.Errorf("%s reads shared item %s = %d %s", who, item, w.Code, w.Body)
			case !can[item] && w.Code != http.StatusNotFound:
				t.Errorf("%s reads item %s = %d, want 404", who, item, w.Code)
			case can[item]:
				var it dsKnowledgeItem
				if err := json.Unmarshal(w.Body.Bytes(), &it); err != nil || it.Permissions.CanEdit || it.Permissions.CanDelete {
					t.Errorf("%s permissions on a shared item = %+v (%v)", who, it.Permissions, err)
				}
			}
		}
		lw := do(h, req(http.MethodGet, "/api/v1/me/shared-knowledge", c, ""))
		var page struct {
			Items []dsKnowledgeItem `json:"items"`
		}
		if lw.Code != http.StatusOK || json.Unmarshal(lw.Body.Bytes(), &page) != nil {
			t.Fatalf("%s shared-knowledge = %d %s", who, lw.Code, lw.Body)
		}
		got := map[uuid.UUID]bool{}
		for _, it := range page.Items {
			got[uuid.MustParse(it.ID)] = true
		}
		if len(got) != len(can) {
			t.Errorf("%s shared-knowledge = %v, want %v", who, got, can)
		}
		for id := range can {
			if !got[id] {
				t.Errorf("%s shared-knowledge misses %s", who, id)
			}
		}
	}
	authorList := do(h, req(http.MethodGet, "/api/v1/me/shared-knowledge", authorC, ""))
	if authorList.Code != http.StatusOK || authorList.Body.String() == "" {
		t.Fatalf("author shared-knowledge = %d", authorList.Code)
	}
	var own struct {
		Items []dsKnowledgeItem `json:"items"`
	}
	if json.Unmarshal(authorList.Body.Bytes(), &own) != nil || len(own.Items) != 0 {
		t.Errorf("author's own division items appear in shared-knowledge: %s", authorList.Body)
	}

	path := "/api/v1/knowledge/" + toDivision.String()
	for _, c := range []string{supBC, staffBC} {
		problemOf(t, do(h, dsMatch(http.MethodPatch, path, c, `{"title":"Hijack"}`, f.dsVer(t, "knowledge_items", toDivision))), http.StatusNotFound, httpx.CodeNotFound)
		problemOf(t, do(h, dsMatch(http.MethodDelete, path, c, "", f.dsVer(t, "knowledge_items", toDivision))), http.StatusNotFound, httpx.CodeNotFound)
		problemOf(t, do(h, dsIdem(http.MethodPost, path+"/close", c, "")), http.StatusNotFound, httpx.CodeNotFound)
		vr := dsIdem(http.MethodPost, path+"/document/versions", c, `{"name":"v"}`)
		vr.Header.Set("If-Match", `"`+f.dsVer(t, "knowledge_items", toDivision)+`"`)
		problemOf(t, do(h, vr), http.StatusNotFound, httpx.CodeNotFound)
	}
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/knowledge?division_id="+A, staffBC, "")), http.StatusNotFound, httpx.CodeNotFound)
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM knowledge_items WHERE id = $1 AND title = 'For Beta' AND deleted_at IS NULL`, toDivision); n != 1 {
		t.Fatal("a refused write changed the shared item")
	}
}
