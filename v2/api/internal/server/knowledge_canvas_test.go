package server_test

import (
	"bytes"
	"context"
	"encoding/json/jsontext"
	"encoding/json/v2"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"
	"uuid"

	"github.com/palemo/palemo/v2/api/internal/api/apicodec"
	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/canvasdoc"
	"github.com/palemo/palemo/v2/api/internal/docx"
	dt "github.com/palemo/palemo/v2/api/internal/docx/docxtest"
	"github.com/palemo/palemo/v2/api/internal/knowledge"
	"github.com/palemo/palemo/v2/api/internal/objectstore"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/server"
)

func (f *fixture) canvasHandler(t *testing.T) http.Handler {
	t.Helper()
	return f.handler(t, handlers.New(f.deps()), server.Options{})
}

func canvasDoc(elements string) string {
	return `{"version":"1.3.6","data":{"main":[` + elements + `]},"options":{}}`
}

func canvasText(text string) string { return canvasDoc(`{"value":"` + text + `"}`) }

func markedCanvas(text string, groups ...string) string {
	b, _ := json.Marshal(groups)
	return canvasDoc(`{"value":"` + text + `","groupIds":` + string(b) + `}`)
}

func pictureCanvas(name string) string {
	return canvasDoc(`{"value":"see "},{"type":"image","value":"` + name + `","width":20,"height":20}`)
}

func putContent(item, cookie, version, body string) *http.Request {
	r := req(http.MethodPut, item+"/document/content", cookie, body)
	if version != "" {
		r.Header.Set("If-Match", `"`+version+`"`)
	}
	return r
}

func autosaveContent(item, cookie, version, body string) *http.Request {
	r := putContent(item, cookie, version, body)
	r.URL.RawQuery = "autosave=true"
	return r
}

func addPicture(item, cookie, key string, data []byte) *http.Request {
	r := req(http.MethodPost, item+"/document/media", cookie, "")
	r.Body, r.ContentLength = io.NopCloser(bytes.NewReader(data)), int64(len(data))
	r.Header.Set("Content-Type", "application/octet-stream")
	if key != "" {
		r.Header.Set("Idempotency-Key", key)
	}
	return r
}

type conversionJSON struct {
	Original struct {
		MediaType string `json:"media_type"`
		SizeBytes int64  `json:"size_bytes"`
		Sha256    string `json:"sha256"`
	} `json:"original"`
	Losses []struct {
		Code   string `json:"code"`
		Effect string `json:"effect"`
		Count  int32  `json:"count"`
	} `json:"losses"`
}

type canvasDetail struct {
	ID               string `json:"id"`
	Version          int32  `json:"version"`
	OpenCommentCount int32  `json:"open_comment_count"`
	Document         *struct {
		VersionID     string          `json:"version_id"`
		VersionNumber int32           `json:"version_number"`
		Sha256        string          `json:"sha256"`
		Conversion    *conversionJSON `json:"conversion"`
	} `json:"document"`
	WorkingCopy *struct {
		Sha256 string `json:"sha256"`
	} `json:"working_copy"`
}

type contentJSON struct {
	Content       jsontext.Value  `json:"content"`
	VersionID     *string         `json:"version_id"`
	VersionNumber *int32          `json:"version_number"`
	Conversion    *conversionJSON `json:"conversion"`
}

type canvasComment struct {
	ID       string  `json:"id"`
	ParentID *string `json:"parent_id"`
	AuthorID *string `json:"author_id"`
	Author   string  `json:"author"`
	GroupID  *string `json:"group_id"`
	Anchor   *string `json:"anchor_text"`
	Text     string  `json:"text"`
	Version  int32   `json:"version"`
	EditedAt *string `json:"edited_at"`
	Resolved bool    `json:"resolved"`
	Detached bool    `json:"detached"`
	CanEdit  bool    `json:"can_edit"`
}

type canvasWorld struct {
	*fixture
	h      http.Handler
	div    uuid.UUID
	author uuid.UUID
	cookie string
	item   string
	id     uuid.UUID
}

func newCanvasWorld(t *testing.T) *canvasWorld {
	t.Helper()
	f := newFixture(t)
	w := &canvasWorld{fixture: f, h: f.canvasHandler(t), div: f.seedDivision(t, f.tenant, "A")}
	w.author = f.addUser(t, f.tenant, "author@example.test", "staff")
	f.seedTeam(t, f.tenant, w.div, "A Team", w.author)
	w.cookie = f.login(t, w.author)
	w.item, w.id = w.create(t, w.h, "published")
	return w
}

func (w *canvasWorld) create(t *testing.T, h http.Handler, status string) (string, uuid.UUID) {
	t.Helper()
	rw := do(h, dsIdem(http.MethodPost, "/api/v1/knowledge", w.cookie, `{"division_id":"`+w.div.String()+`","kind":"sop","title":"Handbook","status":"`+status+`"}`))
	id := dsLocationID(t, rw, "create item")
	return "/api/v1/knowledge/" + id.String(), id
}

func (w *canvasWorld) version(t *testing.T) string {
	t.Helper()
	return itoa(w.detail(t).Version)
}

func (w *canvasWorld) detail(t *testing.T) canvasDetail {
	t.Helper()
	return decodeAs[canvasDetail](t, do(w.h, req(http.MethodGet, w.item, w.cookie, "")), http.StatusOK)
}

func (w *canvasWorld) save(t *testing.T, body string) canvasDetail {
	t.Helper()
	return decodeAs[canvasDetail](t, do(w.h, putContent(w.item, w.cookie, w.version(t), body)), http.StatusOK)
}

func (w *canvasWorld) content(t *testing.T) contentJSON {
	t.Helper()
	return decodeAs[contentJSON](t, do(w.h, req(http.MethodGet, w.item+"/document/content", w.cookie, "")), http.StatusOK)
}

func (w *canvasWorld) picture(t *testing.T) string {
	t.Helper()
	return decodeAs[struct {
		Name string `json:"name"`
	}](t, do(w.h, addPicture(w.item, w.cookie, dsKey(), dt.PNG)), http.StatusCreated).Name
}

func (w *canvasWorld) comment(t *testing.T, group string) canvasComment {
	t.Helper()
	return decodeAs[canvasComment](t, do(w.h, dsIdem(http.MethodPost, w.item+"/comments", w.cookie,
		`{"group_id":"`+group+`","anchor_text":"passage","text":"please check"}`)), http.StatusCreated)
}

