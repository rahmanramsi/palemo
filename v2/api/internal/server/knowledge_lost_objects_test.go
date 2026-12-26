package server_test

import (
	"bytes"
	"context"
	"io"
	"log/slog"
	"net/http"
	"strings"
	"testing"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	dt "github.com/palemo/palemo/v2/api/internal/docx/docxtest"
	"github.com/palemo/palemo/v2/api/internal/knowledge"
	"github.com/palemo/palemo/v2/api/internal/objectstore"
	"github.com/palemo/palemo/v2/api/internal/server"
)

type hookedStore struct {
	objectstore.Store
	deleted func(key string)
	opening func(key string)
}

func (s *hookedStore) Delete(ctx context.Context, key string) error {
	err := s.Store.Delete(ctx, key)
	if s.deleted != nil {
		s.deleted(key)
	}
	return err
}

func (s *hookedStore) Open(ctx context.Context, key string, size int64) (io.ReadCloser, error) {
	if s.opening != nil {
		s.opening(key)
	}
	return s.Store.Open(ctx, key, size)
}

func (f *fixture) handlerWith(t *testing.T, store objectstore.Store, log io.Writer) http.Handler {
	t.Helper()
	d := f.deps()
	d.ObjectStore = store
	d.Logger = slog.New(slog.NewTextHandler(log, nil))
	return f.handler(t, handlers.New(d), server.Options{})
}

func (w *canvasWorld) open(h http.Handler) string {
	rw := do(h, req(http.MethodGet, w.item+"/document/content", w.cookie, ""))
	return itoa(int32(rw.Code)) + rw.Body.String()
}

func (w *canvasWorld) write(h http.Handler, text string, autosave bool) int {
	version := strings.Trim(do(h, req(http.MethodGet, w.item, w.cookie, "")).Header().Get("ETag"), `"`)
	r := putContent(w.item, w.cookie, version, canvasText(text))
	if autosave {
		r.URL.RawQuery = "autosave=true"
	}
	return do(h, r).Code
}

func (w *canvasWorld) startSession(t *testing.T, h http.Handler) {
	t.Helper()
	if code := w.write(h, "stored", false); code != http.StatusOK {
		t.Fatalf("save = %d", code)
	}
	if code := w.write(h, "session", true); code != http.StatusOK {
		t.Fatalf("autosave = %d", code)
	}
}

func (w *canvasWorld) workingKey(t *testing.T) string {
	t.Helper()
	key := ""
	w.db.Seed(t, w.tenant, func(tx pgx.Tx) error {
		return tx.QueryRow(context.Background(), `SELECT object_key FROM knowledge_document_working WHERE item_id = $1`, w.id).Scan(&key)
	})
	return key
}

func TestWorkingObjectIsDeletedOnlyAfterTheCommit(t *testing.T) {
	t.Parallel()
	calls := map[string]func(w *canvasWorld, t *testing.T) *http.Request{
		"close": func(w *canvasWorld, _ *testing.T) *http.Request {
			return dsIdem(http.MethodPost, w.item+"/close", w.cookie, "")
		},
		"named version": func(w *canvasWorld, t *testing.T) *http.Request {
			return ifMatchReq(http.MethodPost, w.item+"/document/versions", w.cookie, w.version(t), dsKey(), `{"name":"Final"}`)
		},
		"restore": func(w *canvasWorld, t *testing.T) *http.Request {
			return restoreReq(w.item+"/document/versions/"+w.detail(t).Document.VersionID+"/restore", w.cookie, w.version(t), dsKey())
		},
	}
	for name, call := range calls {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			w := newCanvasWorld(t)
			store := &hookedStore{Store: w.store}
			h := w.handlerWith(t, store, io.Discard)
			w.startSession(t, h)
			key := w.workingKey(t)
			r := call(w, t)
			ctx, cancel := context.WithCancel(r.Context())
			defer cancel()
			deletes := 0
			store.deleted = func(k string) {
				if k != key {
					return
				}
				deletes++
				if n := w.countRows(t, w.tenant, `SELECT count(*) FROM knowledge_document_working WHERE item_id = $1`, w.id); n != 0 {
					t.Error("the object was deleted while its row was still visible")
				}
				cancel()
			}
			if rw := do(h, r.WithContext(ctx)); rw.Code/100 != 2 {
				t.Fatalf("%s = %d %s", name, rw.Code, rw.Body)
			}
			if deletes != 1 {
				t.Fatalf("the session's object was deleted %d times", deletes)
			}
			if got := w.open(h); !strings.HasPrefix(got, "200") {
				t.Fatalf("open = %s", got)
			}
			if code := w.write(h, "again", false); code != http.StatusOK {
				t.Fatalf("save = %d", code)
			}
		})
	}
}

