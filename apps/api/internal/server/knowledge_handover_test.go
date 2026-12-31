package server_test

import (
	"context"
	"io"
	"net/http"
	"slices"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/api/internal/platform/httpx"
)

type writersWorld struct {
	*documentWorld
	other string
}

func newWritersWorld(t *testing.T) *writersWorld {
	t.Helper()
	w := &writersWorld{documentWorld: newDocumentWorld(t)}
	id := w.addUser(t, w.tenant, "supervisor@example.test", "")
	w.seedSupervisor(t, w.tenant, w.div, id, w.admin)
	w.other = w.login(t, id)
	return w
}

func (w *writersWorld) auto(t *testing.T, cookie, text string) contentDetail {
	t.Helper()
	return decodeAs[contentDetail](t, do(w.h, autosaveContent(w.item, cookie, w.version(t), richText(text))), http.StatusOK)
}

func (w *writersWorld) history(t *testing.T) []string {
	t.Helper()
	list := w.versions(t)
	out := make([]string, 0, len(list))
	for i, v := range slices.Backward(list) {
		if int(v.Number) != len(list)-i {
			t.Fatalf("version numbers: %+v", list)
		}
		content := decodeOK[contentJSON](t, do(w.h, req(http.MethodGet, w.item+"/document/versions/"+v.ID+"/content", w.cookie, "")))
		text, _ := strings.CutPrefix(string(content.Content), strings.TrimSuffix(richText(""), `"}]}]}}`))
		out = append(out, map[bool]string{true: "a", false: "s"}[v.CreatedBy.ID == w.author.String()]+":"+strings.TrimSuffix(text, `"}]}]}}`))
	}
	return out
}

func (w *writersWorld) expect(t *testing.T, what string, want ...string) {
	t.Helper()
	if got := w.history(t); !slices.Equal(got, want) {
		t.Fatalf("%s: history %q, want %q", what, got, want)
	}
	working := w.countRows(t, w.tenant, `SELECT count(*) FROM knowledge_document_working WHERE item_id = $1`, w.id)
	if keys := w.objectKeys(t, w.prefix()); len(keys) != len(want)+working {
		t.Fatalf("%s: objects %v for %d versions", what, keys, len(want))
	}
}

func (w *writersWorld) versionKey(t *testing.T, version string) string {
	t.Helper()
	key := ""
	w.db.Seed(t, w.tenant, func(tx pgx.Tx) error {
		return tx.QueryRow(context.Background(), `SELECT object_key FROM knowledge_document_versions WHERE id = $1`, version).Scan(&key)
	})
	return key
}

func TestAnotherWriterKeepsTheLastWritersText(t *testing.T) {
	t.Parallel()
	w := newWritersWorld(t)
	w.auto(t, w.cookie, "first of the author")
	w.auto(t, w.cookie, "last of the author")
	w.expect(t, "one writer")
	d := w.auto(t, w.other, "everything replaced")
	w.expect(t, "another writer replaced everything", "a:last of the author")
	if d.WorkingCopy == nil || d.Document == nil || d.Document.VersionNumber != 1 {
		t.Fatalf("detail: %+v", d)
	}
	if got := string(w.content(t).Content); got != richText("everything replaced") {
		t.Fatalf("content: %s", got)
	}
	w.auto(t, w.other, "everything replaced twice")
	w.expect(t, "the same writer goes on", "a:last of the author")
	w.auto(t, w.cookie, "mine again")
	w.auto(t, w.other, "no, mine")
	w.auto(t, w.cookie, "stop")
	w.expect(t, "taking turns quickly", "a:last of the author", "s:everything replaced twice", "a:mine again", "s:no, mine")
	if n := w.countRows(t, w.tenant, `SELECT count(*) FROM audit_events WHERE action = 'knowledge_item.create_document_version' AND entity_id = $1`, w.id); n != 4 {
		t.Fatalf("%d audited versions", n)
	}
}

func TestTakingTurnsDoesNotFillTheHistory(t *testing.T) {
	t.Parallel()
	w := newWritersWorld(t)
	text := "start"
	for i := range 8 {
		cookie := w.cookie
		if i%2 == 1 {
			cookie = w.other
		}
		text += " and more " + itoa(int32(i))
		w.auto(t, cookie, text)
	}
	w.expect(t, "text that only grows", "a:"+strings.TrimSuffix(text, " and more 7"))
	if n := w.countRows(t, w.tenant, `SELECT count(*) FROM audit_events WHERE action = 'knowledge_item.create_document_version' AND entity_id = $1
		AND after ? 'replaced_version_id' AND after ? 'replaced_sha256' AND (after->>'version_number')::int = 1`, w.id); n != 6 {
		t.Fatalf("%d audited replacements", n)
	}
	w.auto(t, w.cookie, "start")
	w.expect(t, "a turn that removed text", "s:"+text)
	w.auto(t, w.other, "start over")
	w.expect(t, "the turn after it", "s:"+text, "a:start")
}

