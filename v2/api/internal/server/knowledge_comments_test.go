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

func TestKnowledgeCommentsExtractedVisibleAndFiltered(t *testing.T) {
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

	empty := decodeOK[commentPage](t, do(h, req(http.MethodGet, comments, ac, "")))
	if len(empty.Items) != 0 || empty.NextCursor != nil {
		t.Fatalf("no document: %+v", empty)
	}

	w = do(h, putDoc(item+"/document?autosave=true", ac, "1", docx.MediaDocx, docWithComments()))
	if c := decodeAs[commentCount](t, w, http.StatusOK); c.OpenCommentCount != 1 {
		t.Fatalf("autosave open_comment_count = %d: %s", c.OpenCommentCount, w.Body)
	}
	if c := decodeOK[commentCount](t, do(h, req(http.MethodGet, item, ac, ""))); c.OpenCommentCount != 1 {
		t.Fatalf("detail open_comment_count = %d", c.OpenCommentCount)
	}

	all := decodeOK[commentPage](t, do(h, req(http.MethodGet, comments, ac, "")))
	if len(all.Items) != 3 {
		t.Fatalf("comments = %+v", all)
	}
	first, resolved, reply := all.Items[0], all.Items[1], all.Items[2]
	if first.ID != "0" || first.Author != "Rina Penulis" || first.Text != "Mohon dicek" || first.Resolved || first.ParentID != nil ||
		first.AnchorText == nil || *first.AnchorText != "Target kinerja" || first.CreatedAt == nil {
		t.Fatalf("first = %+v", first)
	}
	if !resolved.Resolved || reply.ParentID == nil || *reply.ParentID != "0" || reply.Resolved || reply.AnchorText != nil {
		t.Fatalf("resolved/reply = %+v %+v", resolved, reply)
	}
	open := decodeOK[commentPage](t, do(h, req(http.MethodGet, comments+"?resolved=false", ac, "")))
	if len(open.Items) != 2 || open.Items[0].ID != "0" || open.Items[1].ID != "2" {
		t.Fatalf("open = %+v", open)
	}
	done := decodeOK[commentPage](t, do(h, req(http.MethodGet, comments+"?resolved=true", ac, "")))
	if len(done.Items) != 1 || done.Items[0].ID != "1" {
		t.Fatalf("resolved = %+v", done)
	}

	p1 := decodeOK[commentPage](t, do(h, req(http.MethodGet, comments+"?limit=2", ac, "")))
	if len(p1.Items) != 2 || p1.NextCursor == nil || p1.PrevCursor != nil {
		t.Fatalf("page 1 = %+v", p1)
	}
	p2 := decodeOK[commentPage](t, do(h, req(http.MethodGet, comments+"?limit=2&cursor="+url.QueryEscape(*p1.NextCursor), ac, "")))
	if len(p2.Items) != 1 || p2.Items[0].ID != "2" || p2.NextCursor != nil || p2.PrevCursor == nil {
		t.Fatalf("page 2 = %+v", p2)
	}
	back := decodeOK[commentPage](t, do(h, req(http.MethodGet, comments+"?limit=2&cursor="+url.QueryEscape(*p2.PrevCursor), ac, "")))
	if len(back.Items) != 2 || back.Items[0].ID != "0" {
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
		if slices.Contains(listIDs(t, do(h, req(http.MethodGet, listA+"&has_open_comments=true", c, ""))), created.ID) {
			t.Errorf("%s: filter lists another user's draft", name)
		}
	}
	if !slices.Contains(listIDs(t, do(h, req(http.MethodGet, listA+"&has_open_comments=true", ac, ""))), created.ID) {
		t.Fatal("author: has_open_comments misses the draft")
	}
	if !slices.Contains(listIDs(t, do(h, req(http.MethodGet, listA+"&status=draft&has_open_comments=true", ac, ""))), created.ID) {
		t.Fatal("author: status=draft&has_open_comments misses the draft")
	}

	w = do(h, ifMatchReq(http.MethodPatch, item, ac, "2", "", `{"status":"published"}`))
	published := decodeAs[commentCount](t, w, http.StatusOK)
	if published.OpenCommentCount != 1 {
		t.Fatalf("publish: %s", w.Body)
	}
	for _, c := range []string{pc, mc} {
		if p := decodeOK[commentPage](t, do(h, req(http.MethodGet, comments, c, ""))); len(p.Items) != 3 {
			t.Fatalf("published comments = %+v", p)
		}
		if !slices.Contains(listIDs(t, do(h, req(http.MethodGet, listA+"&has_open_comments=true", c, ""))), created.ID) {
			t.Error("filter misses the published item")
		}
		if !slices.Contains(listIDs(t, do(h, req(http.MethodGet, "/api/v1/knowledge?division_id="+divA.String()+"&has_open_comments=true", c, ""))), created.ID) {
			t.Error("scoped filter misses the published item")
		}
	}
	problemOf(t, do(h, req(http.MethodGet, comments, fc, "")), http.StatusNotFound, httpx.CodeNotFound)

	w = do(h, ifMatchReq(http.MethodPost, item+"/document/versions", ac, itoa(published.Version), "c-version", `{"name":"Review"}`))
	kept := decodeAs[commentCount](t, w, http.StatusOK)
	if kept.OpenCommentCount != 1 {
		t.Fatalf("named version: %s", w.Body)
	}
	if p := decodeOK[commentPage](t, do(h, req(http.MethodGet, comments, ac, ""))); len(p.Items) != 3 {
		t.Fatalf("comments after promotion = %+v", p)
	}

	w = do(h, putDoc(item+"/document?autosave=true", ac, itoa(kept.Version), docx.MediaDocx, dt.Minimal("no comments")))
	clean := decodeAs[commentCount](t, w, http.StatusOK)
	if clean.OpenCommentCount != 0 {
		t.Fatalf("clean autosave: %s", w.Body)
	}
	if p := decodeOK[commentPage](t, do(h, req(http.MethodGet, comments, ac, ""))); len(p.Items) != 0 {
		t.Fatalf("working copy without comments still lists = %+v", p)
	}
	for _, c := range []string{ac, pc} {
		if slices.Contains(listIDs(t, do(h, req(http.MethodGet, listA+"&has_open_comments=true", c, ""))), created.ID) {
			t.Error("filter lists an item without open comments")
		}
	}

	versions := decodeOK[versionPage](t, do(h, req(http.MethodGet, item+"/document/versions", ac, "")))
	if len(versions.Items) == 0 {
		t.Fatal("no versions")
	}
	w = do(h, ifMatchReq(http.MethodPost, item+"/document/versions/"+versions.Items[0].ID+"/restore", ac, itoa(clean.Version), "c-restore", ""))
	if r := decodeAs[commentCount](t, w, http.StatusOK); r.OpenCommentCount != 1 {
		t.Fatalf("restore: %s", w.Body)
	}
	if p := decodeOK[commentPage](t, do(h, req(http.MethodGet, comments, ac, ""))); len(p.Items) != 3 {
		t.Fatalf("comments after restore = %+v", p)
	}
}