func TestItemOpensWhenItsSessionObjectIsMissing(t *testing.T) {
	t.Parallel()
	steps := map[string]func(w *canvasWorld, h http.Handler) int{
		"save":              func(w *canvasWorld, h http.Handler) int { return w.write(h, "next", false) },
		"autosave":          func(w *canvasWorld, h http.Handler) int { return w.write(h, "next", true) },
		"autosave the same": func(w *canvasWorld, h http.Handler) int { return w.write(h, "session", true) },
		"close": func(w *canvasWorld, h http.Handler) int {
			return do(h, dsIdem(http.MethodPost, w.item+"/close", w.cookie, "")).Code
		},
	}
	for name, step := range steps {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			w := newCanvasWorld(t)
			var log bytes.Buffer
			h := w.handlerWith(t, w.store, &log)
			w.startSession(t, h)
			if err := w.store.Delete(context.Background(), w.workingKey(t)); err != nil {
				t.Fatal(err)
			}
			if got := w.open(h); !strings.HasPrefix(got, "200") || !strings.Contains(got, "stored") {
				t.Fatalf("open = %s", got)
			}
			if !strings.Contains(log.String(), "level=ERROR") || !strings.Contains(log.String(), w.id.String()) {
				t.Fatalf("the missing object was not logged: %s", log.String())
			}
			if code := step(w, h); code/100 != 2 {
				t.Fatalf("%s = %d\n%s", name, code, log.String())
			}
			want := map[string]string{"save": "next", "autosave": "next", "autosave the same": "session", "close": "stored"}[name]
			if got := w.open(h); !strings.HasPrefix(got, "200") || !strings.Contains(got, want) {
				t.Fatalf("after %s open = %s", name, got)
			}
			if code := w.write(h, "last", false); code != http.StatusOK {
				t.Fatalf("the next save = %d", code)
			}
		})
	}
}

func TestOpenLooksAgainWhenTheSessionMovedOn(t *testing.T) {
	t.Parallel()
	w := newCanvasWorld(t)
	var log bytes.Buffer
	store := &hookedStore{Store: w.store}
	h, plain := w.handlerWith(t, store, &log), w.handlerWith(t, w.store, io.Discard)
	w.startSession(t, plain)
	first := w.workingKey(t)
	store.opening = func(key string) {
		if key == first {
			store.opening = nil
			if code := w.write(plain, "newer", true); code != http.StatusOK {
				t.Errorf("autosave = %d", code)
			}
		}
	}
	if got := w.open(h); !strings.HasPrefix(got, "200") || !strings.Contains(got, "newer") {
		t.Fatalf("open = %s", got)
	}
	if log.Len() != 0 {
		t.Fatalf("logged: %s", log.String())
	}
}

