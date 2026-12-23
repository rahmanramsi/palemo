package server_test

import (
	"archive/zip"
	"bytes"
	"context"
	"encoding/json/v2"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"regexp"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/collab"
	"github.com/palemo/palemo/v2/api/internal/files"
	"github.com/palemo/palemo/v2/api/internal/platform/config"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/server"
)

type storedFileJSON struct {
	Name        string `json:"name"`
	MediaType   string `json:"media_type"`
	SizeBytes   int64  `json:"size_bytes"`
	Sha256      string `json:"sha256"`
	Status      string `json:"status"`
	Previewable bool   `json:"previewable"`
}

type attachmentJSON struct {
	ID        string         `json:"id"`
	CanDelete bool           `json:"can_delete"`
	File      storedFileJSON `json:"file"`
}

type attachmentListJSON struct {
	Items     []attachmentJSON `json:"items"`
	CanUpload bool             `json:"can_upload"`
	Limits    struct {
		MaxBytes int64 `json:"max_bytes"`
		MaxFiles int   `json:"max_files"`
	} `json:"limits"`
}

type evidenceJSON struct {
	ID        string          `json:"id"`
	Kind      string          `json:"kind"`
	URL       *string         `json:"url"`
	Title     *string         `json:"title"`
	CanDelete bool            `json:"can_delete"`
	File      *storedFileJSON `json:"file"`
	Knowledge *struct {
		ID       string  `json:"id"`
		Title    *string `json:"title"`
		Readable bool    `json:"readable"`
	} `json:"knowledge"`
}

type evidenceListJSON struct {
	Items   []evidenceJSON `json:"items"`
	CanEdit bool           `json:"can_edit"`
}

var (
	pngBytes = append([]byte("\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR"), bytes.Repeat([]byte{0}, 200)...)
	pdfBytes = []byte("%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n")
)

func ooxml(t *testing.T, parts map[string]string) []byte {
	t.Helper()
	var buf bytes.Buffer
	zw := zip.NewWriter(&buf)
	for name, body := range parts {
		w, err := zw.Create(name)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := io.WriteString(w, body); err != nil {
			t.Fatal(err)
		}
	}
	if err := zw.Close(); err != nil {
		t.Fatal(err)
	}
	return buf.Bytes()
}

