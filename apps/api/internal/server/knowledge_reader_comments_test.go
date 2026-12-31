package server_test

import (
	"encoding/json/v2"
	"net/http"
	"strings"
	"testing"
	"uuid"

	"github.com/palemo/palemo/api/internal/api/handlers"
	"github.com/palemo/palemo/api/internal/knowledge"
	"github.com/palemo/palemo/api/internal/platform/httpx"
	"github.com/palemo/palemo/api/internal/platform/ratelimit"
	"github.com/palemo/palemo/api/internal/realtime"
	"github.com/palemo/palemo/api/internal/richdoc"
	"github.com/palemo/palemo/api/internal/server"
)

func passageBody(group string, passage richdoc.Passage) string {
	raw, err := json.Marshal(map[string]any{"group_id": group, "anchor_text": passage.Exact, "text": "please check", "passage": passage})
	if err != nil {
		panic(err)
	}
	return string(raw)
}

func passageComment(item, cookie, exact string) *http.Request {
	return dsIdem(http.MethodPost, item+"/comments", cookie, passageBody(dsKey(), richdoc.Passage{Exact: exact}))
}

func (w *documentWorld) commentAs(t *testing.T, cookie, exact string) threadComment {
	t.Helper()
	return decodeAs[threadComment](t, do(w.h, passageComment(w.item, cookie, exact)), http.StatusCreated)
}

func (w *documentWorld) commentsAs(t *testing.T, cookie string) map[string]threadComment {
	t.Helper()
	list := decodeOK[struct {
		Items []threadComment `json:"items"`
	}](t, do(w.h, req(http.MethodGet, w.item+"/comments?limit=100", cookie, ""))).Items
	out := map[string]threadComment{}
	for _, c := range list {
		out[c.ID] = c
	}
	return out
}

type readerWorld struct {
	*documentWorld
	peer, shared, team       string
	peerID, sharedID, teamID uuid.UUID
	divB, teamC              uuid.UUID
}

func newReaderWorld(t *testing.T) *readerWorld {
	t.Helper()
	r := &readerWorld{documentWorld: newDocumentWorld(t)}
	f := r.fixture
	person := func(name string) (uuid.UUID, string) {
		id := f.addUser(t, f.tenant, name+"@example.test", "")
		return id, f.login(t, id)
	}
	r.peerID, r.peer = person("peer")
	f.addMember(t, f.tenant, r.div, r.peerID, "staff")
	r.divB = f.seedDivision(t, f.tenant, "B")
	r.sharedID, r.shared = person("shared")
	f.addMember(t, f.tenant, r.divB, r.sharedID, "staff")
	f.shareKnowledge(t, f.tenant, r.id, &r.divB, nil)
	r.teamID, r.team = person("team")
	r.teamC = f.seedTeam(t, f.tenant, f.seedDivision(t, f.tenant, "C"), "C Team", r.teamID)
	f.shareKnowledge(t, f.tenant, r.id, nil, &r.teamC)
	return r
}