func TestCanvasSavePermissionComesBeforeTheBody(t *testing.T) {
	t.Parallel()
	w := newCanvasWorld(t)
	w.save(t, canvasText("first"))
	outsider := w.login(t, w.addUser(t, w.tenant, "outsider@example.test", "staff"))
	r := putContent(w.item, outsider, w.version(t), "")
	body := &countedBody{}
	r.Body, r.ContentLength = body, knowledge.MaxCanvasBytes
	r.Header.Set("Content-Type", "application/json")
	if rw := do(w.h, r); rw.Code != http.StatusForbidden && rw.Code != http.StatusNotFound {
		t.Fatalf("save of an outsider = %d %s", rw.Code, rw.Body)
	}
	if body.reads != 0 {
		t.Fatalf("the body was read %d times before the permission was checked", body.reads)
	}
}

type countedBody struct{ reads int }

func (b *countedBody) Read([]byte) (int, error) { b.reads++; return 0, io.ErrUnexpectedEOF }
func (b *countedBody) Close() error             { return nil }

func TestCanvasRefusesContentThatCannotBeKept(t *testing.T) {
	t.Parallel()
	w := newCanvasWorld(t)
	row := `{"height":1,"tdList":[` + strings.TrimSuffix(strings.Repeat(`{"colspan":1,"rowspan":5000,"value":[]},`, 63), ",") + `]}`
	for name, body := range map[string]string{
		"spans":   canvasDoc(`{"type":"table","value":"","trList":[` + strings.TrimSuffix(strings.Repeat(row+",", 50), ",") + `]}`),
		"nul":     canvasText(`a \u0000 b`),
		"control": canvasText(`a \u0001 b`),
		"null":    canvasDoc(`{"value":"a"},null`),
		"note":    `{"version":"1","data":{"main":[{"value":"a"}],"footnotes":{"__proto__":[{"value":"x"}]}},"options":{}}`,
	} {
		if rw := do(w.h, putContent(w.item, w.cookie, w.version(t), body)); rw.Code != http.StatusUnprocessableEntity {
			t.Errorf("%s = %d %s", name, rw.Code, rw.Body)
		}
	}
}

func TestCanvasImportWithRepeatedCommentIDs(t *testing.T) {
	t.Parallel()
	w := newCanvasWorld(t)
	const ns = `xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml"`
	c := func(id, para, text string) string {
		return `<w:comment w:id="` + id + `" w:author="R"><w:p w14:paraId="` + para + `"><w:r><w:t>` + text + `</w:t></w:r></w:p></w:comment>`
	}
	w.importFile(t, dt.Zip(dt.ContentTypes(false), dt.RootRels(),
		dt.DocumentRels(`<Relationship Id="rIdC" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/comments" Target="comments.xml"/>`+
			`<Relationship Id="rIdX" Type="http://schemas.microsoft.com/office/2011/relationships/commentsExtended" Target="commentsExtended.xml"/>`),
		dt.Document(`<w:p><w:commentRangeStart w:id="2"/><w:r><w:t>Target</w:t></w:r><w:commentRangeEnd w:id="2"/></w:p>`),
		dt.Part{Name: "word/comments.xml", Data: []byte(`<w:comments ` + ns + `>` + c("1", "A1", "reply first") + c("2", "B1", "root") + c("1", "C1", "same number") + c("3", "D1", "reply to same") + `</w:comments>`)},
		dt.Part{Name: "word/commentsExtended.xml", Data: []byte(`<w15:commentsEx xmlns:w15="http://schemas.microsoft.com/office/word/2012/wordml">` +
			`<w15:commentEx w15:paraId="A1" w15:paraIdParent="B1" w15:done="0"/><w15:commentEx w15:paraId="B1" w15:done="0"/><w15:commentEx w15:paraId="C1" w15:done="0"/><w15:commentEx w15:paraId="D1" w15:paraIdParent="C1" w15:done="0"/></w15:commentsEx>`)}))
	list := w.comments(t)
	roots := map[string]string{}
	for _, c := range list {
		if c.ParentID == nil {
			roots[c.ID] = c.Text
		}
	}
	if len(list) != 4 || len(roots) != 2 {
		t.Fatalf("%d comments, threads %v", len(list), roots)
	}
	for _, c := range list {
		if c.ParentID != nil && roots[*c.ParentID] == "" {
			t.Errorf("%q is not attached to a thread", c.Text)
		}
	}
}