const docxTypes = `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
	`<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`

func validDocx(t *testing.T) []byte {
	return ooxml(t, map[string]string{"[Content_Types].xml": docxTypes, "word/document.xml": "<w:document/>"})
}

func rawUpload(path, cookie, name string, body []byte) *http.Request {
	r := req(http.MethodPost, path+"?name="+url.QueryEscape(name), cookie, "")
	r.Body = io.NopCloser(bytes.NewReader(body))
	r.ContentLength = int64(len(body))
	r.Header.Set("Content-Type", "application/octet-stream")
	r.Header.Set("Idempotency-Key", "k-"+uuid.NewV7().String())
	return r
}

func attachPath(task uuid.UUID) string { return "/api/v1/tasks/" + task.String() + "/attachments" }

func mustAttachment(t *testing.T, w *httptest.ResponseRecorder) attachmentJSON {
	t.Helper()
	if w.Code != http.StatusCreated {
		t.Fatalf("upload = %d %s", w.Code, w.Body)
	}
	return jsonOf[attachmentJSON](t, w.Body.Bytes())
}

func (f *fixture) objectCount(t *testing.T) int {
	t.Helper()
	keys, err := f.store.List(context.Background(), files.ObjectPrefix, "", 1000)
	if err != nil {
		t.Fatal(err)
	}
	return len(keys)
}

func newFilesEnv(t *testing.T, limits config.Upload) *collabEnv {
	t.Helper()
	e := newCollabEnv(t)
	deps := e.f.deps()
	deps.Files = &files.Service{Store: e.f.store, Limits: limits}
	e.h = e.f.handler(t, handlers.New(deps), server.Options{UploadMaxBytes: limits.MaxBytes})
	return e
}

func TestTaskAttachmentDownloadHeadersAndRules(t *testing.T) {
	t.Parallel()
	e := newFilesEnv(t, config.Upload{})
	f, h := e.f, e.h

	a := mustAttachment(t, do(h, rawUpload(attachPath(e.task), e.cCookie, "Laporan Ü.png", pngBytes)))
	if a.File.MediaType != files.MediaPNG || a.File.Status != files.StatusAvailable || !a.File.Previewable || a.File.SizeBytes != int64(len(pngBytes)) || len(a.File.Sha256) != 64 {
		t.Fatalf("attachment = %+v", a)
	}
	pdf := mustAttachment(t, do(h, rawUpload(attachPath(e.task), e.aCookie, "plan.pdf", pdfBytes)))

	if got := e.kinds(t, e.staffA); len(got) != 0 {
		t.Fatalf("attachments notified a follower: %v", got)
	}
	if got := e.kinds(t, e.staffC); len(got) != 0 {
		t.Fatalf("uploader notified about own upload: %v", got)
	}
	if n := f.countRows(t, f.tenant, `SELECT attachment_count FROM tasks WHERE id = $1`, e.task); n != 2 {
		t.Fatalf("attachment_count = %d", n)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE action = 'task_attachment.create' AND entity_id = $1`, e.task); n != 2 {
		t.Fatalf("audit rows = %d", n)
	}

	file := attachPath(e.task) + "/" + a.ID + "/file"
	w := do(h, req(http.MethodGet, file, e.aCookie, ""))
	if w.Code != http.StatusOK || !bytes.Equal(w.Body.Bytes(), pngBytes) {
		t.Fatalf("download = %d", w.Code)
	}
	cd := w.Header().Get("Content-Disposition")
	if !strings.HasPrefix(cd, "attachment;") || !strings.Contains(cd, "filename*=UTF-8''") || !strings.Contains(cd, ".png") {
		t.Fatalf("Content-Disposition = %q", cd)
	}
	if w.Header().Get("X-Content-Type-Options") != "nosniff" || w.Header().Get("Content-Type") != files.MediaPNG || w.Header().Get("Cache-Control") != "no-store" {
		t.Fatalf("download headers = %v", w.Header())
	}
	if cd := do(h, req(http.MethodGet, file+"?inline=true", e.aCookie, "")).Header().Get("Content-Disposition"); !strings.HasPrefix(cd, "inline;") {
		t.Fatalf("inline image disposition = %q", cd)
	}
	pw := do(h, req(http.MethodGet, attachPath(e.task)+"/"+pdf.ID+"/file?inline=true", e.aCookie, ""))
	if cd := pw.Header().Get("Content-Disposition"); pw.Code != http.StatusOK || !strings.HasPrefix(cd, "attachment;") {
		t.Fatalf("inline pdf = %d %q", pw.Code, cd)
	}

	l := jsonOf[attachmentListJSON](t, do(h, req(http.MethodGet, attachPath(e.task), e.aCookie, "")).Body.Bytes())
	if len(l.Items) != 2 || !l.CanUpload || l.Limits.MaxFiles != collab.MaxAttachmentsPerTask || l.Limits.MaxBytes != config.DefaultUploadMaxBytes {
		t.Fatalf("list = %+v", l)
	}

	mgrList := jsonOf[attachmentListJSON](t, do(h, req(http.MethodGet, attachPath(e.task), e.mgrCookie, "")).Body.Bytes())
	if len(mgrList.Items) != 2 {
		t.Fatalf("manager list = %+v", mgrList)
	}

	one := attachPath(e.task) + "/" + a.ID
	problemOf(t, do(h, req(http.MethodDelete, one, e.aCookie, "")), http.StatusForbidden, httpx.CodeForbidden)
	if w := do(h, req(http.MethodDelete, one, e.cCookie, "")); w.Code != http.StatusNoContent {
		t.Fatalf("uploader delete = %d %s", w.Code, w.Body)
	}
	problemOf(t, do(h, req(http.MethodGet, file, e.aCookie, "")), http.StatusNotFound, httpx.CodeNotFound)
	if w := do(h, req(http.MethodDelete, one, e.cCookie, "")); w.Code != http.StatusNoContent {
		t.Fatalf("repeated delete = %d %s", w.Code, w.Body)
	}
	if n := f.countRows(t, f.tenant, `SELECT attachment_count FROM tasks WHERE id = $1`, e.task); n != 1 {
		t.Fatalf("attachment_count after delete = %d", n)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM stored_files WHERE deleted_at IS NOT NULL`); n != 1 {
		t.Fatalf("released files = %d", n)
	}
	adminCookie := f.login(t, f.admin)
	if w := do(h, req(http.MethodDelete, attachPath(e.task)+"/"+pdf.ID, adminCookie, "")); w.Code != http.StatusNoContent {
		t.Fatalf("admin moderation delete = %d %s", w.Code, w.Body)
	}

	f.exec(t, f.tenant, `UPDATE tasks SET status = 'done', completed_at = now() WHERE id = $1`, e.task)
	problemOf(t, do(h, rawUpload(attachPath(e.task), e.aCookie, "late.png", pngBytes)), http.StatusConflict, "task_closed")
}

func TestTaskAttachmentIsolation(t *testing.T) {
	t.Parallel()
	e := newFilesEnv(t, config.Upload{})
	f, h := e.f, e.h
	a := mustAttachment(t, do(h, rawUpload(attachPath(e.task), e.aCookie, "a.png", pngBytes)))

	other := f.db.SeedTenant(t, "Other")
	otherAdmin := f.addUser(t, other, "admin@other.test", "admin")
	otherDiv := f.seedDivision(t, other, "Secret")
	foreign := f.seedTaskWork(t, other, otherDiv, otherAdmin, &otherAdmin)

	one := attachPath(e.task) + "/" + a.ID
	for name, r := range map[string]*http.Request{
		"other division list":     req(http.MethodGet, attachPath(e.task), e.bCookie, ""),
		"other division download": req(http.MethodGet, one+"/file", e.bCookie, ""),
		"other division upload":   rawUpload(attachPath(e.task), e.bCookie, "x.png", pngBytes),
		"other division delete":   req(http.MethodDelete, one, e.bCookie, ""),
		"cross-tenant list":       req(http.MethodGet, attachPath(foreign.task), f.cookie, ""),
		"cross-tenant upload":     rawUpload(attachPath(foreign.task), f.cookie, "x.png", pngBytes),
		"wrong task download":     req(http.MethodGet, attachPath(foreign.task)+"/"+a.ID+"/file", f.cookie, ""),
		"unknown attachment":      req(http.MethodGet, attachPath(e.task)+"/"+uuid.NewV7().String()+"/file", e.aCookie, ""),
	} {
		t.Run(name, func(t *testing.T) {
			problemOf(t, do(h, r), http.StatusNotFound, httpx.CodeNotFound)
		})
	}
	if n := f.objectCount(t); n != 1 {
		t.Fatalf("objects after rejected uploads = %d", n)
	}
	if n := f.countRows(t, other, `SELECT count(*) FROM stored_files`); n != 0 {
		t.Fatalf("other tenant files = %d", n)
	}
}

func TestUploadTypeAllowlistFromContent(t *testing.T) {
	t.Parallel()
	e := newFilesEnv(t, config.Upload{})
	f, h := e.f, e.h
	path := attachPath(e.task)
	adminCookie := f.login(t, f.admin)

	cases := []struct {
		name string
		body []byte
	}{
		{"page.html", []byte("<html><body>x</body></html>")},
		{"logo.svg", []byte(`<svg xmlns="http://www.w3.org/2000/svg"></svg>`)},
		{"bundle.zip", ooxml(t, map[string]string{"a.txt": "a"})},
		{"setup.exe", append([]byte("MZ"), bytes.Repeat([]byte{0}, 64)...)},
		{"report.pdf", []byte("<html><script>alert(1)</script></html>")},
		{"photo.png", pdfBytes},
		{"fake.docx", ooxml(t, map[string]string{"a.txt": "a"})},
		{"wrongmain.docx", ooxml(t, map[string]string{"[Content_Types].xml": strings.ReplaceAll(docxTypes, "wordprocessingml.document.main", "spreadsheetml.sheet.main"), "word/document.xml": "x"})},
		{"macro.docx", ooxml(t, map[string]string{"[Content_Types].xml": docxTypes, "word/document.xml": "x", "word/vbaProject.bin": "x"})},
		{"data.csv", []byte("name,value\nok,1\n<script>alert(1)</script>,2\n")},
		{"nul.csv", []byte("a,b\n\x00\x01,2\n")},
		{"noext", pngBytes},
	}
	for i, c := range cases {
		cookie := e.aCookie
		if i%2 == 1 {
			cookie = adminCookie
		}
		t.Run(c.name, func(t *testing.T) {
			problemOf(t, do(h, rawUpload(path, cookie, c.name, c.body)), http.StatusUnsupportedMediaType, files.CodeTypeNotAllowed)
		})
	}
	if n := f.objectCount(t); n != 0 {
		t.Fatalf("rejected uploads left %d objects", n)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM stored_files`); n != 0 {
		t.Fatalf("rejected uploads left %d rows", n)
	}
	d := mustAttachment(t, do(h, rawUpload(path, e.cCookie, "Notulen.docx", validDocx(t))))
	if d.File.MediaType != files.MediaDOCX || d.File.Previewable {
		t.Fatalf("docx = %+v", d.File)
	}
	c := mustAttachment(t, do(h, rawUpload(path, e.cCookie, "data.csv", []byte("name,value\nBudi,1\n"))))
	cw := do(h, req(http.MethodGet, path+"/"+c.ID+"/file?inline=true", e.cCookie, ""))
	if !strings.HasPrefix(cw.Header().Get("Content-Disposition"), "attachment;") || cw.Header().Get("X-Content-Type-Options") != "nosniff" {
		t.Fatalf("csv headers = %v", cw.Header())
	}
}

