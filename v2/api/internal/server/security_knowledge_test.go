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
		`{"division_id":"`+divA.String()+`","kind":"sop","title":"Alpha SOP"}`), "create"))
	if w.Code != http.StatusCreated {
		t.Fatalf("create = %d %s", w.Code, w.Body)
	}
	item := w.Header().Get("Location")
	id := item[len(item)-36:]
	mustStatus(t, do(h, putContent(item, authorC, "1", canvasText("Zebra <script>x</script> kangaroo"))), http.StatusOK)

	ownLists := []string{"/api/v1/knowledge?division_id=" + divA.String(), "/api/v1/knowledge?division_id=" + divA.String() + "&q=zebra",
		"/api/v1/knowledge?division_id=" + divA.String() + "&q=kangaroo&kind=sop"}
	sharedLists := []string{"/api/v1/me/shared-knowledge", "/api/v1/me/shared-knowledge?q=zebra", "/api/v1/me/shared-knowledge?q=kangaroo"}
	listed := func(name, cookie string, paths []string, want bool) {
		t.Helper()
		for _, path := range paths {
			if in := slices.Contains(listIDs(t, do(h, req(http.MethodGet, path, cookie, ""))), id); in != want {
				t.Errorf("%s: %s lists item = %v, want %v", name, path, in, want)
			}
		}
	}
	readable := func(name, cookie string, want bool) {
		t.Helper()
		got := do(h, req(http.MethodGet, item, cookie, ""))
		if want && got.Code != http.StatusOK {
			t.Fatalf("%s: GET = %d %s, want 200", name, got.Code, got.Body)
		}
		if !want {
			problemOf(t, got, http.StatusNotFound, httpx.CodeNotFound)
		}
	}
	asAuthor := func(name string, want bool) {
		t.Helper()
		readable(name, authorC, want)
		listed(name, authorC, ownLists, want)
		listed(name, authorC, sharedLists, false)
	}
	outsider := func(name, cookie string, want bool) {
		t.Helper()
		readable(name, cookie, want)
		listed(name, cookie, sharedLists, want)
		listed(name, cookie, []string{"/api/v1/knowledge?division_id=" + divB.String()}, false)
		problemOf(t, do(h, req(http.MethodGet, ownLists[0], cookie, "")), http.StatusNotFound, httpx.CodeNotFound)
	}
	asAuthor("author", true)
	outsider("staff B (not shared)", bC, false)

	targets := listIDs(t, do(h, req(http.MethodGet, "/api/v1/share-targets?limit=100", bC, "")))
	if !slices.Contains(targets, divA.String()) || !slices.Contains(targets, teamA.String()) {
		t.Errorf("share-targets for staff B = %v, want division A and team A", targets)
	}
	if ids := listIDs(t, do(h, req(http.MethodGet, "/api/v1/share-targets?type=team&q=a%20te", bC, ""))); !slices.Equal(ids, []string{teamA.String()}) {
		t.Errorf("share-targets?type=team&q=a te = %v, want [team A]", ids)
	}
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/divisions/"+divA.String(), bC, "")), http.StatusNotFound, httpx.CodeNotFound)
	problemOf(t, do(h, withIfMatch(http.MethodPatch, item, bC, `{"title":"x"}`, "2")), http.StatusNotFound, httpx.CodeNotFound)
	problemOf(t, do(h, withIfMatch(http.MethodDelete, item, bC, "", "2")), http.StatusNotFound, httpx.CodeNotFound)

	if w := do(h, withIfMatch(http.MethodPatch, item, authorC, `{"shares":[{"type":"division","id":"`+divB.String()+`"}]}`, "2")); w.Code != http.StatusOK {
		t.Fatalf("share with B = %d %s", w.Code, w.Body)
	}
	outsider("staff B (division share)", bC, true)
	outsider("staff B2 (division share)", b2C, true)
	problemOf(t, do(h, withIfMatch(http.MethodPatch, item, bC, `{"title":"x"}`, "3")), http.StatusNotFound, httpx.CodeNotFound)

	if w := do(h, withIfMatch(http.MethodPatch, item, authorC, `{"shares":[{"type":"team","id":"`+teamB.String()+`"}]}`, "3")); w.Code != http.StatusOK {
		t.Fatalf("share with team B = %d %s", w.Code, w.Body)
	}
	outsider("staff B (team share)", bC, true)
	outsider("staff B2 (other team)", b2C, false)

	if w := do(h, withIfMatch(http.MethodPatch, item, authorC, `{"shares":[]}`, "4")); w.Code != http.StatusOK {
		t.Fatalf("unshare = %d %s", w.Code, w.Body)
	}
	outsider("staff B (unshared)", bC, false)
	problemOf(t, do(h, withIfMatch(http.MethodDelete, item, authorC, "", "4")), http.StatusPreconditionFailed, httpx.CodeVersionMismatch)
	if w := do(h, withIfMatch(http.MethodDelete, item, authorC, "", "5")); w.Code != http.StatusNoContent {
		t.Fatalf("delete = %d %s", w.Code, w.Body)
	}
	asAuthor("author (deleted)", false)

	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE entity_type = 'knowledge_item'`); n != 6 {
		t.Errorf("knowledge audit rows = %d, want 6", n)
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
		_, err := tx.Exec(context.Background(), `INSERT INTO knowledge_items (id, tenant_id, division_id, author_id, kind, title, document_text)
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
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/knowledge?division_id="+otherDiv.String(), f.cookie, "")), http.StatusNotFound, httpx.CodeNotFound)
	for _, path := range []string{"/api/v1/knowledge?division_id=" + ownDiv.String(), "/api/v1/knowledge?division_id=" + ownDiv.String() + "&q=platypus",
		"/api/v1/me/shared-knowledge", "/api/v1/me/shared-knowledge?q=platypus", "/api/v1/share-targets?q=secret"} {
		if ids := listIDs(t, do(h, req(http.MethodGet, path, f.cookie, ""))); len(ids) != 0 {
			t.Errorf("%s lists %v", path, ids)
		}
	}
	for key, body := range map[string]string{
		"xt-div":   `{"division_id":"` + otherDiv.String() + `","kind":"note","title":"X"}`,
		"xt-share": `{"division_id":"` + ownDiv.String() + `","kind":"note","title":"X","shares":[{"type":"division","id":"` + otherDiv.String() + `"}]}`,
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