func TestCommentsReturnWithARestoredImport(t *testing.T) {
	t.Parallel()
	w := newCanvasWorld(t)
	imported := w.importFile(t, docWithComments()).Document.VersionID
	mustStatus(t, do(w.h, putContent(w.item, w.cookie, w.version(t), canvasText("replaced"))), http.StatusOK)
	w.restore(t, imported)
	content := string(w.content(t).Content)
	attached := 0
	for _, c := range w.comments(t) {
		if c.ParentID == nil && c.GroupID != nil && strings.Contains(content, *c.GroupID) && !c.Detached {
			attached++
		}
	}
	if attached != 2 {
		t.Fatalf("%d of 2 passages kept their comment", attached)
	}
}

func TestDownloadLeavesOutAMissingPicture(t *testing.T) {
	t.Parallel()
	w := newCanvasWorld(t)
	var log bytes.Buffer
	h := w.handlerWith(t, w.store, &log)
	name := w.picture(t)
	w.save(t, canvasText("stored"))
	mustStatus(t, do(h, autosaveContent(w.item, w.cookie, w.version(t), pictureCanvas(name))), http.StatusOK)
	key := ""
	w.db.Seed(t, w.tenant, func(tx pgx.Tx) error {
		return tx.QueryRow(context.Background(), `SELECT object_key FROM knowledge_document_media WHERE item_id = $1`, w.id).Scan(&key)
	})
	if err := w.store.Delete(context.Background(), key); err != nil {
		t.Fatal(err)
	}
	rw := do(h, req(http.MethodGet, w.item+"/document", w.cookie, ""))
	mustStatus(t, rw, http.StatusOK)
	if text := wordFileText(t, rw.Body.Bytes()); !strings.Contains(text, "see") {
		t.Fatalf("download without the picture: %q", text)
	}
	if !strings.Contains(log.String(), name) {
		t.Fatalf("the missing picture was not logged: %s", log.String())
	}
}

func TestCanvasWithoutAVersionOpensEmptyWhenItsSessionObjectIsMissing(t *testing.T) {
	t.Parallel()
	w := newCanvasWorld(t)
	mustStatus(t, do(w.h, autosaveContent(w.item, w.cookie, w.version(t), canvasText("session"))), http.StatusOK)
	if err := w.store.Delete(context.Background(), w.workingKey(t)); err != nil {
		t.Fatal(err)
	}
	if got := w.content(t); got.VersionID != nil || strings.Contains(string(got.Content), "session") {
		t.Fatalf("content = %+v", got)
	}
	w.save(t, canvasText("again"))
	if got := w.content(t); !strings.Contains(string(got.Content), "again") {
		t.Fatalf("content = %s", got.Content)
	}
}

func TestAMissingOriginalDoesNotStopTheItem(t *testing.T) {
	t.Parallel()
	w := newCanvasWorld(t)
	imported := w.importFile(t, dt.Minimal("isi")).Document.VersionID
	if err := w.store.Delete(context.Background(), knowledge.OriginalKey(w.tenant, w.id, uuid.MustParse(imported))); err != nil {
		t.Fatal(err)
	}
	if rw := do(w.h, req(http.MethodGet, originalOf(w.item, imported), w.cookie, "")); rw.Code/100 == 2 || strings.Contains(rw.Body.String(), "originals/") {
		t.Fatalf("a missing original = %d %s", rw.Code, rw.Body)
	}
	if got := w.open(w.h); !strings.HasPrefix(got, "200") || !strings.Contains(got, "isi") {
		t.Fatalf("open = %s", got)
	}
	w.restore(t, imported)
	mustStatus(t, do(w.h, req(http.MethodGet, w.item+"/document", w.cookie, "")), http.StatusOK)
}