func (w *canvasWorld) comments(t *testing.T) []canvasComment {
	t.Helper()
	return decodeAs[struct {
		Items []canvasComment `json:"items"`
	}](t, do(w.h, req(http.MethodGet, w.item+"/comments?limit=100", w.cookie, "")), http.StatusOK).Items
}

func (w *canvasWorld) versions(t *testing.T) []versionItem {
	t.Helper()
	return decodeOK[versionPage](t, do(w.h, req(http.MethodGet, w.item+"/document/versions", w.cookie, ""))).Items
}

func (w *canvasWorld) importFile(t *testing.T, data []byte) canvasDetail {
	t.Helper()
	return decodeAs[canvasDetail](t, do(w.h, putDoc(w.item+"/document", w.cookie, w.version(t), docx.MediaDocx, data)), http.StatusOK)
}

func (w *canvasWorld) restore(t *testing.T, version string) canvasDetail {
	t.Helper()
	return decodeAs[canvasDetail](t, do(w.h, restoreReq(w.item+"/document/versions/"+version+"/restore", w.cookie, w.version(t), dsKey())), http.StatusOK)
}

func (w *canvasWorld) prefix() string {
	return "tenants/" + w.tenant.String() + "/knowledge/" + w.id.String() + "/"
}

func originalOf(item, version string) string {
	return item + "/document/versions/" + version + "/original"
}

func wordFileText(t *testing.T, data []byte) string {
	t.Helper()
	imported, err := canvasdoc.Import(t.Context(), data)
	if err != nil {
		t.Fatalf("the Word file cannot be read: %v", err)
	}
	_, text := canvasdoc.ReadingOf(imported.Document)
	return text
}

func TestCanvasOperationsForEveryRole(t *testing.T) {
	t.Parallel()
	w := newCanvasWorld(t)
	f := w.fixture
	divB, divC, divD := f.seedDivision(t, f.tenant, "B"), f.seedDivision(t, f.tenant, "C"), f.seedDivision(t, f.tenant, "D")
	user := func(name, role string) (uuid.UUID, string) {
		id := f.addUser(t, f.tenant, name+"@example.test", role)
		return id, f.login(t, id)
	}
	_, manager := user("manager", "manager")
	supervisorID, supervisor := user("supervisor", "")
	f.seedSupervisor(t, f.tenant, w.div, supervisorID, f.admin)
	peerID, peer := user("peer", "")
	f.addMember(t, f.tenant, w.div, peerID, "staff")
	sharedID, shared := user("shared", "")
	f.addMember(t, f.tenant, divB, sharedID, "supervisor")
	teamID, team := user("team", "")
	f.shareKnowledge(t, f.tenant, w.id, &divB, nil)
	teamC := f.seedTeam(t, f.tenant, divC, "C Team", teamID)
	f.shareKnowledge(t, f.tenant, w.id, nil, &teamC)
	outsiderID, outsider := user("outsider", "")
	f.addMember(t, f.tenant, divD, outsiderID, "supervisor")
	other := f.db.SeedTenant(t, "Other")
	foreign := f.loginIn(t, other, f.addUser(t, other, "foreign@example.test", "admin"))

	name := w.picture(t)
	w.save(t, pictureCanvas(name))
	imported := w.importFile(t, dt.Minimal("imported"))
	original := imported.Document.VersionID
	stored := w.versions(t)[1].ID
	w.save(t, pictureCanvas(name))

	type operation struct {
		name  string
		build func(cookie string) *http.Request
		done  int
	}
	doc := w.item + "/document"
	get := func(name, path string) operation {
		return operation{name, func(c string) *http.Request { return req(http.MethodGet, path, c, "") }, http.StatusOK}
	}
	thread := func() string { return w.comment(t, dsKey()).ID }
	action := func(name string, path func() string, body string, done int) operation {
		return operation{name, func(c string) *http.Request { return dsIdem(http.MethodPost, path(), c, body) }, done}
	}
	reads := []operation{
		get("item", w.item), get("content", doc+"/content"), get("version content", doc+"/versions/"+stored+"/content"),
		get("imported version content", doc+"/versions/"+original+"/content"), get("original file", originalOf(w.item, original)), get("picture", doc+"/media/"+name),
		get("version picture", doc+"/versions/"+stored+"/media/"+name), get("download", doc), get("version download", doc+"/versions/"+stored+"/file"),
		get("comments", w.item+"/comments"), get("versions", doc+"/versions"),
	}
	writes := []operation{
		{"save", func(c string) *http.Request { return putContent(w.item, c, w.version(t), pictureCanvas(name)) }, http.StatusOK},
		{"picture", func(c string) *http.Request { return addPicture(w.item, c, dsKey(), dt.PNG) }, http.StatusCreated},
		{"import", func(c string) *http.Request { return putDoc(doc, c, w.version(t), docx.MediaDocx, dt.Minimal("again")) }, http.StatusOK},
		{"restore", func(c string) *http.Request {
			return restoreReq(doc+"/versions/"+original+"/restore", c, w.version(t), dsKey())
		}, http.StatusOK},
		action("comment", func() string { return w.item + "/comments" }, `{"group_id":"`+dsKey()+`","anchor_text":"a","text":"b"}`, http.StatusCreated),
		action("reply", func() string { return w.item + "/comments/" + thread() + "/replies" }, `{"text":"b"}`, http.StatusCreated),
		action("resolve", func() string { return w.item + "/comments/" + thread() + "/resolve" }, "", http.StatusOK),
		action("reopen", func() string { return w.item + "/comments/" + thread() + "/reopen" }, "", http.StatusOK),
		{"delete comment", func(c string) *http.Request {
			return req(http.MethodDelete, w.item+"/comments/"+thread(), c, "")
		}, http.StatusNoContent},
	}
	edit := operation{"edit comment", func(c string) *http.Request {
		return ifMatchReq(http.MethodPatch, w.item+"/comments/"+thread(), c, "1", "", `{"text":"changed"}`)
	}, http.StatusOK}
	check := func(actor string, cookie string, ops []operation, refused int) {
		t.Helper()
		for _, op := range ops {
			want := op.done
			if refused != 0 {
				want = refused
			}
			if op.name == "comment" && refused == 0 {
				want = http.StatusCreated
				rw := do(w.h, dsIdem(http.MethodPost, w.item+"/comments", cookie, `{"group_id":"`+dsKey()+`","anchor_text":"a","text":"b"}`))
				if rw.Code != want {
					t.Errorf("%s: %s = %d, want %d: %s", actor, op.name, rw.Code, want, rw.Body)
				}
				continue
			}
			if rw := do(w.h, op.build(cookie)); rw.Code != want {
				t.Errorf("%s: %s = %d, want %d: %s", actor, op.name, rw.Code, want, rw.Body)
			}
		}
	}
	for _, a := range []struct {
		name, cookie              string
		reads, writes, editOthers int
	}{
		{"author", w.cookie, 0, 0, 0},
		{"admin", f.cookie, 0, 0, http.StatusForbidden},
		{"manager", manager, 0, 0, http.StatusForbidden},
		{"supervisor", supervisor, 0, 0, http.StatusForbidden},
		{"division member", peer, 0, http.StatusForbidden, http.StatusForbidden},
		{"shared division", shared, 0, http.StatusNotFound, http.StatusNotFound},
		{"shared team", team, 0, http.StatusNotFound, http.StatusNotFound},
		{"other division", outsider, http.StatusNotFound, http.StatusNotFound, http.StatusNotFound},
		{"other tenant", foreign, http.StatusNotFound, http.StatusNotFound, http.StatusNotFound},
		{"signed out", "", http.StatusUnauthorized, http.StatusUnauthorized, http.StatusUnauthorized},
	} {
		check(a.name, a.cookie, reads, a.reads)
		check(a.name, a.cookie, writes, a.writes)
		check(a.name, a.cookie, []operation{edit}, a.editOthers)
	}

	f.exec(t, f.tenant, `UPDATE divisions SET archived_at = now() WHERE id = $1`, w.div)
	first := w.comments(t)[0].ID
	check("author in an archived division", w.cookie, reads, 0)
	version := w.version(t)
	for name, r := range map[string]*http.Request{
		"save":    putContent(w.item, w.cookie, version, canvasText("x")),
		"picture": addPicture(w.item, w.cookie, dsKey(), dt.PNG),
		"import":  putDoc(doc, w.cookie, version, docx.MediaDocx, dt.Minimal("x")),
		"restore": restoreReq(doc+"/versions/"+original+"/restore", w.cookie, version, dsKey()),
		"comment": dsIdem(http.MethodPost, w.item+"/comments", w.cookie, `{"group_id":"late","anchor_text":"a","text":"b"}`),
		"reply":   dsIdem(http.MethodPost, w.item+"/comments/"+first+"/replies", w.cookie, `{"text":"b"}`),
		"edit":    ifMatchReq(http.MethodPatch, w.item+"/comments/"+first, w.cookie, "1", "", `{"text":"b"}`),
		"resolve": dsIdem(http.MethodPost, w.item+"/comments/"+first+"/resolve", w.cookie, ""),
		"delete":  req(http.MethodDelete, w.item+"/comments/"+first, w.cookie, ""),
	} {
		if rw := do(w.h, r); rw.Code != http.StatusConflict || !strings.Contains(rw.Body.String(), "division_archived") {
			t.Errorf("%s in an archived division = %d %s", name, rw.Code, rw.Body)
		}
	}
}

