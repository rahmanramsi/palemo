package server_test

import (
	"context"
	"net/http"
	"slices"
	"testing"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/server"
)

// Wave-4 knowledge security tests (PLAN §7): an item that is not shared is
// invisible outside its division (404, absent from list and search); a
// division or team share makes it readable (not writable); other tenants'
// items are 404 and never listed or found.

func knowIdem(r *http.Request, key string) *http.Request {
	r.Header.Set("Idempotency-Key", "knowledge-test-"+key)
	return r
}

func TestKnowledgeShareVisibility(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})

	divA, divB := f.seedDivision(t, f.tenant, "A"), f.seedDivision(t, f.tenant, "B")
	author := f.addUser(t, f.tenant, "author@example.test", "staff")
	staffB := f.addUser(t, f.tenant, "b@example.test", "staff")
	staffB2 := f.addUser(t, f.tenant, "b2@example.test", "staff")
	teamA := f.seedTeam(t, f.tenant, divA, "A Team", author)
	teamB := f.seedTeam(t, f.tenant, divB, "B Team", staffB)
	f.seedTeam(t, f.tenant, divB, "B Other", staffB2)
	authorC, bC, b2C := f.login(t, author), f.login(t, staffB), f.login(t, staffB2)

	w := do(h, knowIdem(req(http.MethodPost, "/api/v1/knowledge", authorC,
		`{"division_id":"`+divA.String()+`","kind":"sop","title":"Alpha SOP","body_markdown":"# Zebra\n<script>x</script> kangaroo"}`), "create"))
	if w.Code != http.StatusCreated {
		t.Fatalf("create = %d %s", w.Code, w.Body)
	}
	item := w.Header().Get("Location")
	id := item[len(item)-36:]

	readable := func(name, cookie string, want bool) {
		t.Helper()
		got := do(h, req(http.MethodGet, item, cookie, ""))
		if want && got.Code != http.StatusOK {
			t.Fatalf("%s: GET = %d %s, want 200", name, got.Code, got.Body)
		}
		if !want {
			problemOf(t, got, http.StatusNotFound, httpx.CodeNotFound)
		}
		for _, path := range []string{"/api/v1/knowledge", "/api/v1/knowledge?q=zebra", "/api/v1/knowledge?q=kangaroo&kind=sop",
			"/api/v1/knowledge?division_id=" + divA.String()} {
			if in := slices.Contains(listIDs(t, do(h, req(http.MethodGet, path, cookie, ""))), id); in != want {
				t.Errorf("%s: %s lists item = %v, want %v", name, path, in, want)
			}
		}
	}
	readable("author", authorC, true)
	readable("staff B (not shared)", bC, false)

	// Share picker: staff of B sees division A and its team by name (tenant-wide,
	// names only) but still may not read division A itself.
	targets := listIDs(t, do(h, req(http.MethodGet, "/api/v1/share-targets?limit=100", bC, "")))
	if !slices.Contains(targets, divA.String()) || !slices.Contains(targets, teamA.String()) {
		t.Errorf("share-targets for staff B = %v, want division A and team A", targets)
	}
	if ids := listIDs(t, do(h, req(http.MethodGet, "/api/v1/share-targets?type=team&q=a%20te", bC, ""))); !slices.Equal(ids, []string{teamA.String()}) {
		t.Errorf("share-targets?type=team&q=a te = %v, want [team A]", ids)
	}
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/divisions/"+divA.String(), bC, "")), http.StatusNotFound, httpx.CodeNotFound)
	problemOf(t, do(h, withIfMatch(http.MethodPatch, item, bC, `{"title":"x"}`, "1")), http.StatusNotFound, httpx.CodeNotFound)
	problemOf(t, do(h, withIfMatch(http.MethodDelete, item, bC, "", "1")), http.StatusNotFound, httpx.CodeNotFound)

	// Share with division B: every member of B reads it, but may not edit it.
	if w := do(h, withIfMatch(http.MethodPatch, item, authorC, `{"shares":[{"type":"division","id":"`+divB.String()+`"}]}`, "1")); w.Code != http.StatusOK {
		t.Fatalf("share with B = %d %s", w.Code, w.Body)
	}
	readable("staff B (division share)", bC, true)
	readable("staff B2 (division share)", b2C, true)
	problemOf(t, do(h, withIfMatch(http.MethodPatch, item, bC, `{"title":"x"}`, "2")), http.StatusForbidden, httpx.CodeForbidden)

	// Share with one team of B only: its members read it, B's other team does not.
	if w := do(h, withIfMatch(http.MethodPatch, item, authorC, `{"shares":[{"type":"team","id":"`+teamB.String()+`"}]}`, "2")); w.Code != http.StatusOK {
		t.Fatalf("share with team B = %d %s", w.Code, w.Body)
	}
	readable("staff B (team share)", bC, true)
	readable("staff B2 (other team)", b2C, false)

	// Unshare: hidden again; then soft delete hides it from the author too.
	if w := do(h, withIfMatch(http.MethodPatch, item, authorC, `{"shares":[]}`, "3")); w.Code != http.StatusOK {
		t.Fatalf("unshare = %d %s", w.Code, w.Body)
	}
	readable("staff B (unshared)", bC, false)
	problemOf(t, do(h, withIfMatch(http.MethodDelete, item, authorC, "", "3")), http.StatusPreconditionFailed, httpx.CodeVersionMismatch)
	if w := do(h, withIfMatch(http.MethodDelete, item, authorC, "", "4")); w.Code != http.StatusNoContent {
		t.Fatalf("delete = %d %s", w.Code, w.Body)
	}
	readable("author (deleted)", authorC, false)

	// The audit trail never stores the Markdown body.
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE entity_type = 'knowledge_item'`); n != 5 {
		t.Errorf("knowledge audit rows = %d, want 5", n)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE coalesce(before::text, '') || coalesce(after::text, '') ILIKE '%kangaroo%'`); n != 0 {
		t.Errorf("audit stores the body (%d rows)", n)
	}
}

