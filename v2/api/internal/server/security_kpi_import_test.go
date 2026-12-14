package server_test

import (
	"bytes"
	"encoding/json/v2"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/xuri/excelize/v2"

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/kpiimport"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/server"
)

// Package 5 R8/R9: Excel import/export of objectives. Tenant isolation
// (404), the objective-create right (403 for staff), body limits (413),
// media type (415), unreadable files and commits with error rows (422,
// nothing written), dry runs never write, idempotent commit bound to the
// file bytes, and export → import round trip = all unchanged.

type importResult struct {
	DryRun    bool `json:"dry_run"`
	Committed bool `json:"committed"`
	Summary   struct {
		CanCommit  bool  `json:"can_commit"`
		ErrorCount int32 `json:"error_count"`
		Entities   []struct {
			Entity    string `json:"entity"`
			Create    int32  `json:"create"`
			Update    int32  `json:"update"`
			Unchanged int32  `json:"unchanged"`
			Error     int32  `json:"error"`
		} `json:"entities"`
	} `json:"summary"`
	Rows []struct {
		Sheet   string   `json:"sheet"`
		Row     int32    `json:"row"`
		Entity  string   `json:"entity"`
		Status  string   `json:"status"`
		Key     string   `json:"key"`
		ID      *string  `json:"id"`
		Changed []string `json:"changed_fields"`
		Issues  []struct {
			Severity string `json:"severity"`
			Code     string `json:"code"`
		} `json:"issues"`
	} `json:"rows"`
}

func decodeImport(t *testing.T, w *httptest.ResponseRecorder) importResult {
	t.Helper()
	if w.Code != http.StatusOK {
		t.Fatalf("status %d: %s", w.Code, w.Body)
	}
	var r importResult
	if err := json.Unmarshal(w.Body.Bytes(), &r); err != nil {
		t.Fatal(err)
	}
	return r
}

func xlsxReq(method, path, cookie, contentType string, body []byte) *http.Request {
	r := httptest.NewRequest(method, path, bytes.NewReader(body))
	if contentType != "" {
		r.Header.Set("Content-Type", contentType)
	}
	r.Header.Set("Sec-Fetch-Site", "same-origin")
	if cookie != "" {
		r.Header.Set("Cookie", cookie)
	}
	return r
}

// ownerLikeWorkbook mimics the owner's "KPI Business Development 2027"
// layout: numbered objective names, percent-formatted targets, bullet key
// activities, a "KPI Utama" row matched by its words and one unmatched row.
func ownerLikeWorkbook(t *testing.T, year int, kpiObjective string) []byte {
	t.Helper()
	f := excelize.NewFile()
	must := func(err error) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
	}
	set := func(sh, ax string, v any) { must(f.SetCellValue(sh, ax, v)) }
	must(f.SetSheetName("Sheet1", kpiimport.SheetObjectives))
	for _, n := range []string{"Ringkasan", kpiimport.SheetKPIDetail, kpiimport.SheetKPIMain} {
		_, err := f.NewSheet(n)
		must(err)
	}
	pct, err := f.NewStyle(&excelize.Style{NumFmt: 10})
	must(err)
	vm := kpiimport.SheetObjectives
	set(vm, "A4", "Bagian")
	set(vm, "B4", "Pernyataan")
	set(vm, "A5", "Visi")
	set(vm, "B5", "Tumbuh sehat.")
	set(vm, "A6", "Misi 1: Pelanggan")
	set(vm, "B6", "Fokus pada pelanggan.")
	set(vm, "A8", "Objective")
	set(vm, "B8", "Pernyataan")
	set(vm, "C8", "Misi")
	set(vm, "A9", "1. Grow revenue")
	set(vm, "B9", "More paying clients.")
	set(vm, "C9", "Misi 1")
	kd := kpiimport.SheetKPIDetail
	for i, h := range []string{"No", "Objective", "KPI", "Key Activities", "Target (teks)", "Target Numerik", "Arah", "Baseline", "Aktual", "Status", "PIC", "Frekuensi"} {
		ax, _ := excelize.CoordinatesToCellName(i+1, 3)
		set(kd, ax, h)
	}
	set(kd, "A4", 1)
	set(kd, "B4", kpiObjective)
	set(kd, "C4", "12 evaluasi bulanan terlaksana dalam setahun")
	set(kd, "D4", "- Memimpin evaluasi\n- Menulis catatan")
	set(kd, "E4", "Satu kali setiap bulan")
	set(kd, "F4", 12)
	set(kd, "G4", "Min")
	set(kd, "K4", "pic@example.test")
	set(kd, "L4", "Bulanan")
	set(kd, "A5", 2)
	set(kd, "B5", kpiObjective)
	set(kd, "C5", "Persentase follow-up selesai")
	set(kd, "D5", "Follow-up")
	set(kd, "F5", 0.8)
	must(f.SetCellStyle(kd, "F5", "F5", pct))
	set(kd, "G5", "Min")
	set(kd, "K5", "Nobody Known")
	set(kd, "L5", "Kuartal")
	km := kpiimport.SheetKPIMain
	set(km, "A2", "Tahun:")
	set(km, "B2", year)
	for i, h := range []string{"KPI Utama", "Satuan", "Agregasi", "Target Numerik", "Arah", "Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"} {
		ax, _ := excelize.CoordinatesToCellName(i+1, 4)
		set(km, ax, h)
	}
	set(km, "A5", "Evaluasi bulanan terlaksana")
	set(km, "B5", "kali")
	set(km, "C5", "Total")
	set(km, "F5", 1)
	set(km, "A6", "Klien baru yang membayar")
	set(km, "B6", "klien")
	set(km, "C6", "Total")
	set(km, "F6", 3)
	buf, err := f.WriteToBuffer()
	must(err)
	return buf.Bytes()
}