func TestCanvasDraftIsPrivate(t *testing.T) {
	t.Parallel()
	w := newCanvasWorld(t)
	w.item, w.id = w.create(t, w.h, "draft")
	name := w.picture(t)
	w.save(t, pictureCanvas(name))
	imported := w.importFile(t, dt.Minimal("private")).Document.VersionID
	thread := w.comment(t, "g1").ID
	supervisor := w.addUser(t, w.tenant, "supervisor@example.test", "")
	w.seedSupervisor(t, w.tenant, w.div, supervisor, w.admin)
	doc := w.item + "/document"
	for who, c := range map[string]string{"admin": w.fixture.cookie, "supervisor": w.login(t, supervisor)} {
		for op, r := range map[string]*http.Request{
			"content": req(http.MethodGet, doc+"/content", c, ""), "download": req(http.MethodGet, doc, c, ""),
			"picture": req(http.MethodGet, doc+"/media/"+name, c, ""), "comments": req(http.MethodGet, w.item+"/comments", c, ""),
			"original": req(http.MethodGet, originalOf(w.item, imported), c, ""), "version": req(http.MethodGet, doc+"/versions/"+imported+"/file", c, ""),
			"save": putContent(w.item, c, "2", canvasText("x")), "import": putDoc(doc, c, "2", docx.MediaDocx, dt.Minimal("x")),
			"add picture": addPicture(w.item, c, dsKey(), dt.PNG), "resolve": dsIdem(http.MethodPost, w.item+"/comments/"+thread+"/resolve", c, ""),
		} {
			if rw := do(w.h, r); rw.Code != http.StatusNotFound {
				t.Errorf("%s: %s of another person's draft = %d %s", who, op, rw.Code, rw.Body)
			}
		}
	}
}