func TestReadersCommentWithoutChangingTheDocument(t *testing.T) {
	t.Parallel()
	w := newReaderWorld(t)
	w.save(t, richText("The target of the division"))
	mustStatus(t, do(w.h, autosaveContent(w.item, w.cookie, w.version(t), richText("The new target of the division"))), http.StatusOK)
	stored := func() string {
		rw := do(w.h, req(http.MethodGet, w.item+"/document/content", w.cookie, ""))
		return rw.Header().Get("ETag") + rw.Body.String()
	}
	objects, versions, content, version := w.objectKeys(t, w.prefix()), len(w.versions(t)), stored(), w.version(t)
	updated := w.countRows(t, w.tenant, `SELECT (extract(epoch FROM updated_at) * 1000000)::bigint FROM knowledge_items WHERE id = $1`, w.id)

	var threads []threadComment
	for who, cookie := range map[string]string{"division member": w.peer, "shared division": w.shared, "shared team": w.team} {
		detail := decodeOK[struct {
			Permissions struct {
				CanEdit    bool `json:"can_edit"`
				CanComment bool `json:"can_comment"`
			} `json:"permissions"`
		}](t, do(w.h, req(http.MethodGet, w.item, cookie, "")))
		if detail.Permissions.CanEdit || !detail.Permissions.CanComment {
			t.Errorf("%s: permissions %+v", who, detail.Permissions)
		}
		passage := richdoc.Passage{Exact: "new target", Prefix: "The ", Suffix: " of"}
		c := decodeAs[threadComment](t, do(w.h, dsIdem(http.MethodPost, w.item+"/comments", cookie, passageBody(dsKey(), passage))), http.StatusCreated)
		if c.Detached || c.Passage == nil || *c.Passage != passage || !c.CanEdit || !c.CanDelete || !c.CanResolve || c.Anchor == nil || *c.Anchor != "new target" {
			t.Errorf("%s: %+v", who, c)
		}
		mustStatus(t, do(w.h, dsIdem(http.MethodPost, w.item+"/comments/"+c.ID+"/replies", cookie, `{"text":"more"}`)), http.StatusCreated)
		edited := decodeAs[threadComment](t, do(w.h, ifMatchReq(http.MethodPatch, w.item+"/comments/"+c.ID, cookie, "1", "", `{"text":"changed"}`)), http.StatusOK)
		if edited.Text != "changed" || edited.Passage == nil {
			t.Errorf("%s: edited %+v", who, edited)
		}
		for _, action := range []string{"/resolve", "/reopen"} {
			mustStatus(t, do(w.h, dsIdem(http.MethodPost, w.item+"/comments/"+c.ID+action, cookie, "")), http.StatusOK)
		}
		threads = append(threads, c)
	}
	if got := stored(); got != content || w.version(t) != version || len(w.versions(t)) != versions || len(w.objectKeys(t, w.prefix())) != len(objects) {
		t.Fatalf("a reader's comments changed the document: %s, version %s, %d versions, objects %v", got, w.version(t), len(w.versions(t)), w.objectKeys(t, w.prefix()))
	}
	if n := w.countRows(t, w.tenant, `SELECT (extract(epoch FROM updated_at) * 1000000)::bigint FROM knowledge_items WHERE id = $1`, w.id); n != updated {
		t.Fatal("a comment changed when the item was last updated")
	}
	if n := w.detail(t).OpenCommentCount; n != 3 {
		t.Fatalf("open comments = %d", n)
	}
	mustStatus(t, do(w.h, autosaveContent(w.item, w.cookie, version, richText("The new target of the division today"))), http.StatusOK)

	seen := w.commentsAs(t, w.cookie)
	for _, c := range threads {
		if got := seen[c.ID]; got.Passage == nil || got.Detached || !got.CanDelete || !got.CanResolve || got.CanEdit {
			t.Errorf("as the writer sees it: %+v", got)
		}
	}
	for _, c := range w.commentsAs(t, w.peer) {
		own := c.AuthorID != nil && *c.AuthorID == w.peerID.String()
		if c.CanEdit != own || c.CanDelete != own || c.CanResolve != (own && c.ParentID == nil) {
			t.Errorf("as a reader sees it (own %v): %+v", own, c)
		}
	}
	mustStatus(t, do(w.h, req(http.MethodDelete, w.item+"/comments/"+threads[0].ID, w.cookie, "")), http.StatusNoContent)

	var actions []string
	for _, action := range []string{"add_comment", "reply_comment", "edit_comment", "resolve_comment", "reopen_comment"} {
		if n := w.countRows(t, w.tenant, `SELECT count(DISTINCT actor_id) FROM audit_events WHERE action = $1 AND entity_id = $2 AND actor_id = ANY($3) AND request_id IS NOT NULL`,
			"knowledge_item."+action, w.id, []uuid.UUID{w.peerID, w.sharedID, w.teamID}); n != 3 {
			actions = append(actions, action)
		}
	}
	if len(actions) != 0 {
		t.Errorf("not audited for every reader: %v", actions)
	}
	if n := w.countRows(t, w.tenant, `SELECT count(*) FROM audit_events WHERE coalesce(before::text, '') || coalesce(after::text, '') ~ 'please check|new target'`); n != 0 {
		t.Errorf("%d audit rows contain the comment or its passage", n)
	}
}