func TestUploadsAcceptFilesUpToTheUploadLimit(t *testing.T) {
	t.Parallel()
	e := newFilesEnv(t, config.Upload{})
	f, h := e.f, e.h
	photo := append(append([]byte{}, pngBytes[:16]...), bytes.Repeat([]byte{1}, 5<<20)...)

	a := mustAttachment(t, do(h, rawUpload(attachPath(e.task), e.aCookie, "photo.png", photo)))
	if a.File.SizeBytes != int64(len(photo)) {
		t.Fatalf("stored size = %d, want %d", a.File.SizeBytes, len(photo))
	}

	uploads, _ := handlers.FileTransferPatterns(server.APIBasePath)
	if len(uploads) == 0 {
		t.Fatal("no upload routes")
	}
	ids := regexp.MustCompile(`\{[a-z_]+\}`)
	for _, pattern := range uploads {
		path := ids.ReplaceAllString(strings.TrimPrefix(pattern, http.MethodPost+" "), uuid.NewV7().String())
		if w := do(h, rawUpload(path, f.cookie, "photo.png", photo)); w.Code != http.StatusNotFound {
			t.Errorf("%s with 5 MB = %d %s, want 404 for the unknown parent", pattern, w.Code, w.Body)
		}
		over := rawUpload(path, f.cookie, "photo.png", pngBytes)
		over.ContentLength = config.DefaultUploadMaxBytes + 1
		problemOf(t, do(h, over), http.StatusRequestEntityTooLarge, httpx.CodePayloadTooLarge)
	}
}

