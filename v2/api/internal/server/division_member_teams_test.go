package server_test

import (
	"context"
	"encoding/json/v2"
	"net/http"
	"slices"
	"testing"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/server"
)

type memberTeamsJSON struct {
	User struct {
		ID string `json:"id"`
	} `json:"user"`
	Teams []struct {
		ID   string `json:"id"`
		Name string `json:"name"`
	} `json:"teams"`
}

func teamNames(m memberTeamsJSON) []string {
	out := make([]string, 0, len(m.Teams))
	for _, t := range m.Teams {
		out = append(out, t.Name)
	}
	return out
}

func TestDivisionMembersListTeams(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	divA, divB := f.dsDivision(t, f.tenant, "Alpha"), f.dsDivision(t, f.tenant, "Beta")
	ann := f.addUser(t, f.tenant, "ann@example.test", "")
	bob := f.addUser(t, f.tenant, "bob@example.test", "")
	cat := f.addUser(t, f.tenant, "cat@example.test", "")
	supB := f.addUser(t, f.tenant, "supb@example.test", "")
	f.seedTeam(t, f.tenant, divA, "Zeta", ann, bob)
	f.seedTeam(t, f.tenant, divA, "Alpha crew", ann)
	gone := f.seedTeam(t, f.tenant, divA, "Gone", ann)
	f.seedTeam(t, f.tenant, divB, "Beta team", ann)
	f.addMember(t, f.tenant, divA, cat, "staff")
	f.addMember(t, f.tenant, divB, supB, "supervisor")
	f.db.Seed(t, f.tenant, func(tx pgx.Tx) error {
		_, err := tx.Exec(context.Background(), `UPDATE teams SET deleted_at = now() WHERE id = $1`, gone)
		return err
	})

	w := do(h, req(http.MethodGet, "/api/v1/divisions/"+divA.String()+"/members?limit=2", f.cookie, ""))
	if w.Code != http.StatusOK {
		t.Fatalf("members = %d %s", w.Code, w.Body)
	}
	var page struct {
		Items      []memberTeamsJSON `json:"items"`
		NextCursor *string           `json:"next_cursor"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &page); err != nil {
		t.Fatal(err)
	}
	if page.NextCursor == nil {
		t.Fatal("want a second page")
	}
	w2 := do(h, req(http.MethodGet, "/api/v1/divisions/"+divA.String()+"/members?limit=2&cursor="+*page.NextCursor, f.cookie, ""))
	var page2 struct {
		Items []memberTeamsJSON `json:"items"`
	}
	if err := json.Unmarshal(w2.Body.Bytes(), &page2); err != nil {
		t.Fatal(err)
	}
	got := map[string][]string{}
	for _, m := range append(page.Items, page2.Items...) {
		if m.Teams == nil {
			t.Fatalf("teams missing for %s: %s", m.User.ID, w.Body)
		}
		got[m.User.ID] = teamNames(m)
	}
	if !slices.Equal(got[ann.String()], []string{"Alpha crew", "Zeta"}) {
		t.Fatalf("ann teams = %v", got[ann.String()])
	}
	if !slices.Equal(got[bob.String()], []string{"Zeta"}) || len(got[cat.String()]) != 0 {
		t.Fatalf("bob = %v, cat = %v", got[bob.String()], got[cat.String()])
	}
	if len(got) != 3 {
		t.Fatalf("members = %v", got)
	}

	pw := do(h, withIdemKey(dsMemberPut(divA, ann, f.cookie, "", "supervisor")))
	var put memberTeamsJSON
	if pw.Code != http.StatusOK || json.Unmarshal(pw.Body.Bytes(), &put) != nil || !slices.Equal(teamNames(put), []string{"Alpha crew", "Zeta"}) {
		t.Fatalf("put member = %d %s", pw.Code, pw.Body)
	}

	problemOf(t, do(h, req(http.MethodGet, "/api/v1/divisions/"+divA.String()+"/members", f.login(t, supB), "")), http.StatusNotFound, httpx.CodeNotFound)

	other := f.db.SeedTenant(t, "Other")
	otherAdmin := f.addUser(t, other, "admin@other.test", "admin")
	otherDiv := f.seedDivision(t, other, "Secret")
	f.seedTeam(t, other, otherDiv, "Secret team", otherAdmin)
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/divisions/"+otherDiv.String()+"/members", f.cookie, "")), http.StatusNotFound, httpx.CodeNotFound)
}
