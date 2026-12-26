package server_test

import (
	"net/http"
	"net/url"
	"slices"
	"testing"

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/docx"
	dt "github.com/palemo/palemo/v2/api/internal/docx/docxtest"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/server"
)

type commentPage struct {
	Items []struct {
		ID         string  `json:"id"`
		ParentID   *string `json:"parent_id"`
		Author     string  `json:"author"`
		CreatedAt  *string `json:"created_at"`
		Text       string  `json:"text"`
		Resolved   bool    `json:"resolved"`
		Detached   bool    `json:"detached"`
		AnchorText *string `json:"anchor_text"`
	} `json:"items"`
	NextCursor *string `json:"next_cursor"`
	PrevCursor *string `json:"prev_cursor"`
}

type commentCount struct {
	Version          int32 `json:"version"`
	OpenCommentCount int32 `json:"open_comment_count"`
}

func docWithComments() []byte {
	const nsC = `xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml"`
	c := func(id, para, text string) string {
		return `<w:comment w:id="` + id + `" w:author="Rina Penulis" w:date="2026-12-15T07:20:24Z"><w:p w14:paraId="` + para + `"><w:r><w:t>` + text + `</w:t></w:r></w:p></w:comment>`
	}
	return dt.Zip(dt.ContentTypes(false), dt.RootRels(),
		dt.DocumentRels(`<Relationship Id="rIdC" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/comments" Target="comments.xml"/>`+
			`<Relationship Id="rIdX" Type="http://schemas.microsoft.com/office/2011/relationships/commentsExtended" Target="commentsExtended.xml"/>`),
		dt.Document(`<w:p><w:commentRangeStart w:id="0"/><w:r><w:t>Target kinerja</w:t></w:r><w:commentRangeEnd w:id="0"/></w:p>`+
			`<w:p><w:commentRangeStart w:id="1"/><w:r><w:t>Judul</w:t></w:r><w:commentRangeEnd w:id="1"/></w:p>`),
		dt.Part{Name: "word/comments.xml", Data: []byte(`<w:comments ` + nsC + `>` + c("0", "A1", "Mohon dicek") + c("1", "B1", "Sudah") + c("2", "C1", "Balasan") + `</w:comments>`)},
		dt.Part{Name: "word/commentsExtended.xml", Data: []byte(`<w15:commentsEx xmlns:w15="http://schemas.microsoft.com/office/word/2012/wordml">` +
			`<w15:commentEx w15:paraId="A1" w15:done="0"/><w15:commentEx w15:paraId="B1" w15:done="1"/><w15:commentEx w15:paraId="C1" w15:paraIdParent="A1" w15:done="0"/></w15:commentsEx>`)})
}