func TestReadersKeepToTheirOwnComments(t *testing.T) {
	t.Parallel()
	w := newReaderWorld(t)
	w.save(t, markedText("passage", "g1"))
	comments := w.item + "/comments"
	writers := w.comment(t, "g1").ID
	peers, own := w.commentAs(t, w.peer, "passage").ID, w.commentAs(t, w.shared, "passage").ID
	reply := decodeAs[threadComment](t, do(w.h, dsIdem(http.MethodPost, comments+"/"+own+"/replies", w.peer, `{"text":"seen"}`)), http.StatusCreated).ID
	for _, id := range []string{writers, peers, reply} {
		problemOf(t, do(w.h, ifMatchReq(http.MethodPatch, comments+"/"+id, w.shared, "1", "", `{"text":"x"}`)), http.StatusForbidden, httpx.CodeForbidden)
		problemOf(t, do(w.h, req(http.MethodDelete, comments+"/"+id, w.shared, "")), http.StatusForbidden, httpx.CodeForbidden)
	}
	for _, id := range []string{writers, peers} {
		for _, action := range []string{"/resolve", "/reopen"} {
			problemOf(t, do(w.h, dsIdem(http.MethodPost, comments+"/"+id+action, w.shared, "")), http.StatusForbidden, httpx.CodeForbidden)
		}
	}
	if c := w.commentsAs(t, w.shared)[own]; c.CanDelete || !c.CanEdit || !c.CanResolve {
		t.Fatalf("a comment others replied to: %+v", c)
	}
	problemOf(t, do(w.h, req(http.MethodDelete, comments+"/"+own, w.shared, "")), http.StatusConflict, knowledge.CodeCommentAnswered)
	mustStatus(t, do(w.h, req(http.MethodDelete, comments+"/"+reply, w.peer, "")), http.StatusNoContent)
	mustStatus(t, do(w.h, req(http.MethodDelete, comments+"/"+own, w.shared, "")), http.StatusNoContent)
	mustStatus(t, do(w.h, req(http.MethodDelete, comments+"/"+peers, w.fixture.cookie, "")), http.StatusNoContent)
	if left := w.commentsAs(t, w.cookie); len(left) != 1 {
		t.Fatalf("left: %+v", left)
	}
}

func TestReadersCannotCommentAfterTheirAccessEnds(t *testing.T) {
	t.Parallel()
	for name, end := range map[string]struct {
		change func(t *testing.T, w *readerWorld)
		status int
		code   string
	}{
		"share removed": {func(t *testing.T, w *readerWorld) {
			w.exec(t, w.tenant, `DELETE FROM knowledge_shares WHERE item_id = $1`, w.id)
		}, http.StatusNotFound, httpx.CodeNotFound},
		"left the division": {func(t *testing.T, w *readerWorld) {
			w.exec(t, w.tenant, `DELETE FROM division_members WHERE user_id = $1`, w.sharedID)
		}, http.StatusNotFound, httpx.CodeNotFound},
		"withdrawn": {func(t *testing.T, w *readerWorld) {
			w.exec(t, w.tenant, `UPDATE knowledge_items SET status = 'draft', published_at = NULL WHERE id = $1`, w.id)
		}, http.StatusNotFound, httpx.CodeNotFound},
		"deleted": {func(t *testing.T, w *readerWorld) {
			mustStatus(t, do(w.h, ifMatchReq(http.MethodDelete, w.item, w.cookie, w.version(t), "", "")), http.StatusNoContent)
		}, http.StatusNotFound, httpx.CodeNotFound},
		"division archived": {func(t *testing.T, w *readerWorld) {
			w.exec(t, w.tenant, `UPDATE divisions SET archived_at = now() WHERE id = $1`, w.div)
		}, http.StatusConflict, "division_archived"},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			w := newReaderWorld(t)
			w.save(t, richText("passage"))
			own := w.item + "/comments/" + w.commentAs(t, w.shared, "passage").ID
			end.change(t, w)
			for op, r := range map[string]*http.Request{
				"comment":         passageComment(w.item, w.shared, "passage"),
				"missing passage": passageComment(w.item, w.shared, "secret words"),
				"reply":           dsIdem(http.MethodPost, own+"/replies", w.shared, `{"text":"x"}`),
				"edit":            ifMatchReq(http.MethodPatch, own, w.shared, "1", "", `{"text":"x"}`),
				"resolve":         dsIdem(http.MethodPost, own+"/resolve", w.shared, ""),
				"delete":          req(http.MethodDelete, own, w.shared, ""),
			} {
				want, code := end.status, end.code
				if op == "missing passage" && name == "division archived" {
					want, code = http.StatusUnprocessableEntity, knowledge.CodeCommentPassage
				}
				if rw := do(w.h, r); rw.Code != want || !strings.Contains(rw.Body.String(), code) {
					t.Errorf("%s = %d %s, want %d %s", op, rw.Code, rw.Body, want, code)
				}
			}
			if n := w.countRows(t, w.tenant, `SELECT count(*) FROM knowledge_document_comments WHERE item_id = $1`, w.id); n != 1 {
				t.Errorf("%d comments", n)
			}
		})
	}
}