func TestCanvasContentSaves(t *testing.T) {
	t.Parallel()
	w := newCanvasWorld(t)
	content := w.item + "/document/content"
	if d := w.detail(t); d.Document != nil || d.WorkingCopy != nil {
		t.Fatalf("new item: %+v", d)
	}
	problemOf(t, do(w.h, req(http.MethodGet, content, w.cookie, "")), http.StatusNotFound, httpx.CodeNotFound)
	problemOf(t, do(w.h, putContent(w.item, w.cookie, "", canvasText("x"))), http.StatusPreconditionRequired, apicodec.CodePreconditionRequired)

	body := ` {"options":{},"data":{"main":[{"value":"kept as sent"}]},"version":"1.3.6"} `
	d := w.save(t, body)
	if d.Document == nil || d.Document.VersionNumber != 1 || d.Document.Conversion != nil {
		t.Fatalf("first save: %+v", d)
	}
	rw := do(w.h, req(http.MethodGet, content, w.cookie, ""))
	got := decodeAs[contentJSON](t, rw, http.StatusOK)
	if strings.TrimSpace(string(got.Content)) != strings.TrimSpace(body) || rw.Header().Get("ETag") != `"`+itoa(d.Version)+`"` ||
		got.VersionID == nil || *got.VersionID != d.Document.VersionID || *got.VersionNumber != 1 || got.Conversion != nil {
		t.Fatalf("content: %s %v", rw.Body, rw.Header())
	}
	problemOf(t, do(w.h, putContent(w.item, w.cookie, "1", canvasText("stale"))), http.StatusPreconditionFailed, httpx.CodeVersionMismatch)

	const savers = 6
	codes := make([]int, savers)
	var wg sync.WaitGroup
	for i := range savers {
		wg.Go(func() {
			codes[i] = do(w.h, putContent(w.item, w.cookie, itoa(d.Version), canvasText("saver "+itoa(int32(i))))).Code
		})
	}
	wg.Wait()
	won := 0
	for _, c := range codes {
		if c == http.StatusOK {
			won++
		} else if c != http.StatusPreconditionFailed {
			t.Errorf("concurrent save = %d", c)
		}
	}
	if won != 1 || len(w.versions(t)) != 2 || len(w.objectKeys(t, w.prefix())) != 2 {
		t.Fatalf("concurrent saves: %v, %d versions, objects %v", codes, len(w.versions(t)), w.objectKeys(t, w.prefix()))
	}

	const secret = "salary of the director"
	for name, bad := range map[string]struct {
		body string
		code string
	}{
		"unknown element":  {canvasDoc(`{"type":"iframe","value":"` + secret + `"}`), knowledge.CodeContentRejected},
		"unknown property": {canvasDoc(`{"value":"` + secret + `","onclick":"x"}`), knowledge.CodeContentRejected},
		"script link":      {canvasDoc(`{"type":"hyperlink","url":"javascript:alert(1)","valueList":[{"value":"` + secret + `"}]}`), knowledge.CodeContentRejected},
		"data picture":     {pictureCanvas("data:image/png;base64,AAAA"), knowledge.CodeContentRejected},
		"unknown picture":  {pictureCanvas(strings.Repeat("0", 32) + ".png"), knowledge.CodeMediaUnknown},
	} {
		rw := do(w.h, putContent(w.item, w.cookie, w.version(t), bad.body))
		if rw.Code != http.StatusUnprocessableEntity || !strings.Contains(rw.Body.String(), bad.code) || strings.Contains(rw.Body.String(), secret) {
			t.Errorf("%s = %d %s", name, rw.Code, rw.Body)
		}
	}
	if len(w.objectKeys(t, w.prefix())) != 2 {
		t.Fatal("rejected content left objects")
	}
	tooLarge := putContent(w.item, w.cookie, w.version(t), "")
	tooLarge.Header.Set("Content-Type", "application/json")
	tooLarge.Body, tooLarge.ContentLength = io.NopCloser(strings.NewReader("{}")), canvasdoc.MaxJSONBytes+1
	if rw := do(w.h, tooLarge); rw.Code != http.StatusRequestEntityTooLarge {
		t.Fatalf("body over the limit = %d %s", rw.Code, rw.Body)
	}
	if n := w.countRows(t, w.tenant, `SELECT count(*) FROM audit_events WHERE before::text || after::text LIKE '%saver%' OR after::text LIKE '%kept as sent%'`); n != 0 {
		t.Fatalf("%d audit rows contain document text", n)
	}
}

func TestCanvasEditingSession(t *testing.T) {
	t.Parallel()
	w := newCanvasWorld(t)
	auto := func(body string) canvasDetail {
		t.Helper()
		return decodeAs[canvasDetail](t, do(w.h, autosaveContent(w.item, w.cookie, w.version(t), body)), http.StatusOK)
	}
	d := auto(markedCanvas("one", "g1"))
	if d.WorkingCopy == nil || d.Document != nil {
		t.Fatalf("autosave: %+v", d)
	}
	if again := auto(markedCanvas("one", "g1")); again.Version != d.Version {
		t.Fatalf("an unchanged autosave changed the version: %d to %d", d.Version, again.Version)
	}
	if c := w.content(t); c.VersionID != nil || string(c.Content) != markedCanvas("one", "g1") {
		t.Fatalf("content of the session: %+v", c)
	}
	w.exec(t, w.tenant, `UPDATE knowledge_document_working SET updated_at = now() - interval '31 minutes'`)
	auto(markedCanvas("two", "g2"))
	vs := w.versions(t)
	if len(vs) != 1 {
		t.Fatalf("an idle session did not become a version: %+v", vs)
	}
	old := decodeAs[contentJSON](t, do(w.h, req(http.MethodGet, w.item+"/document/versions/"+vs[0].ID+"/content", w.cookie, "")), http.StatusOK)
	if string(old.Content) != markedCanvas("one", "g1") {
		t.Fatalf("promoted content: %s", old.Content)
	}
	if n := w.countRows(t, w.tenant, `SELECT count(*) FROM knowledge_document_versions WHERE comment_group_ids = '{g1}'`); n != 1 {
		t.Fatal("the promoted version lost its comment groups")
	}
	named := decodeAs[canvasDetail](t, do(w.h, ifMatchReq(http.MethodPost, w.item+"/document/versions", w.cookie, w.version(t), dsKey(), `{"name":"Final"}`)), http.StatusOK)
	if named.WorkingCopy != nil || named.Document.VersionNumber != 2 {
		t.Fatalf("named version: %+v", named)
	}
	auto(canvasText("three"))
	closed := decodeAs[struct {
		Item *canvasDetail `json:"item"`
	}](t, do(w.h, dsIdem(http.MethodPost, w.item+"/close", w.cookie, "")), http.StatusOK)
	if closed.Item == nil || closed.Item.WorkingCopy != nil || closed.Item.Document.VersionNumber != 3 {
		t.Fatalf("close: %+v", closed.Item)
	}
	if keys := w.objectKeys(t, w.prefix()); len(keys) != 3 {
		t.Fatalf("objects: %v", keys)
	}
}