func TestImportedKnowledgeCommentsVisibleAndFiltered(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	divA := f.seedDivision(t, f.tenant, "A")
	author := f.addUser(t, f.tenant, "author@example.test", "staff")
	peer := f.addUser(t, f.tenant, "peer@example.test", "staff")
	manager := f.addUser(t, f.tenant, "manager@example.test", "manager")
	f.seedTeam(t, f.tenant, divA, "A Team", author, peer)
	ac, pc, mc := f.login(t, author), f.login(t, peer), f.login(t, manager)
	listA := "/api/v1/knowledge?division_id=" + divA.String()
	other := f.db.SeedTenant(t, "Other")
	foreign := f.addUser(t, other, "x@other.test", "admin")
	fc := f.loginIn(t, other, foreign)

	w := do(h, knowIdem(req(http.MethodPost, "/api/v1/knowledge", ac, `{"division_id":"`+divA.String()+`","status":"draft","kind":"sop"}`), "c-create"))
	created := decodeAs[draftDetail](t, w, http.StatusCreated)
	item := w.Header().Get("Location")
	comments := item + "/comments"
	list := func(cookie, query string) commentPage {
		t.Helper()
		return decodeOK[commentPage](t, do(h, req(http.MethodGet, comments+query, cookie, "")))
	}
	filtered := func(cookie, query string) bool {
		t.Helper()
		return slices.Contains(listIDs(t, do(h, req(http.MethodGet, listA+"&has_open_comments=true"+query, cookie, ""))), created.ID)
	}

	if empty := list(ac, ""); len(empty.Items) != 0 || empty.NextCursor != nil {
		t.Fatalf("no document: %+v", empty)
	}

	w = do(h, putDoc(item+"/document", ac, "1", docx.MediaDocx, docWithComments()))
	if c := decodeAs[commentCount](t, w, http.StatusOK); c.OpenCommentCount != 1 {
		t.Fatalf("import open_comment_count = %d: %s", c.OpenCommentCount, w.Body)
	}
	if c := decodeOK[commentCount](t, do(h, req(http.MethodGet, item, ac, ""))); c.OpenCommentCount != 1 {
		t.Fatalf("detail open_comment_count = %d", c.OpenCommentCount)
	}

	all := list(ac, "")
	if len(all.Items) != 3 {
		t.Fatalf("comments = %+v", all)
	}
	first, resolved, reply := all.Items[0], all.Items[1], all.Items[2]
	if first.Author != "Rina Penulis" || first.Text != "Mohon dicek" || first.Resolved || first.ParentID != nil ||
		first.AnchorText == nil || *first.AnchorText != "Target kinerja" || first.CreatedAt == nil {
		t.Fatalf("first = %+v", first)
	}
	if !resolved.Resolved || resolved.Text != "Sudah" || reply.ParentID == nil || *reply.ParentID != first.ID || reply.Resolved || reply.AnchorText != nil {
		t.Fatalf("resolved/reply = %+v %+v", resolved, reply)
	}
	if open := list(ac, "?resolved=false"); len(open.Items) != 2 || open.Items[0].ID != first.ID || open.Items[1].ID != reply.ID {
		t.Fatalf("open = %+v", open)
	}
	if done := list(ac, "?resolved=true"); len(done.Items) != 1 || done.Items[0].ID != resolved.ID {
		t.Fatalf("resolved = %+v", done)
	}

	p1 := list(ac, "?limit=2")
	if len(p1.Items) != 2 || p1.NextCursor == nil || p1.PrevCursor != nil {
		t.Fatalf("page 1 = %+v", p1)
	}
	p2 := list(ac, "?limit=2&cursor="+url.QueryEscape(*p1.NextCursor))
	if len(p2.Items) != 1 || p2.Items[0].ID != reply.ID || p2.NextCursor != nil || p2.PrevCursor == nil {
		t.Fatalf("page 2 = %+v", p2)
	}
	if back := list(ac, "?limit=2&cursor="+url.QueryEscape(*p2.PrevCursor)); len(back.Items) != 2 || back.Items[0].ID != first.ID {
		t.Fatalf("back = %+v", back)
	}
	problemOf(t, do(h, req(http.MethodGet, comments+"?resolved=false&limit=2&cursor="+url.QueryEscape(*p1.NextCursor), ac, "")),
		http.StatusBadRequest, httpx.CodeInvalidCursor)

	for name, c := range map[string]string{"division peer": pc, "manager": mc, "other tenant": fc} {
		problemOf(t, do(h, req(http.MethodGet, comments, c, "")), http.StatusNotFound, httpx.CodeNotFound)
		if c == fc {
			problemOf(t, do(h, req(http.MethodGet, listA+"&has_open_comments=true", c, "")), http.StatusNotFound, httpx.CodeNotFound)
			continue
		}
		if filtered(c, "") {
			t.Errorf("%s: filter lists another user's draft", name)
		}
	}
	if !filtered(ac, "") || !filtered(ac, "&status=draft") {
		t.Fatal("author: has_open_comments misses the draft")
	}

	w = do(h, ifMatchReq(http.MethodPatch, item, ac, "2", "", `{"status":"published"}`))
	published := decodeAs[commentCount](t, w, http.StatusOK)
	if published.OpenCommentCount != 1 {
		t.Fatalf("publish: %s", w.Body)
	}
	for _, c := range []string{pc, mc} {
		if p := list(c, ""); len(p.Items) != 3 {
			t.Fatalf("published comments = %+v", p)
		}
		if !filtered(c, "") {
			t.Error("filter misses the published item")
		}
	}
	problemOf(t, do(h, req(http.MethodGet, comments, fc, "")), http.StatusNotFound, httpx.CodeNotFound)

	w = do(h, autosaveContent(item, ac, itoa(published.Version), canvasText("no comments")))
	session := decodeAs[commentCount](t, w, http.StatusOK)
	if p := list(ac, ""); session.OpenCommentCount != 1 || len(p.Items) != 3 || !p.Items[0].Detached {
		t.Fatalf("comments belong to the item, also when their passage is gone: %d %+v", session.OpenCommentCount, p)
	}
	w = do(h, ifMatchReq(http.MethodPost, item+"/document/versions", ac, itoa(session.Version), "c-version", `{"name":"Review"}`))
	kept := decodeAs[commentCount](t, w, http.StatusOK)
	if p := list(ac, ""); kept.OpenCommentCount != 1 || len(p.Items) != 3 || !p.Items[0].Detached {
		t.Fatalf("comments after promotion: %d %+v", kept.OpenCommentCount, p)
	}
	versions := decodeOK[versionPage](t, do(h, req(http.MethodGet, item+"/document/versions", ac, "")))
	if len(versions.Items) != 2 {
		t.Fatalf("versions: %+v", versions)
	}
	w = do(h, ifMatchReq(http.MethodPost, item+"/document/versions/"+versions.Items[1].ID+"/restore", ac, itoa(kept.Version), "c-restore", ""))
	if r, p := decodeAs[commentCount](t, w, http.StatusOK), list(ac, ""); r.OpenCommentCount != 1 || len(p.Items) != 3 || p.Items[0].Detached {
		t.Fatalf("comments after restore: %d %+v", r.OpenCommentCount, p)
	}

	mustStatus(t, do(h, dsIdem(http.MethodPost, comments+"/"+first.ID+"/resolve", ac, "")), http.StatusOK)
	for _, c := range []string{ac, pc} {
		if filtered(c, "") {
			t.Error("filter lists an item without open comments")
		}
	}
	if p := list(ac, "?resolved=false"); len(p.Items) != 0 {
		t.Fatalf("open comments after resolve = %+v", p)
	}
}
