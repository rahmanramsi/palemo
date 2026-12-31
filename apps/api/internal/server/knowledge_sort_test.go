package server_test

import (
	"cmp"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"testing"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/api/internal/platform/httpx"
)

type sortedItem struct {
	ID        string `json:"id"`
	Title     string `json:"title"`
	Kind      string `json:"kind"`
	UpdatedAt string `json:"updated_at"`
	UpdatedBy struct {
		ID   string `json:"id"`
		Name string `json:"name"`
	} `json:"updated_by"`
}

type sortedPage struct {
	Items      []sortedItem `json:"items"`
	NextCursor *string      `json:"next_cursor"`
	PrevCursor *string      `json:"prev_cursor"`
}

var knowledgeSortKeys = map[string]func(sortedItem) string{
	"updated_at": func(i sortedItem) string { return i.UpdatedAt },
	"title":      func(i sortedItem) string { return strings.ToLower(i.Title) },
	"kind":       func(i sortedItem) string { return i.Kind },
	"updated_by": func(i sortedItem) string { return strings.ToLower(i.UpdatedBy.Name) },
}

func seedSortedKnowledge(t *testing.T, f *fixture, division, author uuid.UUID, editors []uuid.UUID, shareTo *uuid.UUID) []string {
	t.Helper()
	long := strings.Repeat("ż", 190)
	titles := []string{"alpha", "Alpha", "ALPHA", "beta", "Beta " + long, "beta " + long, "gamma", "gamma", "Delta", "zeta", "Éclair", "10"}
	kinds := []string{"sop", "note", "guide", "reference"}
	ids := make([]string, 0, len(titles))
	for i, title := range titles {
		id := uuid.NewV7()
		f.exec(t, f.tenant, `INSERT INTO knowledge_items (id, tenant_id, division_id, author_id, kind, title, status, published_at)
			VALUES ($1, $2, $3, $4, $5, $6, 'published', now())`, id, f.tenant, division, author, kinds[i%len(kinds)], title)
		if i%3 != 0 {
			vid := uuid.NewV7()
			f.exec(t, f.tenant, `INSERT INTO knowledge_document_versions (tenant_id, id, item_id, number, object_key, size_bytes, sha256, created_by, comment_group_ids)
				VALUES ($1, $2, $3, 1, 'tenants/' || $1::uuid || '/knowledge/' || $3::uuid || '/versions/' || $2::uuid, 1, sha256('x'), $4, '{}')`,
				f.tenant, vid, id, editors[i%len(editors)])
			f.exec(t, f.tenant, `INSERT INTO knowledge_documents (tenant_id, item_id, current_version_id, updated_by) VALUES ($1, $2, $3, $4)`,
				f.tenant, id, vid, editors[i%len(editors)])
		}
		if shareTo != nil {
			f.shareKnowledge(t, f.tenant, id, shareTo, nil)
		}
		ids = append(ids, id.String())
	}
	f.exec(t, f.tenant, `ALTER TABLE knowledge_items DISABLE TRIGGER knowledge_items_set_updated_at`)
	for i, id := range ids {
		f.exec(t, f.tenant, `UPDATE knowledge_items SET updated_at = timestamptz '2026-01-01' + $2 * interval '1 hour' WHERE id = $1`, uuid.MustParse(id), i/4)
	}
	f.exec(t, f.tenant, `SET CONSTRAINTS ALL IMMEDIATE`)
	f.exec(t, f.tenant, `ALTER TABLE knowledge_items ENABLE TRIGGER knowledge_items_set_updated_at`)
	return ids
}

func titleOrder(t *testing.T, f *fixture, direction string) []string {
	t.Helper()
	order := strings.TrimPrefix(direction, "_")
	var ids []string
	f.db.Seed(t, f.tenant, func(tx pgx.Tx) error {
		return tx.QueryRow(t.Context(), `SELECT array_agg(k.id::text ORDER BY lower(k.title) `+order+`, k.id `+order+`) FROM knowledge_items k
			JOIN divisions d ON d.id = k.division_id WHERE d.name = 'A' AND k.status = 'published'`).Scan(&ids)
	})
	return ids
}