func TestCanvasPictures(t *testing.T) {
	t.Parallel()
	w := newCanvasWorld(t)
	media := w.item + "/document/media/"
	first := do(w.h, addPicture(w.item, w.cookie, "picture-key-1", dt.PNG))
	mustStatus(t, first, http.StatusCreated)
	if replay := do(w.h, addPicture(w.item, w.cookie, "picture-key-1", dt.PNG)); replay.Code != http.StatusCreated || replay.Body.String() != first.Body.String() {
		t.Fatalf("replay = %d %s", replay.Code, replay.Body)
	}
	other := append(bytes.Clone(dt.PNG), 0)
	problemOf(t, do(w.h, addPicture(w.item, w.cookie, "picture-key-1", other)), http.StatusUnprocessableEntity, "idempotency_key_reused")
	problemOf(t, do(w.h, addPicture(w.item, w.cookie, "", dt.PNG)), http.StatusBadRequest, httpx.CodeInvalidParameter)
	name := w.picture(t)
	if keys := w.objectKeys(t, w.prefix()+"media/"); len(keys) != 1 {
		t.Fatalf("the same picture is stored more than once: %v", keys)
	}
	rw := do(w.h, req(http.MethodGet, media+name, w.cookie, ""))
	if rw.Code != http.StatusOK || !bytes.Equal(rw.Body.Bytes(), dt.PNG) || rw.Header().Get("Content-Type") != "image/png" ||
		rw.Header().Get("X-Content-Type-Options") != "nosniff" || !strings.HasPrefix(rw.Header().Get("Cache-Control"), "private") {
		t.Fatalf("picture = %d %v", rw.Code, rw.Header())
	}
	for what, data := range map[string][]byte{"svg": []byte(`<svg xmlns="http://www.w3.org/2000/svg"/>`), "html": []byte("<html>"), "empty": nil,
		"cut png": dt.PNG[:12]} {
		if rw := do(w.h, addPicture(w.item, w.cookie, dsKey(), data)); rw.Code != http.StatusUnsupportedMediaType {
			t.Errorf("%s = %d %s", what, rw.Code, rw.Body)
		}
	}
	problemOf(t, do(w.h, req(http.MethodGet, media+strings.Repeat("0", 32)+".png", w.cookie, "")), http.StatusNotFound, httpx.CodeNotFound)

	home := w.item
	secondItem, _ := w.create(t, w.h, "published")
	problemOf(t, do(w.h, putContent(secondItem, w.cookie, "1", pictureCanvas(name))), http.StatusUnprocessableEntity, knowledge.CodeMediaUnknown)
	problemOf(t, do(w.h, req(http.MethodGet, secondItem+"/document/media/"+name, w.cookie, "")), http.StatusNotFound, httpx.CodeNotFound)
	w.save(t, pictureCanvas(name))
	file := do(w.h, req(http.MethodGet, home+"/document", w.cookie, ""))
	if file.Code != http.StatusOK || file.Header().Get("Content-Type") != docx.MediaDocx || !bytes.Contains(file.Body.Bytes(), []byte("word/media/")) {
		t.Fatalf("download with a picture = %d %v", file.Code, file.Header())
	}

	w.exec(t, w.tenant, `INSERT INTO knowledge_document_media (id, tenant_id, item_id, name, object_key, media_type, size_bytes, sha256, created_by)
		SELECT i.id, $1::uuid, $2::uuid, encode(substring(s.sum FROM 1 FOR 16), 'hex') || '.png', 'tenants/' || $1::uuid || '/knowledge/' || $2::uuid || '/media/' || i.id, 'image/png', 1, s.sum, $3::uuid
		FROM (SELECT n, uuidv7() AS id FROM generate_series(1, 1999) n) i CROSS JOIN LATERAL (SELECT sha256(i.n::text::bytea) AS sum) s`, w.tenant, w.id, w.author)
	problemOf(t, do(w.h, addPicture(w.item, w.cookie, dsKey(), other)), http.StatusConflict, knowledge.CodeMediaLimit)
	if rw := do(w.h, addPicture(w.item, w.cookie, dsKey(), dt.PNG)); rw.Code != http.StatusCreated {
		t.Fatalf("a picture the item already has at the limit = %d %s", rw.Code, rw.Body)
	}
	if keys := w.objectKeys(t, w.prefix()+"media/"); len(keys) != 1 {
		t.Fatalf("a refused picture left an object: %v", keys)
	}
}