func TestVersionsPeopleRelyOnAreNotReplaced(t *testing.T) {
	t.Parallel()
	w := newWritersWorld(t)
	w.save(t, richText("saved"))
	w.auto(t, w.cookie, "saved one")
	w.expect(t, "a saved version", "a:saved")
	w.auto(t, w.other, "saved one two")
	w.expect(t, "the first turn", "a:saved", "a:saved one")

	named := decodeAs[contentDetail](t, do(w.h, ifMatchReq(http.MethodPost, w.item+"/document/versions", w.other, w.version(t), dsKey(), `{"name":"Final"}`)), http.StatusOK)
	if named.Document.VersionNumber != 3 {
		t.Fatalf("named: %+v", named.Document)
	}
	w.auto(t, w.other, "saved one two three")
	w.auto(t, w.cookie, "saved one two three four")
	w.expect(t, "after a named version", "a:saved", "a:saved one", "s:saved one two", "s:saved one two three")

	turn := w.versions(t)[0]
	w.exec(t, w.tenant, `UPDATE knowledge_document_versions SET handover_since = now() - interval '31 minutes' WHERE id = $1`, turn.ID)
	w.auto(t, w.other, "saved one two three four five")
	w.expect(t, "half an hour later", "a:saved", "a:saved one", "s:saved one two", "s:saved one two three", "a:saved one two three four")

	restored := w.versions(t)[0].ID
	w.save(t, richText("other"))
	w.restore(t, restored)
	before := len(w.versions(t))
	w.auto(t, w.other, "saved one two three four again")
	w.auto(t, w.cookie, "saved one two three four again and")
	if n := len(w.versions(t)); n != before+1 {
		t.Fatalf("%d versions after a restored one, want %d", n, before+1)
	}
	if rw := do(w.h, req(http.MethodGet, w.item+"/document/versions/"+restored+"/content", w.cookie, "")); rw.Code != http.StatusOK {
		t.Fatalf("the restored version = %d", rw.Code)
	}
}

func TestARestoredTurnIsKept(t *testing.T) {
	t.Parallel()
	w := newWritersWorld(t)
	w.auto(t, w.cookie, "one")
	w.auto(t, w.other, "one two")
	turn := w.versions(t)[0].ID
	w.restore(t, turn)
	w.exec(t, w.tenant, `UPDATE knowledge_documents SET current_version_id = $1 WHERE item_id = $2`, turn, w.id)
	before := len(w.versions(t))
	w.auto(t, w.cookie, "one two three")
	w.auto(t, w.other, "one two three four")
	if n := len(w.versions(t)); n != before+1 {
		t.Fatalf("%d versions, want %d", n, before+1)
	}
	mustStatus(t, do(w.h, req(http.MethodGet, w.item+"/document/versions/"+turn+"/content", w.cookie, "")), http.StatusOK)
}

func TestAFailedTurnChangesNothing(t *testing.T) {
	t.Parallel()
	w := newWritersWorld(t)
	w.auto(t, w.cookie, "one")
	w.auto(t, w.other, "one two")
	w.expect(t, "before", "a:one")
	version, content := w.version(t), string(w.content(t).Content)
	w.exec(t, w.tenant, `CREATE FUNCTION refuse_working() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'refused'; END $$`)
	w.exec(t, w.tenant, `CREATE TRIGGER refuse_working BEFORE INSERT OR UPDATE ON knowledge_document_working FOR EACH ROW EXECUTE FUNCTION refuse_working()`)
	if rw := do(w.h, autosaveContent(w.item, w.cookie, version, richText("one two three"))); rw.Code != http.StatusInternalServerError {
		t.Fatalf("save = %d %s", rw.Code, rw.Body)
	}
	w.exec(t, w.tenant, `DROP TRIGGER refuse_working ON knowledge_document_working`)
	w.expect(t, "after a failed save", "a:one")
	if w.version(t) != version || string(w.content(t).Content) != content {
		t.Fatal("a failed save changed the document")
	}
	problemOf(t, do(w.h, autosaveContent(w.item, w.cookie, "1", richText("stale"))), http.StatusPreconditionFailed, httpx.CodeVersionMismatch)
	w.expect(t, "after a stale save", "a:one")
	w.auto(t, w.cookie, "one two three")
	w.expect(t, "after the retry", "s:one two")
}

func TestATurnWhoseTextCannotBeComparedIsKept(t *testing.T) {
	t.Parallel()
	w := newWritersWorld(t)
	w.auto(t, w.cookie, "one")
	w.auto(t, w.other, "one two")
	key := w.versionKey(t, w.versions(t)[0].ID)
	if err := w.store.Delete(context.Background(), key); err != nil {
		t.Fatal(err)
	}
	w.auto(t, w.cookie, "one two three")
	if list := w.versions(t); len(list) != 2 || list[0].Number != 2 {
		t.Fatalf("versions: %+v", list)
	}

	if err := w.store.Delete(context.Background(), w.workingKey(t)); err != nil {
		t.Fatal(err)
	}
	h := w.handlerWith(t, w.store, io.Discard)
	mustStatus(t, do(h, autosaveContent(w.item, w.other, w.version(t), richText("four"))), http.StatusOK)
	if list := w.versions(t); len(list) != 2 {
		t.Fatalf("versions after a missing working copy: %+v", list)
	}
}

func TestOnlyOneOfTwoWritersTakesTheTurn(t *testing.T) {
	t.Parallel()
	w := newWritersWorld(t)
	w.auto(t, w.cookie, "one")
	version := w.version(t)
	codes := make(chan int, 6)
	for i := range cap(codes) {
		cookie := w.cookie
		if i%2 == 0 {
			cookie = w.other
		}
		go func() {
			codes <- do(w.h, autosaveContent(w.item, cookie, version, richText("one saver "+itoa(int32(i))))).Code
		}()
	}
	won := 0
	for range cap(codes) {
		if code := <-codes; code == http.StatusOK {
			won++
		} else if code != http.StatusPreconditionFailed {
			t.Errorf("save = %d", code)
		}
	}
	if list := w.versions(t); won != 1 || len(list) > 1 {
		t.Fatalf("%d saves won, versions %+v", won, list)
	}
	if keys, n := w.objectKeys(t, w.prefix()), len(w.versions(t))+1; len(keys) != n {
		t.Fatalf("objects %v, want %d", keys, n)
	}
}
