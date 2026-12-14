package server_test

import (
	"encoding/json/v2"
	"net/http"
	"strings"
	"testing"

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/docx"
	dt "github.com/palemo/palemo/v2/api/internal/docx/docxtest"
	"github.com/palemo/palemo/v2/api/internal/server"
)

// api-gaps-3 review fixes: KnowledgeItem.display_version in the list
// (PC-3/CONTRACT-2) and Clear-Site-Data on sign-out (SEC-1 mitigation).

func TestGaps3KnowledgeListDisplayVersion(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	div := f.seedDivision(t, f.tenant, "A")
	author := f.addUser(t, f.tenant, "author@example.test", "staff")
	f.seedTeam(t, f.tenant, div, "A Team", author)
	c := f.login(t, author)
	w := do(h, knowIdem(req(http.MethodPost, "/api/v1/knowledge", c,
		`{"division_id":"`+div.String()+`","kind":"sop","title":"List DV"}`), "list-dv"))
	if w.Code != http.StatusCreated {
		t.Fatalf("create: %d %s", w.Code, w.Body)
	}
	item := w.Header().Get("Location")
	id := item[strings.LastIndex(item, "/")+1:]
	list := func() (int32, int32) {
		t.Helper()
		w := do(h, req(http.MethodGet, "/api/v1/knowledge?limit=50", c, ""))
		var page struct {
			Items []struct {
				ID             string `json:"id"`
				Version        int32  `json:"version"`
				DisplayVersion *int32 `json:"display_version"`
			} `json:"items"`
		}
		if w.Code != http.StatusOK {
			t.Fatalf("list: %d %s", w.Code, w.Body)
		}
		if err := json.Unmarshal(w.Body.Bytes(), &page); err != nil {
			t.Fatal(err)
		}
		for _, it := range page.Items {
			if it.ID == id {
				if it.DisplayVersion == nil {
					t.Fatalf("display_version missing: %s", w.Body)
				}
				return it.Version, *it.DisplayVersion
			}
		}
		t.Fatalf("item %s not listed: %s", id, w.Body)
		return 0, 0
	}
	if v, d := list(); v != 1 || d != 1 {
		t.Fatalf("after create: version %d display %d", v, d)
	}
	if w := do(h, putDoc(item+"/document", c, "1", docx.MediaDocx, dt.Minimal("one"))); w.Code != http.StatusOK {
		t.Fatalf("upload: %d %s", w.Code, w.Body)
	}
	// Same numbers as the detail: version 2 (ETag), display 1.
	if v, d := list(); v != 2 || d != 1 {
		t.Fatalf("after first upload: version %d display %d, want 2/1", v, d)
	}
}

func TestGaps3LogoutClearsSiteCache(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	for _, path := range []string{"/api/v1/auth/logout", "/api/v1/auth/logout-all"} {
		c := f.login(t, f.admin)
		w := do(h, req(http.MethodPost, path, c, ""))
		if w.Code != http.StatusNoContent || w.Header().Get("Clear-Site-Data") != `"cache"` {
			t.Fatalf("%s: %d Clear-Site-Data %q", path, w.Code, w.Header().Get("Clear-Site-Data"))
		}
	}
}