func TestCrossTenantKnowledgeAre404(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})

	other := f.db.SeedTenant(t, "Other")
	otherAdmin := f.addUser(t, other, "admin@other.test", "admin")
	otherDiv := f.seedDivision(t, other, "Secret Division")
	id := uuid.NewV7()
	f.db.Seed(t, other, func(tx pgx.Tx) error {
		_, err := tx.Exec(context.Background(), `INSERT INTO knowledge_items (id, tenant_id, division_id, author_id, kind, title, body_markdown)
			VALUES ($1, $2, $3, $4, 'guide', 'Secret', 'platypus')`, id, other, otherDiv, otherAdmin)
		return err
	})
	ownDiv := f.seedDivision(t, f.tenant, "Ops")

	p := "/api/v1/knowledge/" + id.String()
	for _, r := range []*http.Request{
		req(http.MethodGet, p, f.cookie, ""),
		withIfMatch(http.MethodPatch, p, f.cookie, `{"title":"pwned"}`, "1"),
		withIfMatch(http.MethodDelete, p, f.cookie, "", "1"),
	} {
		t.Run(r.Method, func(t *testing.T) { problemOf(t, do(h, r), http.StatusNotFound, httpx.CodeNotFound) })
	}
	for _, path := range []string{"/api/v1/knowledge", "/api/v1/knowledge?q=platypus", "/api/v1/knowledge?division_id=" + otherDiv.String(),
		"/api/v1/share-targets?q=secret"} {
		if ids := listIDs(t, do(h, req(http.MethodGet, path, f.cookie, ""))); len(ids) != 0 {
			t.Errorf("%s lists %v", path, ids)
		}
	}
	// Foreign division as owner or share target → 422 not_found; nothing created.
	// (countRows runs as the owner role, which may SELECT knowledge_items of any tenant for the
	// search function, migration 000012: scope the counts explicitly.)
	for key, body := range map[string]string{
		"xt-div":   `{"division_id":"` + otherDiv.String() + `","kind":"note","title":"X","body_markdown":""}`,
		"xt-share": `{"division_id":"` + ownDiv.String() + `","kind":"note","title":"X","body_markdown":"","shares":[{"type":"division","id":"` + otherDiv.String() + `"}]}`,
	} {
		problemOf(t, do(h, knowIdem(req(http.MethodPost, "/api/v1/knowledge", f.cookie, body), key)), http.StatusUnprocessableEntity, httpx.CodeValidation)
	}
	if n := f.countRows(t, other, `SELECT count(*) FROM knowledge_items WHERE tenant_id = $1 AND title = 'Secret' AND version = 1 AND deleted_at IS NULL`, other); n != 1 {
		t.Errorf("other tenant's item changed")
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM knowledge_items WHERE tenant_id = $1`, f.tenant); n != 0 {
		t.Errorf("%d items created from foreign references", n)
	}
}
