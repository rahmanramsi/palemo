package server_test

import (
	"context"
	"encoding/json/v2"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/knowledge"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/server"
)

type draftDetail struct {
	ID          string  `json:"id"`
	Title       string  `json:"title"`
	Kind        string  `json:"kind"`
	DivisionID  string  `json:"division_id"`
	Status      string  `json:"status"`
	PublishedAt *string `json:"published_at"`
	Version     int32   `json:"version"`
	Document    *struct {
		VersionNumber int32 `json:"version_number"`
	} `json:"document"`
	WorkingCopy *struct {
		Sha256 string `json:"sha256"`
	} `json:"working_copy"`
}

type namedVersion struct {
	Number int32   `json:"number"`
	Name   *string `json:"name"`
}

func decodeAs[T any](t *testing.T, w *httptest.ResponseRecorder, status int) T {
	t.Helper()
	var v T
	if w.Code != status {
		t.Fatalf("status %d, want %d: %s", w.Code, status, w.Body)
	}
	if err := json.Unmarshal(w.Body.Bytes(), &v); err != nil {
		t.Fatal(err)
	}
	return v
}

func ifMatchReq(method, path, cookie, ifMatch, key, body string) *http.Request {
	r := req(method, path, cookie, body)
	if ifMatch != "" {
		r.Header.Set("If-Match", `"`+ifMatch+`"`)
	}
	if key != "" {
		r.Header.Set("Idempotency-Key", key)
	}
	return r
}