func TestKnowledgeListsSortEveryColumn(t *testing.T) {
	t.Parallel()
	e := newCollabEnv(t)
	f := e.f
	ids := seedSortedKnowledge(t, f, e.divA, e.staffA, []uuid.UUID{e.staffA, e.staffC, e.mgr}, &e.divB)
	hidden := uuid.NewV7()
	f.exec(t, f.tenant, `INSERT INTO knowledge_items (id, tenant_id, division_id, author_id, kind, title, status) VALUES ($1, $2, $3, $4, 'note', 'beta', 'draft')`,
		hidden, f.tenant, e.divA, e.staffA)
	private := uuid.NewV7()
	f.exec(t, f.tenant, `INSERT INTO knowledge_items (id, tenant_id, division_id, author_id, kind, title, status, published_at) VALUES ($1, $2, $3, $4, 'note', 'beta', 'published', now())`,
		private, f.tenant, e.divB, e.staffB)
	slices.Sort(ids)

	for list, tc := range map[string]struct{ path, cookie string }{
		"division": {"/api/v1/knowledge?division_id=" + e.divA.String(), e.cCookie},
		"shared":   {"/api/v1/me/shared-knowledge?", e.bCookie},
	} {
		page := func(query string) sortedPage {
			t.Helper()
			return decodeOK[sortedPage](t, do(e.h, req(http.MethodGet, tc.path+query, tc.cookie, "")))
		}
		cursorOf := map[string]string{}
		for key, value := range knowledgeSortKeys {
			for _, direction := range []string{"_asc", "_desc"} {
				sort := key + direction
				whole := page("&limit=100&sort=" + sort).Items
				seen := make([]string, len(whole))
				for i, item := range whole {
					seen[i] = item.ID
					if item.UpdatedBy.ID == "" || item.UpdatedBy.Name == "" {
						t.Errorf("%s %s: %s has no updated_by", list, sort, item.Title)
					}
				}
				if got := slices.Sorted(slices.Values(seen)); !slices.Equal(got, ids) {
					t.Fatalf("%s %s lists %d items, want %d", list, sort, len(got), len(ids))
				}
				ordered := slices.IsSortedFunc(whole, func(a, b sortedItem) int {
					c := cmp.Or(strings.Compare(value(a), value(b)), strings.Compare(a.ID, b.ID))
					if direction == "_desc" {
						return -c
					}
					return c
				})
				if key == "title" {
					ordered = slices.Equal(seen, titleOrder(t, f, direction))
				}
				if !ordered {
					t.Errorf("%s %s is not in order: %+v", list, sort, whole)
				}
				var paged, back []string
				at := page("&limit=5&sort=" + sort)
				cursorOf[sort] = *at.NextCursor
				for {
					for _, item := range at.Items {
						paged = append(paged, item.ID)
					}
					if at.NextCursor == nil {
						break
					}
					at = page("&limit=5&sort=" + sort + "&cursor=" + url.QueryEscape(*at.NextCursor))
				}
				if !slices.Equal(paged, seen) {
					t.Errorf("%s %s: pages give %v, the whole list %v", list, sort, paged, seen)
				}
				for {
					page5 := make([]string, len(at.Items))
					for i, item := range at.Items {
						page5[i] = item.ID
					}
					back = append(page5, back...)
					if at.PrevCursor == nil {
						break
					}
					at = page("&limit=5&sort=" + sort + "&cursor=" + url.QueryEscape(*at.PrevCursor))
				}
				if !slices.Equal(back, seen) {
					t.Errorf("%s %s: pages backwards give %v, want %v", list, sort, back, seen)
				}
			}
		}
		for sort := range cursorOf {
			for other, cursor := range cursorOf {
				if sort != other {
					problemOf(t, do(e.h, req(http.MethodGet, tc.path+"&limit=5&sort="+sort+"&cursor="+url.QueryEscape(cursor), tc.cookie, "")),
						http.StatusBadRequest, httpx.CodeInvalidCursor)
				}
			}
		}
		if got := page("&limit=5").Items; !slices.Equal(got, page("&limit=5&sort=updated_at_desc").Items) {
			t.Errorf("%s: the default is not updated_at_desc", list)
		}
		for _, bad := range []string{"title", "-title", "body_asc", "TITLE_ASC", "title_asc;drop"} {
			if rw := do(e.h, req(http.MethodGet, tc.path+"&sort="+url.QueryEscape(bad), tc.cookie, "")); rw.Code != http.StatusBadRequest {
				t.Errorf("%s: sort=%s = %d", list, bad, rw.Code)
			}
		}
	}
}

func TestRecentKnowledgeNamesTheLastEditor(t *testing.T) {
	t.Parallel()
	w := newDocumentWorld(t)
	mustStatus(t, do(w.h, putContent(w.item, w.fixture.cookie, "1", richText("written by the admin"))), http.StatusOK)
	mustStatus(t, do(w.h, req(http.MethodPut, "/api/v1/me/recent-knowledge/"+w.id.String(), w.cookie, "")), http.StatusNoContent)
	recent := decodeOK[sortedPage](t, do(w.h, req(http.MethodGet, "/api/v1/me/recent-knowledge", w.cookie, "")))
	if len(recent.Items) != 1 || recent.Items[0].UpdatedBy.ID != w.admin.String() {
		t.Fatalf("recent: %+v", recent.Items)
	}
}