func TestCanvasComments(t *testing.T) {
	t.Parallel()
	w := newCanvasWorld(t)
	w.save(t, markedCanvas("passage", "g1", "g2"))
	comments := w.item + "/comments"
	body := `{"group_id":"g1","anchor_text":"  the \n passage ","text":" please check "}`
	rw := do(w.h, knowIdem(req(http.MethodPost, comments, w.cookie, body), "comment-key"))
	c := decodeAs[canvasComment](t, rw, http.StatusCreated)
	if c.Detached || !c.CanEdit || c.AuthorID == nil || *c.AuthorID != w.author.String() || *c.Anchor != "the passage" || c.Text != "please check" ||
		c.Version != 1 || rw.Header().Get("ETag") != `"1"` {
		t.Fatalf("comment: %s", rw.Body)
	}
	if replay := do(w.h, knowIdem(req(http.MethodPost, comments, w.cookie, body), "comment-key")); replay.Code != http.StatusCreated || replay.Body.String() != rw.Body.String() {
		t.Fatalf("replay = %d %s", replay.Code, replay.Body)
	}
	problemOf(t, do(w.h, dsIdem(http.MethodPost, comments, w.cookie, body)), http.StatusConflict, knowledge.CodeCommentGroupTaken)
	for _, bad := range []string{`{"group_id":"a b","anchor_text":"x","text":"y"}`, `{"group_id":"g3","anchor_text":"x","text":"  "}`,
		`{"group_id":"g3","anchor_text":" ","text":"y"}`, `{"group_id":"g3","anchor_text":"x","text":"` + strings.Repeat("y", 501) + `"}`,
		`{"group_id":"g3","anchor_text":"x","text":"y","author_id":"` + w.admin.String() + `"}`} {
		if rw := do(w.h, dsIdem(http.MethodPost, comments, w.cookie, bad)); rw.Code/100 != 4 {
			t.Errorf("%s = %d", bad, rw.Code)
		}
	}
	if n := w.detail(t).OpenCommentCount; n != 1 {
		t.Fatalf("open comments = %d", n)
	}

	reply := decodeAs[canvasComment](t, do(w.h, dsIdem(http.MethodPost, comments+"/"+c.ID+"/replies", w.fixture.cookie, `{"text":"done"}`)), http.StatusCreated)
	if reply.ParentID == nil || *reply.ParentID != c.ID || *reply.AuthorID != w.admin.String() || reply.GroupID != nil {
		t.Fatalf("reply: %+v", reply)
	}
	for _, path := range []string{"/replies", "/resolve", "/reopen"} {
		problemOf(t, do(w.h, dsIdem(http.MethodPost, comments+"/"+reply.ID+path, w.cookie, map[bool]string{true: `{"text":"x"}`}[path == "/replies"])),
			http.StatusNotFound, httpx.CodeNotFound)
	}
	problemOf(t, do(w.h, ifMatchReq(http.MethodPatch, comments+"/"+reply.ID, w.cookie, "1", "", `{"text":"not mine"}`)), http.StatusForbidden, httpx.CodeForbidden)
	problemOf(t, do(w.h, ifMatchReq(http.MethodPatch, comments+"/"+c.ID, w.cookie, "", "", `{"text":"x"}`)), http.StatusPreconditionRequired, apicodec.CodePreconditionRequired)
	edited := decodeAs[canvasComment](t, do(w.h, ifMatchReq(http.MethodPatch, comments+"/"+c.ID, w.cookie, "1", "", `{"text":"changed"}`)), http.StatusOK)
	if edited.Version != 2 || edited.Text != "changed" || edited.EditedAt == nil {
		t.Fatalf("edit: %+v", edited)
	}
	problemOf(t, do(w.h, ifMatchReq(http.MethodPatch, comments+"/"+c.ID, w.cookie, "1", "", `{"text":"stale"}`)), http.StatusPreconditionFailed, httpx.CodeVersionMismatch)

	for range 2 {
		if r := decodeAs[canvasComment](t, do(w.h, dsIdem(http.MethodPost, comments+"/"+c.ID+"/resolve", w.fixture.cookie, "")), http.StatusOK); !r.Resolved {
			t.Fatal("not resolved")
		}
	}
	if n := w.detail(t).OpenCommentCount; n != 0 {
		t.Fatalf("open comments after resolve = %d", n)
	}
	for filter, want := range map[string]int{"?resolved=false": 0, "?resolved=true": 2, "": 2} {
		p := decodeAs[struct {
			Items []canvasComment `json:"items"`
		}](t, do(w.h, req(http.MethodGet, comments+filter, w.cookie, "")), http.StatusOK)
		if len(p.Items) != want {
			t.Errorf("comments%s lists %d, want %d", filter, len(p.Items), want)
		}
	}
	if r := decodeAs[canvasComment](t, do(w.h, dsIdem(http.MethodPost, comments+"/"+c.ID+"/reopen", w.cookie, "")), http.StatusOK); r.Resolved {
		t.Fatal("not reopened")
	}

	w.save(t, markedCanvas("passage", "g2"))
	if list := w.comments(t); len(list) != 2 || !list[0].Detached {
		t.Fatalf("a removed passage: %+v", list)
	}
	w.save(t, markedCanvas("passage", "g1"))
	if list := w.comments(t); list[0].Detached {
		t.Fatal("a passage that came back is still detached")
	}

	problemOf(t, do(w.h, ifMatchReq(http.MethodDelete, comments+"/"+c.ID, w.cookie, "1", "", "")), http.StatusPreconditionFailed, httpx.CodeVersionMismatch)
	mustStatus(t, do(w.h, req(http.MethodDelete, comments+"/"+c.ID, w.cookie, "")), http.StatusNoContent)
	problemOf(t, do(w.h, req(http.MethodDelete, comments+"/"+c.ID, w.cookie, "")), http.StatusNotFound, httpx.CodeNotFound)
	if len(w.comments(t)) != 0 {
		t.Fatal("replies stay after the thread is deleted")
	}
	if n := w.countRows(t, w.tenant, `SELECT count(*) FROM audit_events WHERE coalesce(before::text, '') || coalesce(after::text, '') ~ 'please check|changed|the passage'`); n != 0 {
		t.Fatalf("%d audit rows contain comment text", n)
	}

	w.exec(t, w.tenant, `INSERT INTO knowledge_document_comments (tenant_id, item_id, group_id, author_id, body)
		SELECT $1, $2, 'bulk-' || n, $3, 'x' FROM generate_series(1, 500) n`, w.tenant, w.id, w.author)
	problemOf(t, do(w.h, dsIdem(http.MethodPost, comments, w.cookie, `{"group_id":"g9","anchor_text":"x","text":"y"}`)), http.StatusConflict, knowledge.CodeCommentLimit)

	second, _ := w.create(t, w.h, "published")
	mustStatus(t, do(w.h, putContent(second, w.cookie, "1", canvasText("x"))), http.StatusOK)
	bulk := w.comments(t)[0].ID
	problemOf(t, do(w.h, dsIdem(http.MethodPost, second+"/comments/"+bulk+"/resolve", w.cookie, "")), http.StatusNotFound, httpx.CodeNotFound)
}