func TestKnowledgeDraftsAndEditingSessions(t *testing.T) {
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

	w := do(h, knowIdem(req(http.MethodPost, "/api/v1/knowledge", ac, `{"division_id":"`+divA.String()+`","status":"draft","kind":"sop"}`), "draft-create"))
	created := decodeAs[draftDetail](t, w, http.StatusCreated)
	if created.Status != knowledge.StatusDraft || created.Title != "Untitled document" || created.Kind != "sop" ||
		created.DivisionID != divA.String() || created.PublishedAt != nil || created.WorkingCopy != nil {
		t.Fatalf("draft defaults: %s", w.Body)
	}
	item := w.Header().Get("Location")
	replay := do(h, knowIdem(req(http.MethodPost, "/api/v1/knowledge", ac, `{"division_id":"`+divA.String()+`","status":"draft","kind":"sop"}`), "draft-create"))
	if replay.Code != http.StatusCreated || replay.Header().Get("Location") != item {
		t.Fatalf("idempotent replay = %d %s", replay.Code, replay.Header().Get("Location"))
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM knowledge_items WHERE author_id = $1`, author); n != 1 {
		t.Fatalf("items after replay = %d, want 1", n)
	}
	problemOf(t, do(h, knowIdem(req(http.MethodPost, "/api/v1/knowledge", ac, `{"division_id":"`+divA.String()+`","status":"draft","kind":"guide"}`), "draft-create")),
		http.StatusUnprocessableEntity, "idempotency_key_reused")

	content := canvasText("platypus procedure")
	w = do(h, autosaveContent(item, ac, "1", content))
	saved := decodeAs[draftDetail](t, w, http.StatusOK)
	if saved.Document != nil || saved.WorkingCopy == nil || saved.WorkingCopy.Sha256 != sha([]byte(content)) || saved.Version != 2 {
		t.Fatalf("first autosave: %s", w.Body)
	}

	hidden := func(name, cookie string) {
		t.Helper()
		problemOf(t, do(h, req(http.MethodGet, item, cookie, "")), http.StatusNotFound, httpx.CodeNotFound)
		problemOf(t, do(h, req(http.MethodGet, item+"/document", cookie, "")), http.StatusNotFound, httpx.CodeNotFound)
		problemOf(t, do(h, req(http.MethodGet, item+"/document/content", cookie, "")), http.StatusNotFound, httpx.CodeNotFound)
		problemOf(t, do(h, req(http.MethodGet, item+"/activity", cookie, "")), http.StatusNotFound, httpx.CodeNotFound)
		problemOf(t, do(h, req(http.MethodPut, "/api/v1/me/recent-knowledge/"+created.ID, cookie, "")), http.StatusNotFound, httpx.CodeNotFound)
		for _, path := range []string{listA, listA + "&q=platypus", listA + "&q=Untitled",
			listA + "&status=draft", "/api/v1/me/shared-knowledge", "/api/v1/me/shared-knowledge?q=platypus"} {
			if slices.Contains(listIDs(t, do(h, req(http.MethodGet, path, cookie, ""))), created.ID) {
				t.Errorf("%s: %s lists another user's draft", name, path)
			}
		}
	}
	hidden("division peer", pc)
	hidden("manager", mc)
	for _, path := range []string{listA + "&status=draft", listA + "&q=platypus", listA} {
		if !slices.Contains(listIDs(t, do(h, req(http.MethodGet, path, ac, ""))), created.ID) {
			t.Errorf("author: %s misses the own draft", path)
		}
	}
	if slices.Contains(listIDs(t, do(h, req(http.MethodGet, listA+"&status=published", ac, ""))), created.ID) {
		t.Error("status=published lists a draft")
	}

	second := canvasText("platypus procedure, second paragraph")
	problemOf(t, do(h, autosaveContent(item, ac, "1", second)), http.StatusPreconditionFailed, httpx.CodeVersionMismatch)
	w = do(h, autosaveContent(item, ac, "2", second))
	if decodeAs[draftDetail](t, w, http.StatusOK).Version != 3 {
		t.Fatalf("second autosave: %s", w.Body)
	}
	same := do(h, autosaveContent(item, ac, "3", second))
	if decodeAs[draftDetail](t, same, http.StatusOK).Version != 3 {
		t.Fatalf("unchanged autosave bumped the version: %s", same.Body)
	}
	versions := item + "/document/versions"
	if p := decodeOK[versionPage](t, do(h, req(http.MethodGet, versions, ac, ""))); len(p.Items) != 0 {
		t.Fatalf("autosaves created versions: %+v", p)
	}
	prefix := "tenants/" + f.tenant.String() + "/knowledge/" + created.ID + "/"
	if keys := f.objectKeys(t, prefix); len(keys) != 1 {
		t.Fatalf("objects after autosaves = %v, want only the working copy", keys)
	}
	if c := decodeAs[contentJSON](t, do(h, req(http.MethodGet, item+"/document/content", ac, "")), http.StatusOK); string(c.Content) != second {
		t.Fatalf("content serves the working copy: %s", c.Content)
	}
	if w := do(h, req(http.MethodGet, item+"/document", ac, "")); w.Code != http.StatusOK || !strings.Contains(wordFileText(t, w.Body.Bytes()), "second paragraph") {
		t.Fatalf("download serves the working copy = %d", w.Code)
	}

	problemOf(t, do(h, ifMatchReq(http.MethodPost, item+"/close", pc, "", "close-peer", "")), http.StatusNotFound, httpx.CodeNotFound)
	w = do(h, ifMatchReq(http.MethodPost, item+"/close", ac, "", "close-first", ""))
	closed := decodeAs[struct {
		Discarded bool         `json:"discarded"`
		Item      *draftDetail `json:"item"`
	}](t, w, http.StatusOK)
	if closed.Discarded || closed.Item == nil || closed.Item.Document == nil || closed.Item.Document.VersionNumber != 1 || closed.Item.WorkingCopy != nil {
		t.Fatalf("close: %s", w.Body)
	}
	version := closed.Item.Version
	if keys := f.objectKeys(t, prefix); len(keys) != 1 {
		t.Fatalf("objects after close = %v, want one version", keys)
	}

	problemOf(t, do(h, ifMatchReq(http.MethodPost, versions, ac, itoa(version), "named-none", "")), http.StatusConflict, knowledge.CodeNothingToVersion)
	third := canvasText("platypus procedure, final")
	w = do(h, autosaveContent(item, ac, itoa(version), third))
	version = decodeAs[draftDetail](t, w, http.StatusOK).Version
	problemOf(t, do(h, ifMatchReq(http.MethodPost, versions, ac, itoa(version-1), "named-stale", `{"name":"Final"}`)), http.StatusPreconditionFailed, httpx.CodeVersionMismatch)
	w = do(h, ifMatchReq(http.MethodPost, versions, ac, itoa(version), "named-first", `{"name":"  Final  "}`))
	version = decodeAs[draftDetail](t, w, http.StatusOK).Version
	vs := decodeOK[struct {
		Items []namedVersion `json:"items"`
	}](t, do(h, req(http.MethodGet, versions, ac, "")))
	if len(vs.Items) != 2 || vs.Items[0].Number != 2 || vs.Items[0].Name == nil || *vs.Items[0].Name != "Final" || vs.Items[1].Name != nil {
		t.Fatalf("named version: %+v", vs.Items)
	}
	named := decodeOK[struct {
		Items []namedVersion `json:"items"`
	}](t, do(h, req(http.MethodGet, versions+"?named=true", ac, "")))
	if len(named.Items) != 1 || named.Items[0].Number != 2 {
		t.Fatalf("named filter: %+v", named.Items)
	}

	fourth := canvasText("platypus procedure, next session")
	w = do(h, autosaveContent(item, ac, itoa(version), fourth))
	version = decodeAs[draftDetail](t, w, http.StatusOK).Version
	f.db.Seed(t, f.tenant, func(tx pgx.Tx) error {
		_, err := tx.Exec(context.Background(), `UPDATE knowledge_document_working SET updated_at = now() - interval '31 minutes'`)
		return err
	})
	fifth := canvasText("platypus procedure, after a break")
	w = do(h, autosaveContent(item, ac, itoa(version), fifth))
	version = decodeAs[draftDetail](t, w, http.StatusOK).Version
	vs = decodeOK[struct {
		Items []namedVersion `json:"items"`
	}](t, do(h, req(http.MethodGet, versions, ac, "")))
	if len(vs.Items) != 3 {
		t.Fatalf("an idle session did not become a version: %+v", vs.Items)
	}

	activity := decodeOK[struct {
		Items []struct {
			Action string `json:"action"`
		} `json:"items"`
	}](t, do(h, req(http.MethodGet, item+"/activity?limit=50", ac, "")))
	for _, e := range activity.Items {
		if e.Action == "knowledge_item.autosave_document" {
			t.Fatal("activity lists autosaves")
		}
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE action = 'knowledge_item.autosave_document' AND NOT after ? 'content'`); n != 5 {
		t.Errorf("autosave audit rows = %d, want 5", n)
	}

	problemOf(t, do(h, ifMatchReq(http.MethodPatch, item, ac, itoa(version), "", `{"status":"draft"}`)), http.StatusUnprocessableEntity, httpx.CodeValidation)
	w = do(h, ifMatchReq(http.MethodPatch, item, ac, itoa(version), "", `{"status":"published"}`))
	if p := decodeAs[draftDetail](t, w, http.StatusOK); p.Status != knowledge.StatusPublished || p.PublishedAt == nil {
		t.Fatalf("publish: %s", w.Body)
	}
	for _, c := range []string{pc, mc} {
		if w := do(h, req(http.MethodGet, item, c, "")); w.Code != http.StatusOK {
			t.Fatalf("published item = %d", w.Code)
		}
		if !slices.Contains(listIDs(t, do(h, req(http.MethodGet, listA+"&q=platypus", c, ""))), created.ID) {
			t.Error("search misses the published item")
		}
	}
	if w := do(h, req(http.MethodPut, "/api/v1/me/recent-knowledge/"+created.ID, pc, "")); w.Code != http.StatusNoContent {
		t.Fatalf("record open = %d %s", w.Code, w.Body)
	}
	if !slices.Contains(listIDs(t, do(h, req(http.MethodGet, "/api/v1/me/recent-knowledge", pc, ""))), created.ID) {
		t.Error("recent list misses the opened item")
	}

	w = do(h, knowIdem(req(http.MethodPost, "/api/v1/knowledge", ac, `{"division_id":"`+divA.String()+`","status":"draft"}`), "draft-empty"))
	empty := w.Header().Get("Location")
	problemOf(t, do(h, ifMatchReq(http.MethodPost, empty+"/close", pc, "", "close-empty-peer", "")), http.StatusNotFound, httpx.CodeNotFound)
	w = do(h, ifMatchReq(http.MethodPost, empty+"/close", ac, "", "close-empty", ""))
	if !decodeAs[struct {
		Discarded bool `json:"discarded"`
	}](t, w, http.StatusOK).Discarded {
		t.Fatalf("empty draft kept: %s", w.Body)
	}
	problemOf(t, do(h, req(http.MethodGet, empty, ac, "")), http.StatusNotFound, httpx.CodeNotFound)
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE action = 'knowledge_item.discard_empty_draft'`); n != 1 {
		t.Errorf("discard audit rows = %d, want 1", n)
	}

	w = do(h, knowIdem(req(http.MethodPost, "/api/v1/knowledge", ac, `{"division_id":"`+divA.String()+`","status":"draft"}`), "draft-evidence"))
	cited := w.Header().Get("Location")
	kpi, checkin := f.seedTaskWork(t, f.tenant, divA, f.admin, nil).kpi, uuid.NewV7()
	f.exec(t, f.tenant, `INSERT INTO kpi_checkins (id, tenant_id, kpi_id, period_start, value, created_by, updated_by)
		VALUES ($1, $2, $3, date_trunc('year', now())::date, 5, $4, $4)`, checkin, f.tenant, kpi, f.admin)
	f.exec(t, f.tenant, `INSERT INTO kpi_checkin_evidence (tenant_id, kpi_id, checkin_id, kind, knowledge_id, created_by)
		VALUES ($1, $2, $3, 'knowledge', $4, $5)`, f.tenant, kpi, checkin, strings.TrimPrefix(cited, "/api/v1/knowledge/"), f.admin)
	closeDiscards := func(key string) bool {
		t.Helper()
		return decodeAs[struct {
			Discarded bool `json:"discarded"`
		}](t, do(h, ifMatchReq(http.MethodPost, cited+"/close", ac, "", key, "")), http.StatusOK).Discarded
	}
	if closeDiscards("close-evidence") {
		t.Fatal("empty draft used as KPI evidence was discarded")
	}
	if w := do(h, req(http.MethodGet, cited, ac, "")); w.Code != http.StatusOK {
		t.Fatalf("evidence draft = %d %s", w.Code, w.Body)
	}
	f.exec(t, f.tenant, `DELETE FROM kpi_checkin_evidence WHERE checkin_id = $1`, checkin)
	if !closeDiscards("close-no-evidence") {
		t.Error("empty draft kept after its evidence was removed")
	}

	problemOf(t, do(h, knowIdem(req(http.MethodPost, "/api/v1/knowledge", ac, `{"kind":"guide","title":"No division"}`), "no-division")),
		http.StatusUnprocessableEntity, httpx.CodeValidation)
	w = do(h, knowIdem(req(http.MethodPost, "/api/v1/knowledge", ac, `{"division_id":"`+divA.String()+`","kind":"guide","title":"Old style"}`), "published-default"))
	if p := decodeAs[draftDetail](t, w, http.StatusCreated); p.Status != knowledge.StatusPublished || p.PublishedAt == nil {
		t.Fatalf("create without status: %s", w.Body)
	}
}

func itoa(n int32) string {
	b, _ := json.Marshal(n)
	return string(b)
}