func TestUploadSizeQuotaLengthAndIdempotency(t *testing.T) {
	t.Parallel()
	e := newFilesEnv(t, config.Upload{MaxBytes: 1024, TenantQuota: 2500})
	f, h := e.f, e.h
	path := attachPath(e.task)
	png := func(n int) []byte {
		return append(append([]byte{}, pngBytes[:16]...), bytes.Repeat([]byte{1}, n-16)...)
	}

	problemOf(t, do(h, rawUpload(path, e.aCookie, "big.png", png(2000))), http.StatusRequestEntityTooLarge, httpx.CodePayloadTooLarge)

	chunked := rawUpload(path, e.aCookie, "c.png", png(100))
	chunked.ContentLength = -1
	problemOf(t, do(h, chunked), http.StatusLengthRequired, httpx.CodeLengthRequired)

	short := rawUpload(path, e.aCookie, "s.png", png(100))
	short.ContentLength = 500
	if w := do(h, short); w.Code != http.StatusBadRequest {
		t.Fatalf("short body = %d %s", w.Code, w.Body)
	}

	first := rawUpload(path, e.aCookie, "one.png", png(1000))
	key := first.Header.Get("Idempotency-Key")
	a := mustAttachment(t, do(h, first))
	replay := rawUpload(path, e.aCookie, "one.png", png(1000))
	replay.Header.Set("Idempotency-Key", key)
	if b := mustAttachment(t, do(h, replay)); b.ID != a.ID {
		t.Fatalf("replay created %s, want %s", b.ID, a.ID)
	}
	reuse := rawUpload(path, e.aCookie, "one.png", png(900))
	reuse.Header.Set("Idempotency-Key", key)
	if w := do(h, reuse); w.Code != http.StatusUnprocessableEntity {
		t.Fatalf("key reuse with other content = %d %s", w.Code, w.Body)
	}
	noKey := rawUpload(path, e.aCookie, "n.png", png(100))
	noKey.Header.Del("Idempotency-Key")
	if w := do(h, noKey); w.Code != http.StatusBadRequest {
		t.Fatalf("missing key = %d %s", w.Code, w.Body)
	}

	mustAttachment(t, do(h, rawUpload(path, e.cCookie, "two.png", png(1000))))
	problemOf(t, do(h, rawUpload(path, e.aCookie, "three.png", png(1000))), http.StatusConflict, files.CodeQuotaExceeded)
	if n := f.objectCount(t); n != 2 {
		t.Fatalf("objects after quota rejection = %d", n)
	}
	if n := f.countRows(t, f.tenant, `SELECT used_bytes FROM tenant_file_usage`); n != 2000 {
		t.Fatalf("used bytes = %d", n)
	}
	if w := do(h, req(http.MethodDelete, path+"/"+a.ID, e.aCookie, "")); w.Code != http.StatusNoContent {
		t.Fatalf("delete = %d %s", w.Code, w.Body)
	}
	if n := f.countRows(t, f.tenant, `SELECT used_bytes FROM tenant_file_usage`); n != 1000 {
		t.Fatalf("used bytes after delete = %d", n)
	}
	mustAttachment(t, do(h, rawUpload(path, e.aCookie, "three.png", png(1000))))
}