func TestCanvasImportAndRestore(t *testing.T) {
	t.Parallel()
	w := newCanvasWorld(t)
	doc := w.item + "/document"
	w.save(t, markedCanvas("before", "g1"))
	own := w.comment(t, "g1")
	mustStatus(t, do(w.h, autosaveContent(w.item, w.cookie, w.version(t), markedCanvas("session", "g1"))), http.StatusOK)
	version := w.detail(t).Version
	file := docWithComments()
	d := w.importFile(t, file)
	conv := d.Document.Conversion
	if d.Version != version+1 || d.WorkingCopy != nil || d.Document.VersionNumber != 3 || conv == nil || conv.Losses == nil ||
		conv.Original.MediaType != docx.MediaDocx || conv.Original.SizeBytes != int64(len(file)) || conv.Original.Sha256 != sha(file) || d.Document.Sha256 == sha(file) {
		t.Fatalf("import: %+v", d)
	}
	if n := w.countRows(t, w.tenant, `SELECT count(*) FROM audit_events WHERE entity_id = $1 AND action = 'knowledge_item.import_document'
		AND after ? 'pictures' AND after ? 'losses' AND (after->>'comments')::int = 3 AND after->>'original_sha256' = $2`, w.id, sha(file)); n != 1 {
		t.Fatalf("%d import events with the original and comment, picture and loss counts", n)
	}
	list := w.comments(t)
	groups, names := map[string]bool{}, 0
	for _, c := range list {
		if c.AuthorID == nil {
			names++
			if c.Author != "Rina Penulis" || c.CanEdit || c.Detached {
				t.Errorf("imported comment: %+v", c)
			}
			if c.GroupID != nil {
				groups[*c.GroupID] = true
			}
		}
	}
	if len(list) != 4 || names != 3 || len(groups) != 2 || !list[slicesIndexID(list, own.ID)].Detached {
		t.Fatalf("comments after import: %+v", list)
	}
	hasOriginal := func(version string) {
		t.Helper()
		rw := do(w.h, req(http.MethodGet, originalOf(w.item, version), w.cookie, ""))
		if rw.Code != http.StatusOK || !bytes.Equal(rw.Body.Bytes(), file) {
			t.Fatalf("the original file = %d", rw.Code)
		}
	}
	imported := d.Document.VersionID
	hasOriginal(imported)
	read := decodeAs[contentJSON](t, do(w.h, req(http.MethodGet, doc+"/versions/"+imported+"/content", w.cookie, "")), http.StatusOK)
	current := w.content(t)
	if string(read.Content) != string(current.Content) || read.Conversion == nil || current.Conversion == nil || current.Conversion.Original != conv.Original {
		t.Fatalf("the imported version differs from the current content: %+v", read.Conversion)
	}
	for g := range groups {
		if !strings.Contains(string(current.Content), g) {
			t.Errorf("group %s is not in the content", g)
		}
	}
	originals := func(want int) {
		t.Helper()
		if keys := w.objectKeys(t, w.prefix()+"originals/"); len(keys) != want {
			t.Fatalf("stored originals: %v, want %d", keys, want)
		}
	}
	originals(1)

	again := w.importFile(t, file)
	if got := w.comments(t); len(got) != 7 {
		t.Fatalf("comments after a second import = %d, want the first and the second set", len(got))
	}
	originals(2)
	saved := w.save(t, markedCanvas("written after the import", "g1"))
	if saved.Document.Conversion != nil {
		t.Fatalf("written content names an original: %+v", saved.Document.Conversion)
	}
	problemOf(t, do(w.h, req(http.MethodGet, originalOf(w.item, saved.Document.VersionID), w.cookie, "")), http.StatusNotFound, httpx.CodeNotFound)

	restored := w.restore(t, imported)
	c := restored.Document.Conversion
	if restored.Document.VersionNumber != again.Document.VersionNumber+2 || restored.Document.VersionID == imported || restored.Document.Sha256 != d.Document.Sha256 ||
		c == nil || c.Original != conv.Original || !slices.Equal(c.Losses, conv.Losses) {
		t.Fatalf("restore of the imported version: %+v", restored.Document)
	}
	hasOriginal(restored.Document.VersionID)
	originals(2)
	if got := w.comments(t); len(got) != 7 {
		t.Fatalf("a restore added comments again: %d", len(got))
	}
	for _, c := range w.comments(t) {
		if c.GroupID != nil && groups[*c.GroupID] && c.Detached {
			t.Fatal("a restored passage lost its comment")
		}
	}
	if vs := w.versions(t); vs[0].RestoredFromNumber == nil || *vs[0].RestoredFromNumber != 3 {
		t.Fatalf("restored version: %+v", vs[0])
	}
	named := decodeAs[canvasDetail](t, do(w.h, ifMatchReq(http.MethodPost, doc+"/versions", w.cookie, w.version(t), dsKey(), `{"name":"From Word"}`)), http.StatusOK)
	if named.Document.VersionID == restored.Document.VersionID || named.Document.Conversion == nil || named.Document.Conversion.Original != conv.Original {
		t.Fatalf("a named copy lost its original: %+v", named.Document)
	}
	hasOriginal(named.Document.VersionID)
	originals(2)

	restore := doc + "/versions/" + imported + "/restore"
	key := dsKey()
	first := do(w.h, restoreReq(restore, w.cookie, w.version(t), key))
	mustStatus(t, first, http.StatusOK)
	objects := len(w.objectKeys(t, w.prefix()))
	replay := do(w.h, restoreReq(restore, w.cookie, itoa(named.Version), key))
	if replay.Code != http.StatusOK || replay.Body.String() != first.Body.String() || len(w.objectKeys(t, w.prefix())) != objects {
		t.Fatalf("restore replay = %d, objects %d to %d", replay.Code, objects, len(w.objectKeys(t, w.prefix())))
	}
	problemOf(t, do(w.h, restoreReq(restore, w.cookie, "1", dsKey())), http.StatusPreconditionFailed, httpx.CodeVersionMismatch)
	vs := w.versions(t)
	back := w.restore(t, vs[len(vs)-1].ID)
	if back.Document.Conversion != nil || string(w.content(t).Content) != markedCanvas("before", "g1") {
		t.Fatalf("restore of written content: %+v", back.Document)
	}
	if text := wordFileText(t, do(w.h, req(http.MethodGet, doc, w.cookie, "")).Body.Bytes()); !strings.Contains(text, "before") {
		t.Fatalf("download after import: %q", text)
	}

	w.exec(t, w.tenant, `UPDATE knowledge_items SET deleted_at = now() WHERE id = $1`, w.id)
	problemOf(t, do(w.h, req(http.MethodGet, originalOf(w.item, imported), w.cookie, "")), http.StatusNotFound, httpx.CodeNotFound)
}

func slicesIndexID(list []canvasComment, id string) int {
	for i, c := range list {
		if c.ID == id {
			return i
		}
	}
	return 0
}