func TestCommentsNeedAPassageThatIsThere(t *testing.T) {
	t.Parallel()
	w := newReaderWorld(t)
	comments := w.item + "/comments"
	send := func(cookie, body string) (int, string) {
		rw := do(w.h, dsIdem(http.MethodPost, comments, cookie, body))
		return rw.Code, rw.Body.String()
	}
	refused := func(what, cookie, body string, status int, code string) {
		t.Helper()
		if got, answer := send(cookie, body); got != status || !strings.Contains(answer, code) {
			t.Errorf("%s = %d %s, want %d %s", what, got, answer, status, code)
		}
	}
	const bare = `{"group_id":"loose","anchor_text":"a","text":"b"}`
	missing := knowledge.CodeCommentPassage
	refused("a document without content", w.peer, passageBody("g", richdoc.Passage{Exact: "x"}), http.StatusUnprocessableEntity, missing)
	refused("a mark without content", w.cookie, bare, http.StatusUnprocessableEntity, missing)
	w.save(t, markedText("word word", "g1"))
	for what, p := range map[string]richdoc.Passage{
		"other words":    {Exact: "words"},
		"wrong context":  {Exact: "word", Prefix: "the "},
		"a third place":  {Exact: "word", Nth: 2},
		"another letter": {Exact: "Word"},
	} {
		refused(what, w.peer, passageBody("g", p), http.StatusUnprocessableEntity, missing)
	}
	refused("a mark that is not in the content", w.cookie, bare, http.StatusUnprocessableEntity, missing)
	refused("a reader without a passage", w.peer, bare, http.StatusForbidden, httpx.CodeForbidden)
	refused("a reader who names a mark", w.peer, `{"group_id":"g1","anchor_text":"a","text":"b"}`, http.StatusForbidden, httpx.CodeForbidden)
	refused("the id of a mark in the content", w.peer, passageBody("g1", richdoc.Passage{Exact: "word"}), http.StatusConflict, knowledge.CodeCommentGroupTaken)
	for what, body := range map[string]string{
		"empty":          passageBody("g", richdoc.Passage{}),
		"too long":       passageBody("g", richdoc.Passage{Exact: strings.Repeat("a", 1001)}),
		"long context":   passageBody("g", richdoc.Passage{Exact: "word", Prefix: strings.Repeat("a", 65)}),
		"negative place": passageBody("g", richdoc.Passage{Exact: "word", Nth: -1}),
		"huge place":     passageBody("g", richdoc.Passage{Exact: "word", Nth: 1_000_001}),
		"extra member":   `{"group_id":"g","anchor_text":"a","text":"b","passage":{"exact":"word","prefix":"","suffix":"","nth":0,"html":"<b>"}}`,
	} {
		if got, answer := send(w.peer, body); got/100 != 4 {
			t.Errorf("%s = %d %s", what, got, answer)
		}
	}
	if n := len(w.comments(t)); n != 0 {
		t.Fatalf("%d comments were stored", n)
	}

	body := passageBody("mine", richdoc.Passage{Exact: "word", Nth: 1})
	first := do(w.h, knowIdem(req(http.MethodPost, comments, w.peer, body), "reader-key"))
	mustStatus(t, first, http.StatusCreated)
	if again := do(w.h, knowIdem(req(http.MethodPost, comments, w.peer, body), "reader-key")); again.Code != http.StatusCreated || again.Body.String() != first.Body.String() {
		t.Fatalf("replay = %d %s", again.Code, again.Body)
	}
	w.save(t, richText("two  spaces"))
	if got, answer := send(w.peer, passageBody("blank", richdoc.Passage{Exact: "  "})); got != http.StatusUnprocessableEntity {
		t.Errorf("only spaces = %d %s", got, answer)
	}
	w.save(t, markedText("word word", "g1"))
	refused("a taken id", w.shared, body, http.StatusConflict, knowledge.CodeCommentGroupTaken)
	if n := len(w.comments(t)); n != 1 {
		t.Fatalf("%d comments after a replay", n)
	}
}