func TestKpiImportExport(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	year := time.Now().Year()
	ys := strconv.Itoa(year)

	div := f.seedDivision(t, f.tenant, "BD")
	sup := f.addUser(t, f.tenant, "sup@example.test", "supervisor")
	f.seedSupervisor(t, f.tenant, div, sup, f.admin)
	staff := f.addUser(t, f.tenant, "staff@example.test", "staff")
	pic := f.addUser(t, f.tenant, "pic@example.test", "staff")
	f.seedTeam(t, f.tenant, div, "BD Team", staff, pic)
	supC, staffC := f.login(t, sup), f.login(t, staff)

	other := f.db.SeedTenant(t, "Other")
	otherAdmin := f.addUser(t, other, "oa@example.test", "admin")
	otherDiv := f.seedDivision(t, other, "Foreign")
	otherC := f.loginIn(t, other, otherAdmin)

	base := "/api/v1/divisions/" + div.String()
	preview := base + "/imports/objectives/preview?year=" + ys
	commit := base + "/imports/objectives?year=" + ys
	export := base + "/exports/objectives?year=" + ys
	template := base + "/imports/objectives/template"
	file := ownerLikeWorkbook(t, year, "1. Grow revenue")
	const ct = kpiimport.MediaTypeXLSX

	// Tenant isolation: another tenant's admin, and this tenant's admin on
	// the foreign division, get 404 everywhere (valid file).
	foreign := "/api/v1/divisions/" + otherDiv.String()
	for _, r := range []*http.Request{
		xlsxReq(http.MethodPost, preview, otherC, ct, file),
		idempotent(xlsxReq(http.MethodPost, commit, otherC, ct, file), "imp-x1"),
		req(http.MethodGet, export, otherC, ""),
		req(http.MethodGet, template, otherC, ""),
		xlsxReq(http.MethodPost, foreign+"/imports/objectives/preview?year="+ys, f.cookie, ct, file),
		idempotent(xlsxReq(http.MethodPost, foreign+"/imports/objectives?year="+ys, f.cookie, ct, file), "imp-x2"),
		req(http.MethodGet, foreign+"/exports/objectives?year="+ys, f.cookie, ""),
		req(http.MethodGet, foreign+"/imports/objectives/template", f.cookie, ""),
	} {
		problemOf(t, do(h, r), http.StatusNotFound, httpx.CodeNotFound)
	}
	// Staff (division member) may read but not import.
	problemOf(t, do(h, xlsxReq(http.MethodPost, preview, staffC, ct, file)), http.StatusForbidden, httpx.CodeForbidden)
	problemOf(t, do(h, idempotent(xlsxReq(http.MethodPost, commit, staffC, ct, file), "imp-s")), http.StatusForbidden, httpx.CodeForbidden)
	if w := do(h, req(http.MethodGet, template, staffC, "")); w.Code != http.StatusOK {
		t.Fatalf("staff template: %d %s", w.Code, w.Body)
	}

	// Body checks: > 10 MiB → 413; wrong media type → 415; unreadable → 422.
	big := make([]byte, kpiimport.MaxFileBytes+1)
	problemOf(t, do(h, xlsxReq(http.MethodPost, preview, supC, ct, big)), http.StatusRequestEntityTooLarge, httpx.CodePayloadTooLarge)
	problemOf(t, do(h, idempotent(xlsxReq(http.MethodPost, commit, supC, ct, big), "imp-big")), http.StatusRequestEntityTooLarge, httpx.CodePayloadTooLarge)
	for _, bad := range []string{"application/json", "text/plain"} {
		problemOf(t, do(h, xlsxReq(http.MethodPost, preview, supC, bad, file)), http.StatusUnsupportedMediaType, httpx.CodeUnsupportedMedia)
	}
	for _, junk := range [][]byte{[]byte("not a workbook"), file[:len(file)/2], {0xD0, 0xCF, 0x11, 0xE0, 1, 2, 3}} {
		problemOf(t, do(h, xlsxReq(http.MethodPost, preview, supC, "application/octet-stream", junk)), http.StatusUnprocessableEntity, kpiimport.CodeImportFileInvalid)
	}

	counts := func() string {
		return strconv.Itoa(f.countRows(t, f.tenant, `SELECT count(*) FROM objectives`)) + "/" +
			strconv.Itoa(f.countRows(t, f.tenant, `SELECT count(*) FROM kpis`)) + "/" +
			strconv.Itoa(f.countRows(t, f.tenant, `SELECT count(*) FROM tasks`)) + "/" +
			strconv.Itoa(f.countRows(t, f.tenant, `SELECT count(*) FROM division_missions`)) + "/" +
			strconv.Itoa(f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events`))
	}
	before := counts()

	// Dry run (supervisor): everything new, warnings, nothing written.
	p := decodeImport(t, do(h, xlsxReq(http.MethodPost, preview, supC, ct, file)))
	if !p.DryRun || p.Committed || !p.Summary.CanCommit || p.Summary.ErrorCount != 0 {
		t.Fatalf("preview: %+v", p)
	}
	statuses := map[string]string{}
	codes := map[string]bool{}
	for _, r := range p.Rows {
		statuses[r.Entity+" "+r.Key] = r.Status
		for _, i := range r.Issues {
			codes[i.Code] = true
		}
	}
	for _, k := range []string{
		"objective objective:" + ys + ":Grow revenue",
		"kpi kpi:Grow revenue/12 evaluasi bulanan terlaksana dalam setahun",
		"kpi kpi:Grow revenue/Klien baru yang membayar",
		"task task:Grow revenue/12 evaluasi bulanan terlaksana dalam setahun/Menulis catatan",
		"checkin checkin:Grow revenue/12 evaluasi bulanan terlaksana dalam setahun/" + ys + "-01",
	} {
		if statuses[k] != "create" {
			t.Errorf("preview %q = %q (rows %v)", k, statuses[k], statuses)
		}
	}
	for _, c := range []string{"pic_not_found", "kpi_matched_by_words"} {
		if !codes[c] {
			t.Errorf("preview lacks warning %s", c)
		}
	}
	if got := counts(); got != before {
		t.Fatalf("dry run wrote: %s → %s", before, got)
	}

	// Commit with an error row (unknown objective): 422, nothing written.
	badFile := ownerLikeWorkbook(t, year, "9. Does not exist")
	problemOf(t, do(h, idempotent(xlsxReq(http.MethodPost, commit, supC, ct, badFile), "imp-bad")), http.StatusUnprocessableEntity, kpiimport.CodeImportHasErrors)
	if got := counts(); got != before {
		t.Fatalf("failed commit wrote: %s → %s", before, got)
	}

	// Commit: all created; replay with the same key returns the same
	// result; the same key with another file is rejected.
	w := do(h, idempotent(xlsxReq(http.MethodPost, commit, supC, ct, file), "imp-ok"))
	c := decodeImport(t, w)
	if !c.Committed || c.DryRun {
		t.Fatalf("commit: %s", w.Body)
	}
	for _, r := range c.Rows {
		if r.Entity != "vision" && r.Status != "create" {
			t.Errorf("commit row %s %s = %s", r.Entity, r.Key, r.Status)
		}
		if r.ID == nil {
			t.Errorf("commit row %s %s has no id", r.Entity, r.Key)
		}
	}
	replay := do(h, idempotent(xlsxReq(http.MethodPost, commit, supC, ct, file), "imp-ok"))
	if replay.Code != http.StatusOK || replay.Body.String() != w.Body.String() {
		t.Fatalf("replay: %d %s", replay.Code, replay.Body)
	}
	problemOf(t, do(h, idempotent(xlsxReq(http.MethodPost, commit, supC, ct, badFile), "imp-ok")), http.StatusUnprocessableEntity, "idempotency_key_reused")
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM kpis WHERE tracking_only AND actual_source = 'checkins' AND name = 'Klien baru yang membayar'`); n != 1 {
		t.Errorf("monitoring KPI rows = %d", n)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM kpis WHERE unit = '%' AND target = 80 AND frequency = 'quarterly' AND pic_id IS NULL`); n != 1 {
		t.Errorf("percent KPI rows = %d", n)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM kpis WHERE pic_id = $1 AND actual_source = 'checkins'`, pic); n != 1 {
		t.Errorf("PIC/check-in KPI rows = %d", n)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE action = 'division.import_objectives'`); n != 1 {
		t.Errorf("summary audit events = %d", n)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE action IN ('objective.create', 'kpi.create', 'task.create')`); n != 1+3+3 {
		t.Errorf("record audit events = %d", n)
	}

	// Check-ins are written in one batch (PC-4): one audit event per
	// check-in with the actor and request id, no before state on create.
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM kpi_checkins`); n != 2 {
		t.Errorf("check-ins = %d", n)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE action = 'kpi.checkin_upsert'
		AND actor_type = 'user' AND actor_id IS NOT NULL AND request_id IS NOT NULL AND before IS NULL
		AND after->'checkin'->>'value' IS NOT NULL`); n != 2 {
		t.Errorf("check-in audit events = %d", n)
	}
	// A value changed in the app is replaced by the file's value on the next
	// commit (status update): the app's note is kept, the check-in version
	// and the KPI version each go up once, the audit has before/after.
	f.exec(t, f.tenant, `UPDATE kpi_checkins SET value = 7, note = 'from the app' WHERE value = 1`)
	kpiVersion := func() int {
		return f.countRows(t, f.tenant, `SELECT k.version FROM kpis k JOIN kpi_checkins c ON c.kpi_id = k.id WHERE c.note = 'from the app'`)
	}
	v0 := kpiVersion()
	c2 := decodeImport(t, do(h, idempotent(xlsxReq(http.MethodPost, commit, supC, ct, file), "imp-ok-2")))
	updated := 0
	for _, r := range c2.Rows {
		if r.Entity == "checkin" && r.Status == "update" {
			updated++
		} else if r.Status != "unchanged" {
			t.Errorf("second commit row %s %s = %s", r.Entity, r.Key, r.Status)
		}
	}
	if !c2.Committed || updated != 1 {
		t.Fatalf("second commit: committed=%v updated check-ins=%d", c2.Committed, updated)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM kpi_checkins WHERE value = 1 AND note = 'from the app' AND version = 2`); n != 1 {
		t.Errorf("replaced check-in rows = %d", n)
	}
	if v := kpiVersion(); v != v0+1 {
		t.Errorf("KPI version %d → %d, want one bump", v0, v)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE action = 'kpi.checkin_upsert'
		AND before->'checkin'->>'value' = '7' AND after->'checkin'->>'value' = '1'`); n != 1 {
		t.Errorf("replace audit events = %d", n)
	}
	// An unreadable file on the commit route (parsed before the idempotency
	// transaction) is still 422 import_file_invalid.
	problemOf(t, do(h, idempotent(xlsxReq(http.MethodPost, commit, supC, ct, []byte("not a workbook")), "imp-junk")),
		http.StatusUnprocessableEntity, kpiimport.CodeImportFileInvalid)

	// The same file again: nothing to do.
	assertAllUnchanged := func(name string, r importResult) {
		t.Helper()
		if !r.Summary.CanCommit {
			t.Fatalf("%s: cannot commit: %+v", name, r)
		}
		for _, row := range r.Rows {
			if row.Status != "unchanged" {
				t.Errorf("%s: %s %s %s = %s %v", name, row.Sheet, row.Entity, row.Key, row.Status, row.Changed)
			}
		}
	}
	assertAllUnchanged("re-import", decodeImport(t, do(h, xlsxReq(http.MethodPost, preview, supC, ct, file))))

	// Export (staff may read): attachment, nosniff, xlsx; re-importing it
	// changes nothing.
	w = do(h, req(http.MethodGet, export, staffC, ""))
	if w.Code != http.StatusOK || w.Header().Get("Content-Type") != ct || w.Header().Get("X-Content-Type-Options") != "nosniff" ||
		!strings.HasPrefix(w.Header().Get("Content-Disposition"), "attachment;") {
		t.Fatalf("export: %d %v", w.Code, w.Header())
	}
	exported := w.Body.Bytes()
	assertAllUnchanged("export round trip", decodeImport(t, do(h, xlsxReq(http.MethodPost, preview, supC, ct, exported))))

	// The template parses as an import with nothing in it.
	w = do(h, req(http.MethodGet, template, supC, ""))
	if w.Code != http.StatusOK || !strings.HasPrefix(w.Header().Get("Content-Disposition"), "attachment;") {
		t.Fatalf("template: %d %v", w.Code, w.Header())
	}
	if r := decodeImport(t, do(h, xlsxReq(http.MethodPost, preview, supC, ct, w.Body.Bytes()))); len(r.Rows) != 0 || !r.Summary.CanCommit {
		t.Fatalf("template preview: %+v", r)
	}

	// Past year: supervisors may not import (admin only).
	problemOf(t, do(h, xlsxReq(http.MethodPost, base+"/imports/objectives/preview?year="+strconv.Itoa(year-1), supC, ct, file)),
		http.StatusForbidden, authz.CodeObjectiveYearClosed)
}