func TestStoredFilePurgeAndOrphanCleanup(t *testing.T) {
	t.Parallel()
	e := newFilesEnv(t, config.Upload{})
	f, h := e.f, e.h
	ctx := context.Background()
	keep := mustAttachment(t, do(h, rawUpload(attachPath(e.task), e.aCookie, "keep.png", pngBytes)))
	gone := mustAttachment(t, do(h, rawUpload(attachPath(e.task), e.aCookie, "gone.png", pngBytes)))
	if w := do(h, req(http.MethodDelete, attachPath(e.task)+"/"+gone.ID, e.aCookie, "")); w.Code != http.StatusNoContent {
		t.Fatalf("delete = %d", w.Code)
	}
	orphan := files.ObjectKey(f.tenant, uuid.NewV7())
	if err := f.store.Put(ctx, orphan, bytes.NewReader(pngBytes), int64(len(pngBytes)), files.MediaPNG); err != nil {
		t.Fatal(err)
	}
	foreign := "files/not-a-tenant/x"
	if err := f.store.Put(ctx, foreign, bytes.NewReader(pngBytes), int64(len(pngBytes)), files.MediaPNG); err != nil {
		t.Fatal(err)
	}
	wd := files.WorkerDeps{Pool: f.db.App, Store: f.store, Owner: f.owner}

	if n, err := files.Purge(ctx, wd, time.Now()); err != nil || n != 0 {
		t.Fatalf("purge inside grace = %d %v", n, err)
	}
	if n, err := files.Purge(ctx, wd, time.Now().Add(files.PurgeGrace+time.Minute)); err != nil || n != 1 {
		t.Fatalf("purge = %d %v", n, err)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM stored_files WHERE purged_at IS NOT NULL`); n != 1 {
		t.Fatalf("purged rows = %d", n)
	}

	if res, err := files.NewOrphanCleaner(wd).Run(ctx, time.Now()); err != nil || res.Deleted != 0 {
		t.Fatalf("young orphans removed: %+v %v", res, err)
	}
	res, err := files.NewOrphanCleaner(wd).Run(ctx, time.Now().Add(files.OrphanMinAge+time.Minute))
	if err != nil || res.Deleted != 1 {
		t.Fatalf("orphan cleanup = %+v %v", res, err)
	}
	keys, err := f.store.List(ctx, files.ObjectPrefix, "", 100)
	if err != nil {
		t.Fatal(err)
	}
	want := map[string]bool{files.ObjectKey(f.tenant, uuid.MustParse(keep.ID)): true, foreign: true}
	if len(keys) != len(want) {
		t.Fatalf("objects left = %v", keys)
	}
	for _, k := range keys {
		if !want[k.Key] {
			t.Fatalf("unexpected object %s left; all %v", k.Key, keys)
		}
	}
	if w := do(h, req(http.MethodGet, attachPath(e.task)+"/"+keep.ID+"/file", e.aCookie, "")); w.Code != http.StatusOK {
		t.Fatalf("kept file download = %d", w.Code)
	}
}

func TestKpiEvidenceSecurityAndRules(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	deps := f.deps()
	deps.Now = func() time.Time { return checkinClock }
	deps.Files = &files.Service{Store: f.store}
	h := f.handler(t, handlers.New(deps), server.Options{})

	div := f.seedDivision(t, f.tenant, "Sales")
	divB := f.seedDivision(t, f.tenant, "Ops")
	pic := f.addUser(t, f.tenant, "pic@example.test", "staff")
	staff := f.addUser(t, f.tenant, "staff@example.test", "staff")
	outsider := f.addUser(t, f.tenant, "out@example.test", "staff")
	f.seedTeam(t, f.tenant, div, "Team", pic, staff)
	f.seedTeam(t, f.tenant, divB, "Ops", outsider)
	picCookie, staffCookie, outCookie := f.login(t, pic), f.login(t, staff), f.login(t, outsider)
	obj := f.seedObjective(t, f.tenant, div, f.admin, 2027, "Grow")
	kpi := f.seedCheckinKPI(t, f.tenant, div, obj, f.admin, &pic)
	checkin := uuid.NewV7()
	f.exec(t, f.tenant, `INSERT INTO kpi_checkins (id, tenant_id, kpi_id, period_start, value, created_by, updated_by)
		VALUES ($1, $2, $3, '2027-07-01', 5, $4, $4)`, checkin, f.tenant, kpi, pic)
	base := "/api/v1/kpis/" + kpi.String() + "/checkins/" + checkin.String() + "/evidence"

	linkW := do(h, idemReq(http.MethodPost, base, picCookie, `{"kind":"url","url":"  https://example.test/report  ","title":"Laporan"}`))
	if linkW.Code != http.StatusCreated {
		t.Fatalf("url evidence = %d %s", linkW.Code, linkW.Body)
	}
	if ev := jsonOf[evidenceJSON](t, linkW.Body.Bytes()); ev.Kind != "url" || ev.URL == nil || *ev.URL != "https://example.test/report" {
		t.Fatalf("url evidence = %+v", ev)
	}
	problemOf(t, do(h, idemReq(http.MethodPost, base, picCookie, `{"kind":"url","url":"https://example.test/report"}`)), http.StatusConflict, "evidence_duplicate")
	for _, bad := range []string{`javascript:alert(1)`, `ftp://example.test/x`, `https://`, `data:text/html,x`} {
		b, _ := json.Marshal(map[string]string{"kind": "url", "url": bad})
		if w := do(h, idemReq(http.MethodPost, base, picCookie, string(b))); w.Code != http.StatusUnprocessableEntity {
			t.Fatalf("url %q = %d %s", bad, w.Code, w.Body)
		}
	}

	item := f.seedKnowledge(t, f.tenant, div, pic, "Panduan")
	kw := do(h, idemReq(http.MethodPost, base, picCookie, `{"kind":"knowledge","knowledge_id":"`+item.String()+`"}`))
	if kw.Code != http.StatusCreated {
		t.Fatalf("knowledge evidence = %d %s", kw.Code, kw.Body)
	}
	hidden := f.seedKnowledge(t, f.tenant, divB, outsider, "Rahasia")
	problemOf(t, do(h, idemReq(http.MethodPost, base, picCookie, `{"kind":"knowledge","knowledge_id":"`+hidden.String()+`"}`)), http.StatusUnprocessableEntity, httpx.CodeValidation)

	fw := do(h, rawUpload(base+"/files", picCookie, "bukti.pdf", pdfBytes))
	if fw.Code != http.StatusCreated {
		t.Fatalf("file evidence = %d %s", fw.Code, fw.Body)
	}
	fe := jsonOf[evidenceJSON](t, fw.Body.Bytes())
	if fe.Kind != "file" || fe.File == nil || fe.File.MediaType != files.MediaPDF {
		t.Fatalf("file evidence = %+v", fe)
	}
	problemOf(t, do(h, rawUpload(base+"/files", picCookie, "x.svg", []byte("<svg/>"))), http.StatusUnsupportedMediaType, files.CodeTypeNotAllowed)

	fileURL := base + "/" + fe.ID + "/file"
	if w := do(h, req(http.MethodGet, fileURL, staffCookie, "")); w.Code != http.StatusOK || !strings.HasPrefix(w.Header().Get("Content-Disposition"), "attachment;") || w.Header().Get("X-Content-Type-Options") != "nosniff" {
		t.Fatalf("team download = %d %v", w.Code, w.Header())
	}
	l := jsonOf[evidenceListJSON](t, do(h, req(http.MethodGet, base, staffCookie, "")).Body.Bytes())
	if len(l.Items) != 3 || l.CanEdit {
		t.Fatalf("staff list = %+v", l)
	}
	if pl := jsonOf[evidenceListJSON](t, do(h, req(http.MethodGet, base, picCookie, "")).Body.Bytes()); !pl.CanEdit {
		t.Fatalf("pic can_edit = false")
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE action = 'kpi.checkin_evidence_add' AND entity_id = $1`, kpi); n != 3 {
		t.Fatalf("evidence audits = %d", n)
	}

	problemOf(t, do(h, idemReq(http.MethodPost, base, staffCookie, `{"kind":"url","url":"https://example.test/s"}`)), http.StatusForbidden, httpx.CodeForbidden)
	problemOf(t, do(h, rawUpload(base+"/files", staffCookie, "s.pdf", pdfBytes)), http.StatusForbidden, httpx.CodeForbidden)
	problemOf(t, do(h, req(http.MethodDelete, base+"/"+fe.ID, staffCookie, "")), http.StatusForbidden, httpx.CodeForbidden)
	for _, r := range []*http.Request{
		req(http.MethodGet, base, outCookie, ""),
		req(http.MethodGet, fileURL, outCookie, ""),
		rawUpload(base+"/files", outCookie, "o.pdf", pdfBytes),
	} {
		problemOf(t, do(h, r), http.StatusNotFound, httpx.CodeNotFound)
	}

	other := f.db.SeedTenant(t, "Other")
	otherAdmin := f.addUser(t, other, "admin@other.test", "admin")
	oDiv := f.seedDivision(t, other, "Secret")
	oObj := f.seedObjective(t, other, oDiv, otherAdmin, 2027, "Secret")
	oKpi := f.seedCheckinKPI(t, other, oDiv, oObj, otherAdmin, nil)
	oCheckin := uuid.NewV7()
	f.exec(t, other, `INSERT INTO kpi_checkins (id, tenant_id, kpi_id, period_start, value, created_by, updated_by)
		VALUES ($1, $2, $3, '2027-07-01', 5, $4, $4)`, oCheckin, other, oKpi, otherAdmin)
	ob := "/api/v1/kpis/" + oKpi.String() + "/checkins/" + oCheckin.String() + "/evidence"
	for _, r := range []*http.Request{
		req(http.MethodGet, ob, f.cookie, ""),
		idemReq(http.MethodPost, ob, f.cookie, `{"kind":"url","url":"https://example.test/x"}`),
		rawUpload(ob+"/files", f.cookie, "x.pdf", pdfBytes),
		req(http.MethodGet, ob+"/"+fe.ID+"/file", f.cookie, ""),
		req(http.MethodGet, "/api/v1/kpis/"+kpi.String()+"/checkins/"+oCheckin.String()+"/evidence", f.cookie, ""),
	} {
		problemOf(t, do(h, r), http.StatusNotFound, httpx.CodeNotFound)
	}

	for i := range 7 {
		b, _ := json.Marshal(map[string]string{"kind": "url", "url": "https://example.test/" + string(rune('a'+i))})
		if w := do(h, idemReq(http.MethodPost, base, picCookie, string(b))); w.Code != http.StatusCreated {
			t.Fatalf("evidence %d = %d %s", i, w.Code, w.Body)
		}
	}
	problemOf(t, do(h, idemReq(http.MethodPost, base, picCookie, `{"kind":"url","url":"https://example.test/z"}`)), http.StatusConflict, "evidence_limit_reached")

	if w := do(h, req(http.MethodDelete, base+"/"+fe.ID, picCookie, "")); w.Code != http.StatusNoContent {
		t.Fatalf("remove evidence = %d %s", w.Code, w.Body)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM stored_files WHERE deleted_at IS NOT NULL`); n != 1 {
		t.Fatalf("removed evidence file not released: %d", n)
	}
	if w := do(h, rawUpload(base+"/files", picCookie, "again.pdf", pdfBytes)); w.Code != http.StatusCreated {
		t.Fatalf("file evidence again = %d %s", w.Code, w.Body)
	}
	f.exec(t, f.tenant, `DELETE FROM kpi_checkins WHERE id = $1`, checkin)
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM stored_files WHERE deleted_at IS NULL`); n != 0 {
		t.Fatalf("check-in delete left live files: %d", n)
	}
	if n := f.countRows(t, f.tenant, `SELECT used_bytes FROM tenant_file_usage`); n != 0 {
		t.Fatalf("usage after cascade = %d", n)
	}
}