func TestAWritersSaveTakesOverAReadersPassage(t *testing.T) {
	t.Parallel()
	w := newReaderWorld(t)
	w.save(t, richText("one passage here"))
	c := w.commentAs(t, w.shared, "passage")
	state := func() threadComment { t.Helper(); return w.commentsAs(t, w.shared)[c.ID] }
	w.save(t, richText("one other passage here"))
	if got := state(); got.Passage == nil || got.Detached {
		t.Fatalf("a save without the mark: %+v", got)
	}
	marked := richDoc(`{"type":"paragraph","content":[{"type":"text","text":"one "},{"type":"text","text":"passage","marks":[{"type":"comment","attrs":{"id":"` + *c.GroupID + `"}}]}]}`)
	mustStatus(t, do(w.h, autosaveContent(w.item, w.cookie, w.version(t), marked)), http.StatusOK)
	if got := state(); got.Passage != nil || got.Detached || got.Version != c.Version {
		t.Fatalf("a save with the mark: %+v", got)
	}
	w.save(t, richText("one"))
	if got := state(); got.Passage != nil || !got.Detached {
		t.Fatalf("a save that removed the passage: %+v", got)
	}

	second := w.commentAs(t, w.peer, "one")
	file := do(w.h, req(http.MethodGet, w.item+"/document", w.team, ""))
	mustStatus(t, file, http.StatusOK)
	again, err := richdoc.Import(t.Context(), file.Body.Bytes())
	if err != nil {
		t.Fatal(err)
	}
	if len(again.Comments) != 2 || again.Comments[0].Anchor != nil || again.Comments[1].Anchor == nil || *again.Comments[1].Anchor != "one" {
		t.Fatalf("comments in the Word file: %+v", again.Comments)
	}
	if got := w.commentsAs(t, w.peer)[second.ID]; got.Passage == nil {
		t.Fatal("a download changed the comment")
	}
}

func TestReaderCommentsShareTheCommentLimit(t *testing.T) {
	t.Parallel()
	w := newReaderWorld(t)
	w.save(t, richText("passage"))
	w.h = w.handler(t, handlers.New(w.deps()), server.Options{Limiter: ratelimit.New(ratelimit.Options{})})
	for i := range ratelimit.Comment.Quota {
		if rw := do(w.h, passageComment(w.item, w.peer, "missing")); rw.Code != http.StatusUnprocessableEntity {
			t.Fatalf("comment %d = %d %s", i, rw.Code, rw.Body)
		}
	}
	problemOf(t, do(w.h, passageComment(w.item, w.peer, "passage")), http.StatusTooManyRequests, httpx.CodeRateLimited)
	mustStatus(t, do(w.h, passageComment(w.item, w.shared, "passage")), http.StatusCreated)
}

func TestReaderCommentsAreSignalled(t *testing.T) {
	t.Parallel()
	k := newKnowledgeStream(t, "published")
	k.reaches(t, realtime.EventKnowledgeChanged, "a new item", "author", "colleague", "manager", "admin")
	mustStatus(t, do(k.h, autosaveContent(k.item, k.aCookie, "1", richText("passage"))), http.StatusOK)
	k.reaches(t, realtime.EventKnowledgeChanged, "a save", "author", "colleague", "manager", "admin")
	c := decodeAs[threadComment](t, do(k.h, passageComment(k.item, k.cCookie, "passage")), http.StatusCreated)
	k.reaches(t, realtime.EventKnowledgeComments, "a reader's comment", "author", "colleague", "manager", "admin")
	mustStatus(t, do(k.h, dsIdem(http.MethodPost, k.item+"/comments/"+c.ID+"/resolve", k.cCookie, "")), http.StatusOK)
	k.reaches(t, realtime.EventKnowledgeComments, "a resolved comment", "author", "colleague", "manager", "admin")
	mustStatus(t, do(k.h, passageComment(k.item, k.cCookie, "passage")), http.StatusCreated)
	k.reaches(t, realtime.EventKnowledgeChanged, "a comment that leaves the document alone")
}