func TestCanvasImportRefusesHostileFiles(t *testing.T) {
	t.Parallel()
	w := newCanvasWorld(t)
	w.save(t, canvasText("safe"))
	before := w.detail(t)
	main := func(body string) []byte { return dt.Zip(dt.ContentTypes(false), dt.RootRels(), dt.Document(body)) }
	for name, tc := range map[string]struct {
		data []byte
		code string
	}{
		"not a zip": {[]byte("PK nonsense"), "document_invalid"},
		"cut":       {dt.Minimal("x")[:200], "document_invalid"},
		"nesting":   {main(strings.Repeat(`<w:tbl><w:tr><w:tc>`, 300) + strings.Repeat(`</w:tc></w:tr></w:tbl>`, 300)), knowledge.CodeNotConvertible},
		"entity": {dt.Zip(dt.ContentTypes(false), dt.RootRels(), dt.Part{Name: "word/document.xml",
			Data: []byte(`<!DOCTYPE x [<!ENTITY a "aaaa">]><w:document xmlns:w="x">&a;</w:document>`)}), "document_unsafe"},
		"too much XML":      {main(strings.Repeat(" ", docx.MaxConversionXML)), knowledge.CodeNotConvertible},
		"too many elements": {main(strings.Repeat("<w:p/>", canvasdoc.MaxElements+1)), knowledge.CodeNotConvertible},
		"no main part":      {dt.Zip(dt.ContentTypes(false), dt.RootRels()), knowledge.CodeNotConvertible},
	} {
		rw := do(w.h, putDoc(w.item+"/document", w.cookie, itoa(before.Version), docx.MediaDocx, tc.data))
		var p httpx.Problem
		if err := json.Unmarshal(rw.Body.Bytes(), &p); err != nil || rw.Code/100 != 4 || p.Code != tc.code {
			t.Errorf("%s = %d %s, want %s", name, rw.Code, rw.Body, tc.code)
		}
	}
	if after := w.detail(t); after.Version != before.Version || len(w.objectKeys(t, w.prefix())) != 1 {
		t.Fatalf("a refused file changed the item: %+v %v", after, w.objectKeys(t, w.prefix()))
	}
	svg := w.importFile(t, dt.WithPictures())
	if svg.Document.Conversion == nil || len(svg.Document.Conversion.Losses) == 0 {
		t.Fatalf("lost pictures are not reported: %+v", svg.Document.Conversion)
	}
	if strings.Contains(string(w.content(t).Content), "script") || strings.Contains(string(w.content(t).Content), "example.com") {
		t.Fatal("content keeps an active or remote picture")
	}
}

func TestCanvasOrphanedPicturesAreCleaned(t *testing.T) {
	t.Parallel()
	w := newCanvasWorld(t)
	name := w.picture(t)
	w.save(t, canvasText("the picture is not used yet"))
	orphan := knowledge.MediaKey(w.tenant, w.id, uuid.NewV7())
	young := knowledge.MediaKey(w.tenant, w.id, uuid.NewV7())
	ctx := context.Background()
	put := func(key string) {
		t.Helper()
		if err := w.store.Put(ctx, key, strings.NewReader("x"), 1, "image/png"); err != nil {
			t.Fatal(err)
		}
	}
	put(orphan)
	put(knowledge.OriginalKey(w.tenant, w.id, uuid.NewV7()))
	imported := w.importFile(t, dt.Minimal("kept")).Document.VersionID
	w.fake.Clock.Advance(knowledge.OrphanMinAge + time.Minute)
	put(young)
	res, err := knowledge.NewOrphanCleaner(knowledge.OrphanDeps{Pool: w.db.App, Store: w.store, Owner: w.owner}).Run(ctx, w.fake.Clock.Now())
	if err != nil || res.Deleted != 2 || res.Kept != 4 {
		t.Fatalf("cleanup: %+v %v", res, err)
	}
	keys := strings.Join(w.objectKeys(t, w.prefix()), " ")
	if strings.Contains(keys, orphan) || !strings.Contains(keys, young) {
		t.Fatalf("objects: %s", keys)
	}
	mustStatus(t, do(w.h, req(http.MethodGet, w.item+"/document/media/"+name, w.cookie, "")), http.StatusOK)
	mustStatus(t, do(w.h, req(http.MethodGet, originalOf(w.item, imported), w.cookie, "")), http.StatusOK)
}

type failingPut struct {
	objectstore.Store
	puts, failAt int
}

func (p *failingPut) Put(ctx context.Context, key string, body io.Reader, size int64, ct string) error {
	if p.puts++; p.puts == p.failAt {
		return io.ErrUnexpectedEOF
	}
	return p.Store.Put(ctx, key, body, size, ct)
}

func TestCanvasImportLeavesNothingWhenTheStoreFails(t *testing.T) {
	t.Parallel()
	w := newCanvasWorld(t)
	w.save(t, canvasText("kept"))
	before := w.detail(t)
	w.store = &failingPut{Store: w.store, failAt: 3}
	h := w.canvasHandler(t)
	if rw := do(h, putDoc(w.item+"/document", w.cookie, itoa(before.Version), docx.MediaDocx, dt.WithPictures())); rw.Code != http.StatusInternalServerError {
		t.Fatalf("import with a failing store = %d %s", rw.Code, rw.Body)
	}
	if after := w.detail(t); after.Version != before.Version || len(w.objectKeys(t, w.prefix())) != 1 {
		t.Fatalf("after the failure: %+v %v", after, w.objectKeys(t, w.prefix()))
	}
	mustStatus(t, do(w.h, req(http.MethodGet, w.item+"/document/content", w.cookie, "")), http.StatusOK)
}

func TestCanvasEditorFiles(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	dir, div := t.TempDir(), f.seedDivision(t, f.tenant, "A")
	if err := os.WriteFile(filepath.Join(dir, "manifest.json"), []byte("{}"), 0o600); err != nil {
		t.Fatal(err)
	}
	for name, tc := range map[string]struct {
		dir  string
		want int
	}{"installed": {dir, http.StatusOK}, "missing": {filepath.Join(dir, "none"), http.StatusNotFound}} {
		h := f.handler(t, handlers.New(f.deps()), server.Options{CanvasEditorDir: tc.dir})
		rw := do(h, req(http.MethodGet, "/canvas-editor/manifest.json", f.cookie, ""))
		if rw.Code != tc.want {
			t.Errorf("%s editor = %d, want %d", name, rw.Code, tc.want)
		}
		for cookie, state := range map[string]string{"": "signed out", "palemo_session=unknown": "unknown session"} {
			again := req(http.MethodGet, "/canvas-editor/manifest.json", cookie, "")
			again.Header.Set("If-None-Match", rw.Header().Get("ETag"))
			if refused := do(h, again); refused.Code != http.StatusUnauthorized || refused.Header().Get("Cache-Control") != "no-store" {
				t.Errorf("%s editor, %s = %d %q", name, state, refused.Code, refused.Header().Get("Cache-Control"))
			}
		}
		mustStatus(t, do(h, req(http.MethodGet, "/api/v1/knowledge?division_id="+div.String(), f.cookie, "")), http.StatusOK)
	}
}
