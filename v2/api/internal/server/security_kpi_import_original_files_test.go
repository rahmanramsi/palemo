package server_test

import (
	"context"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/xuri/excelize/v2"

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/kpiimport"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/server"
)

type fileSheet struct {
	name   string
	rows   [][]any
	merged [][2]string
}

type percentCell float64

func workbookOf(t *testing.T, sheets ...fileSheet) []byte {
	t.Helper()
	x := excelize.NewFile()
	must := func(err error) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
	}
	percent, err := x.NewStyle(&excelize.Style{NumFmt: 9})
	must(err)
	for i, s := range sheets {
		if i == 0 {
			must(x.SetSheetName("Sheet1", s.name))
		} else {
			_, err := x.NewSheet(s.name)
			must(err)
		}
		for r, row := range s.rows {
			for c, v := range row {
				if v == nil || v == "" {
					continue
				}
				ax, err := excelize.CoordinatesToCellName(c+1, r+1)
				must(err)
				if p, ok := v.(percentCell); ok {
					must(x.SetCellValue(s.name, ax, float64(p)))
					must(x.SetCellStyle(s.name, ax, ax, percent))
					continue
				}
				must(x.SetCellValue(s.name, ax, v))
			}
		}
		for _, m := range s.merged {
			must(x.MergeCell(s.name, m[0], m[1]))
		}
	}
	buf, err := x.WriteToBuffer()
	must(err)
	return buf.Bytes()
}

type originalImportEnv struct {
	f                      *fixture
	h                      http.Handler
	year                   int
	div                    uuid.UUID
	manager, supervisor    uuid.UUID
	managerC, supervisorC  string
	sari, bima             uuid.UUID
	previewPath, commitURL string
}

func newOriginalImportEnv(t *testing.T) *originalImportEnv {
	t.Helper()
	f := newFixture(t)
	e := &originalImportEnv{f: f, h: f.handler(t, handlers.New(f.deps()), server.Options{}), year: time.Now().UTC().Year() + 1}
	e.div = f.seedDivision(t, f.tenant, "Bakery")
	e.manager = f.addUser(t, f.tenant, "manager@example.test", "manager")
	e.supervisor = f.addUser(t, f.tenant, "supervisor@example.test", "supervisor")
	f.seedSupervisor(t, f.tenant, e.div, e.supervisor, f.admin)
	e.sari = f.addUser(t, f.tenant, "sari@example.test", "staff")
	e.bima = f.addUser(t, f.tenant, "bima@example.test", "staff")
	f.seedTeam(t, f.tenant, e.div, "Bakers", e.sari, e.bima)
	f.db.Seed(t, f.tenant, func(tx pgx.Tx) error {
		for id, name := range map[uuid.UUID]string{e.sari: "Sari", e.bima: "Bima"} {
			if _, err := tx.Exec(context.Background(), `UPDATE users SET display_name = $2 WHERE id = $1`, id, name); err != nil {
				return err
			}
		}
		return nil
	})
	e.managerC, e.supervisorC = f.login(t, e.manager), f.login(t, e.supervisor)
	base := "/api/v1/divisions/" + e.div.String() + "/imports/objectives"
	e.previewPath, e.commitURL = base+"/preview?year="+strconv.Itoa(e.year), base+"?year="+strconv.Itoa(e.year)
	return e
}

func (e *originalImportEnv) preview(t *testing.T, cookie string, file []byte) importResult {
	t.Helper()
	return decodeImport(t, do(e.h, xlsxReq(http.MethodPost, e.previewPath, cookie, kpiimport.MediaTypeXLSX, file)))
}

func (e *originalImportEnv) commit(t *testing.T, cookie, key string, file []byte) importResult {
	t.Helper()
	return decodeImport(t, do(e.h, idempotent(xlsxReq(http.MethodPost, e.commitURL, cookie, kpiimport.MediaTypeXLSX, file), key)))
}

func (e *originalImportEnv) texts(t *testing.T, sql string, args ...any) []string {
	t.Helper()
	var out []string
	e.f.db.Seed(t, e.f.tenant, func(tx pgx.Tx) error {
		rows, err := tx.Query(context.Background(), sql, args...)
		if err != nil {
			return err
		}
		out, err = pgx.CollectRows(rows, pgx.RowTo[string])
		return err
	})
	return out
}

func (e *originalImportEnv) counts(t *testing.T, tenant uuid.UUID) string {
	t.Helper()
	out := make([]string, 0, 6)
	for _, table := range []string{"division_missions", "objectives", "kpis", "projects", "tasks", "task_assignees"} {
		out = append(out, table+"="+strconv.Itoa(e.f.countRows(t, tenant, "SELECT count(*) FROM "+table+" WHERE tenant_id = $1", tenant)))
	}
	return strings.Join(out, " ")
}

func rowStatuses(r importResult) map[string]string {
	out := map[string]string{}
	for _, row := range r.Rows {
		out[row.Key] = row.Status
	}
	return out
}

func errorsOf(r importResult) string {
	var out []string
	for _, i := range r.Issues {
		if i.Severity == "error" {
			out = append(out, i.Code+": "+i.Message)
		}
	}
	for _, row := range r.Rows {
		for _, i := range row.Issues {
			if i.Severity == "error" {
				out = append(out, row.Key+" "+i.Code+": "+i.Message)
			}
		}
	}
	return strings.Join(out, "; ")
}

func issueValues(r importResult) map[string]string {
	out := map[string]string{}
	for _, row := range r.Rows {
		for _, i := range row.Issues {
			value := ""
			if i.Value != nil {
				value = *i.Value
			}
			out[row.Key+" "+i.Code] = value
		}
	}
	return out
}

func wantTexts(t *testing.T, what string, got []string, want ...string) {
	t.Helper()
	if !slices.Equal(got, want) {
		t.Errorf("%s:\n got %q\nwant %q", what, got, want)
	}
}

const (
	kpiFacts = `SELECT concat_ws('|', k.name, coalesce(k.unit, '-'), coalesce(k.baseline::float8::text, '-'), coalesce(k.target::float8::text, '-'),
	k.frequency, k.aggregation, k.tracking_only::text, coalesce(replace(k.definition, chr(10), ' / '), '-')) FROM kpis k ORDER BY k.name`
	taskPeople = `SELECT t.title || ': ' || coalesce(string_agg(u.display_name, '+' ORDER BY u.display_name), '-')
	FROM tasks t LEFT JOIN task_assignees a ON a.task_id = t.id LEFT JOIN users u ON u.id = a.user_id GROUP BY t.id, t.title ORDER BY t.title`
	longFirstSentence = "Menata etalase roti setiap pagi sebelum toko dibuka."
)

func longActivity() string {
	return longFirstSentence + " " + strings.Repeat("Catat roti yang habis lebih dulu. ", 8) + "Selesai."
}

func codedWorkbook(t *testing.T, year int) []byte {
	return workbookOf(t,
		fileSheet{name: kpiimport.SheetObjectives, rows: [][]any{
			{"Bagian", "Pernyataan"},
			{"Visi", "Roti segar setiap hari."},
			{"Misi", "Menjual roti yang enak."},
			nil,
			{"Objective", "Pernyataan"},
			{"G1. Toko ramai", "Lebih banyak pembeli."},
			{"G2. Dapur rapi", "Dapur bersih."},
		}},
		fileSheet{name: kpiimport.SheetKPIDetail, rows: [][]any{
			{"No", "Objective", "KPI", "Key Activities", "Target (teks)", "Target Numerik", "Arah", "Baseline", "PIC", "Frekuensi"},
			{1, "G1. Toko ramai sepanjang tahun", "K01: 240 roti tawar terjual", longActivity(), "240 roti", 240, "Min", 197, "Mas Sari & Pak Bima", "Mingguan"},
			{2, "G2. Dapur rapi", "Dapur lolos pemeriksaan", "Membersihkan oven", "Minimal 90% lolos", 0.9, "Min", nil, "Bu Tidak Dikenal dan Sari", "Dua mingguan"},
			{3, nil, "Membuka cabang baru", "1. Mencari lokasi\n2. Menyewa ruko", nil, nil, nil, nil, "Sari", nil},
		}},
		fileSheet{name: kpiimport.SheetKPIMain, rows: [][]any{
			nil,
			{"Tahun:", year},
			nil,
			{"KPI Utama", "Satuan", "Agregasi", "Target Numerik", "Arah", "Jan", "Feb", "Mar"},
			{"K1 Roti tawar laku", "roti", "Total", 240, "Min"},
			{"2. Dapur lolos pemeriksaan", "kali", "Total", 0.9, "Min"},
			{"Pesanan salah alamat", "%", "Rata-rata", "5%", "Maks"},
		}},
	)
}

func TestKpiImportReadsAnOriginalFileWithCodesAndAProject(t *testing.T) {
	t.Parallel()
	e := newOriginalImportEnv(t)
	file := codedWorkbook(t, e.year)
	ys := strconv.Itoa(e.year)

	before := e.counts(t, e.f.tenant)
	p := e.preview(t, e.supervisorC, file)
	if !p.Summary.CanCommit || p.Summary.ErrorCount != 0 {
		t.Fatalf("preview has errors: %v %s", rowStatuses(p), errorsOf(p))
	}
	if got := e.counts(t, e.f.tenant); got != before {
		t.Fatalf("preview wrote: %s → %s", before, got)
	}
	issues := issueValues(p)
	kpi, kitchen := "kpi:G1. Toko ramai/K01: 240 roti tawar terjual", "kpi:G2. Dapur rapi/Dapur lolos pemeriksaan"
	for key, want := range map[string]string{
		"objective:" + ys + ":G1. Toko ramai mission_defaulted":        "Misi 1: Menjual roti yang enak.",
		kpi + " objective_matched_by_code":                             "G1. Toko ramai",
		kpi + " kpi_matched_by_code":                                   "K01: 240 roti tawar terjual",
		kpi + " baseline_in_definition":                                "197",
		kpi + " frequency_as_monthly":                                  "Mingguan",
		kitchen + " unit_from_percent":                                 "kali",
		kitchen + " pic_not_found":                                     "Bu Tidak Dikenal",
		"kpi:G1. Toko ramai/Pesanan salah alamat target_in_definition": "5%",
		"project:" + ys + ":Membuka cabang baru pic_not_imported":      "Sari",
	} {
		if got, ok := issues[key]; !ok || got != want {
			t.Errorf("issue %q = %q (present %v), want %q", key, got, ok, want)
		}
	}
	if t.Failed() {
		t.Logf("issues: %q", issues)
	}

	first := e.commit(t, e.supervisorC, "orig-1", file)
	if !first.Committed {
		t.Fatalf("not committed: %+v", first)
	}
	last := strconv.Itoa(e.year - 1)
	wantTexts(t, "kpis", e.texts(t, kpiFacts),
		"Dapur lolos pemeriksaan|%|-|90|monthly|average|false|Minimal 90% lolos / Frekuensi: Dua mingguan",
		"K01: 240 roti tawar terjual|roti|-|240|monthly|sum|false|240 roti / Frekuensi: Mingguan / Hasil "+last+": 197",
		"Pesanan salah alamat|%|-|-|monthly|average|true|Target maksimal: 5%")
	wantTexts(t, "kpi people", e.texts(t, `SELECT k.name || ': ' || string_agg(u.display_name, '+' ORDER BY u.display_name)
		FROM kpi_pics a JOIN kpis k ON k.id = a.kpi_id JOIN users u ON u.id = a.user_id GROUP BY k.name ORDER BY k.name`),
		"Dapur lolos pemeriksaan: Sari", "K01: 240 roti tawar terjual: Bima+Sari")
	wantTexts(t, "projects", e.texts(t, `SELECT concat_ws('|', name, start_date, finish_date, status, created_by = $1) FROM projects`, e.supervisor),
		"Membuka cabang baru|"+ys+"-01-01|"+ys+"-12-31|active|t")
	wantTexts(t, "tasks", e.texts(t, `SELECT concat_ws('|', t.title, coalesce(k.name, p.name)) FROM tasks t
		LEFT JOIN kpis k ON k.id = t.kpi_id LEFT JOIN projects p ON p.id = t.project_id ORDER BY t.title`),
		"Membersihkan oven|Dapur lolos pemeriksaan",
		longFirstSentence+"|K01: 240 roti tawar terjual",
		"Mencari lokasi|Membuka cabang baru",
		"Menyewa ruko|Membuka cabang baru")
	wantTexts(t, "long activity", e.texts(t, `SELECT description FROM tasks WHERE description IS NOT NULL`), longActivity())
	wantTexts(t, "project audit", e.texts(t, `SELECT concat_ws('|', action, actor_id = $1, request_id IS NOT NULL, after->>'name', after->>'start_date')
		FROM audit_events WHERE action = 'project.create'`, e.supervisor), "project.create|t|t|Membuka cabang baru|"+ys+"-01-01")
	if n := e.f.countRows(t, e.f.tenant, `SELECT count(*) FROM audit_events WHERE action = 'task.create'`); n != 4 {
		t.Errorf("task.create events = %d", n)
	}

	stored := e.counts(t, e.f.tenant)
	for _, cookie := range []string{e.supervisorC, e.managerC, e.f.cookie} {
		again := e.commit(t, cookie, "orig-again-"+strconv.Itoa(len(cookie))+cookie[len(cookie)-6:], file)
		for _, row := range again.Rows {
			if row.Status != "unchanged" {
				t.Errorf("second import: %s = %s %v", row.Key, row.Status, row.Changed)
			}
		}
	}
	if got := e.counts(t, e.f.tenant); got != stored {
		t.Errorf("second import wrote: %s → %s", stored, got)
	}
}

func TestKpiImportSkipsProjectsWithoutTheRightToCreateThem(t *testing.T) {
	t.Parallel()
	e := newOriginalImportEnv(t)
	file := codedWorkbook(t, e.year)
	project := "project:" + strconv.Itoa(e.year) + ":Membuka cabang baru"

	p := e.preview(t, e.f.cookie, file)
	statuses := rowStatuses(p)
	if !p.Summary.CanCommit || statuses[project] != "skipped" || statuses["task:Membuka cabang baru/Mencari lokasi"] != "skipped" {
		t.Fatalf("admin preview: can commit %v, %v", p.Summary.CanCommit, statuses)
	}
	if _, ok := issueValues(p)[project+" project_not_allowed"]; !ok {
		t.Errorf("no project_not_allowed: %v", issueValues(p))
	}
	for _, c := range p.Summary.Entities {
		want := map[string]int32{"project": 1, "task": 2}[c.Entity]
		if c.Skipped != want {
			t.Errorf("%s skipped = %d, want %d", c.Entity, c.Skipped, want)
		}
	}
	e.commit(t, e.f.cookie, "admin-1", file)
	if got := e.counts(t, e.f.tenant); !strings.Contains(got, "kpis=3 projects=0 tasks=2 ") {
		t.Errorf("after the admin import: %s", got)
	}
	if n := e.f.countRows(t, e.f.tenant, `SELECT count(*) FROM audit_events WHERE action = 'project.create'`); n != 0 {
		t.Errorf("project.create events = %d", n)
	}

	staffC := e.f.login(t, e.sari)
	problemOf(t, do(e.h, idempotent(xlsxReq(http.MethodPost, e.commitURL, staffC, kpiimport.MediaTypeXLSX, file), "staff-1")), http.StatusForbidden, httpx.CodeForbidden)

	m := e.commit(t, e.managerC, "manager-1", file)
	if got := rowStatuses(m); got[project] != "create" || got["task:Membuka cabang baru/Mencari lokasi"] != "create" || got["task:G2. Dapur rapi/Dapur lolos pemeriksaan/Membersihkan oven"] != "unchanged" {
		t.Errorf("manager import: %v", got)
	}
	if got := e.counts(t, e.f.tenant); !strings.Contains(got, "projects=1 tasks=4 ") {
		t.Errorf("after the manager import: %s", got)
	}

	e.f.db.Seed(t, e.f.tenant, func(tx pgx.Tx) error {
		_, err := tx.Exec(context.Background(), `UPDATE tasks SET deleted_at = now() WHERE title = 'Menyewa ruko' AND deleted_at IS NULL`)
		return err
	})
	add := e.commit(t, e.f.cookie, "admin-2", file)
	if got := rowStatuses(add); got[project] != "unchanged" || got["task:Membuka cabang baru/Menyewa ruko"] != "create" {
		t.Errorf("admin import into an existing project: %v", got)
	}
	e.f.db.Seed(t, e.f.tenant, func(tx pgx.Tx) error {
		if _, err := tx.Exec(context.Background(), `UPDATE tasks SET deleted_at = now() WHERE title = 'Menyewa ruko' AND deleted_at IS NULL`); err != nil {
			return err
		}
		_, err := tx.Exec(context.Background(), `UPDATE projects SET status = 'cancelled'`)
		return err
	})
	closed := e.commit(t, e.managerC, "manager-2", file)
	if got := rowStatuses(closed); got[project] != "unchanged" || got["task:Membuka cabang baru/Menyewa ruko"] != "skipped" {
		t.Errorf("import into a closed project: %v", got)
	}
	if _, ok := issueValues(closed)["task:Membuka cabang baru/Menyewa ruko project_closed"]; !ok {
		t.Errorf("no project_closed: %v", issueValues(closed))
	}
}

func TestKpiImportNeverUsesAProjectOfAnotherTenantOrDivision(t *testing.T) {
	t.Parallel()
	e := newOriginalImportEnv(t)
	f := e.f
	file := codedWorkbook(t, e.year)
	other := f.db.SeedTenant(t, "Other")
	otherManager := f.addUser(t, other, "om@example.test", "manager")
	otherDiv := f.seedDivision(t, other, "Bakery")
	siblingDiv := f.seedDivision(t, f.tenant, "Sibling")
	seedProject := func(tenant, division, by uuid.UUID, year int) {
		f.db.Seed(t, tenant, func(tx pgx.Tx) error {
			_, err := tx.Exec(context.Background(), `INSERT INTO projects (id, tenant_id, division_id, name, start_date, finish_date, created_by)
				VALUES ($1, $2, $3, 'Membuka cabang baru', make_date($4, 1, 1), make_date($4, 12, 31), $5)`, uuid.NewV7(), tenant, division, year, by)
			return err
		})
	}
	seedProject(other, otherDiv, otherManager, e.year)
	seedProject(f.tenant, siblingDiv, e.manager, e.year)
	seedProject(f.tenant, e.div, e.manager, e.year-2)

	otherBefore := e.counts(t, other)
	otherC := f.loginIn(t, other, otherManager)
	problemOf(t, do(e.h, xlsxReq(http.MethodPost, e.previewPath, otherC, kpiimport.MediaTypeXLSX, file)), http.StatusNotFound, httpx.CodeNotFound)
	problemOf(t, do(e.h, idempotent(xlsxReq(http.MethodPost, e.commitURL, otherC, kpiimport.MediaTypeXLSX, file), "foreign-1")), http.StatusNotFound, httpx.CodeNotFound)

	r := e.commit(t, e.managerC, "own-1", file)
	if got := rowStatuses(r)["project:"+strconv.Itoa(e.year)+":Membuka cabang baru"]; got != "create" {
		t.Errorf("project = %q, want create", got)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM tasks t JOIN projects p ON p.id = t.project_id
		WHERE p.division_id = $1 AND extract(year FROM p.start_date) = $2`, e.div, e.year); n != 2 {
		t.Errorf("tasks in the own project = %d", n)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM projects`); n != 3 {
		t.Errorf("projects = %d", n)
	}
	if got := e.counts(t, other); got != otherBefore {
		t.Errorf("other tenant changed: %s → %s", otherBefore, got)
	}
}

func TestKpiImportReadsMergedCellsAndOtherColumnNames(t *testing.T) {
	t.Parallel()
	e := newOriginalImportEnv(t)
	file := workbookOf(t,
		fileSheet{name: kpiimport.SheetObjectives, rows: [][]any{
			{"Bagian", "Pernyataan"},
			{"Misi 1: Pembeli", "Pembeli senang."},
			{"Misi 2: Dapur", "Dapur rapi."},
			nil,
			{"Objective", "Pernyataan"},
			{"1. Pembeli kembali", "Pembeli datang lagi."},
			{"2. Dapur aman", "Tanpa kecelakaan."},
			{nil, "Tanpa kebakaran."},
			{"3. Roti baru", "Resep baru."},
		}, merged: [][2]string{{"A7", "A8"}}},
		fileSheet{name: kpiimport.SheetKPIDetail, rows: [][]any{
			{"No", "Objective", "KPI", "Cara ukur dan sumber data", "Key Activities", "PIC aktivitas", "Target", "Target Numerik", "Arah", "Baseline", "PIC KPI", "Frekuensi", "Agregasi"},
			{1, "1. Pembeli kembali", "Pembeli lama yang membeli lagi", "Dihitung dari nota.", "Menelepon pembeli lama", "Sari", "Minimal 40%", percentCell(0.4), "Min", percentCell(0.25), "Bima", "Bulanan", "Terakhir"},
			{nil, nil, nil, nil, "Memberi kartu diskon", "Mbak Sari, Bima"},
			{nil, nil, nil, nil, "Mencatat keluhan", "Orang Luar"},
			{2, "2. Dapur aman", "Hari tanpa kecelakaan", nil, "Memeriksa oven", "Bima", "300 hari", 300, "Min", nil, "Bima", "Bulanan", "Total"},
		}, merged: [][2]string{{"A2", "A4"}, {"B2", "B4"}, {"C2", "C4"}, {"D2", "D4"}, {"G2", "G4"}, {"H2", "H4"}, {"K2", "K4"}}},
	)
	p := e.preview(t, e.supervisorC, file)
	if p.Summary.ErrorCount != 0 {
		t.Fatalf("preview has errors: %v %s", rowStatuses(p), errorsOf(p))
	}
	ys := strconv.Itoa(e.year)
	issues := issueValues(p)
	for key, want := range map[string]string{
		"objective:" + ys + ":Pembeli kembali mission_defaulted":                             "Misi 1: Pembeli",
		"objective:" + ys + ":Dapur aman mission_defaulted":                                  "Misi 2: Dapur",
		"objective:" + ys + ":Roti baru mission_defaulted":                                   "Misi 1: Pembeli",
		"task:Pembeli kembali/Pembeli lama yang membeli lagi/Mencatat keluhan pic_not_found": "Orang Luar",
	} {
		if issues[key] != want {
			t.Errorf("issue %q = %q, want %q (all %q)", key, issues[key], want, issues)
		}
	}
	e.commit(t, e.supervisorC, "merged-1", file)
	wantTexts(t, "kpis", e.texts(t, kpiFacts),
		"Hari tanpa kecelakaan|-|-|300|monthly|sum|false|300 hari",
		"Pembeli lama yang membeli lagi|%|25|40|monthly|latest|false|Minimal 40% / Cara ukur: Dihitung dari nota.")
	wantTexts(t, "tasks", e.texts(t, taskPeople),
		"Memberi kartu diskon: Bima+Sari", "Memeriksa oven: Bima", "Mencatat keluhan: -", "Menelepon pembeli lama: Sari")
	wantTexts(t, "merged statement", e.texts(t, `SELECT replace(description, chr(10), ' / ') FROM objectives WHERE name = 'Dapur aman'`),
		"Tanpa kecelakaan. / Tanpa kebakaran.")
	stored := e.counts(t, e.f.tenant)
	again := e.commit(t, e.supervisorC, "merged-2", file)
	for _, row := range again.Rows {
		if row.Status != "unchanged" {
			t.Errorf("second import: %s = %s %v", row.Key, row.Status, row.Changed)
		}
	}
	if got := e.counts(t, e.f.tenant); got != stored {
		t.Errorf("second import wrote: %s → %s", stored, got)
	}
}

func TestKpiImportReadsSheetsNamedAfterAPerson(t *testing.T) {
	t.Parallel()
	e := newOriginalImportEnv(t)
	head := []any{"No", "Objective", "KPI", "Key Activities", "Target Numerik", "Arah", "PIC"}
	objectives := fileSheet{name: kpiimport.SheetObjectives, rows: [][]any{
		{"Bagian", "Pernyataan"}, {"Misi 1: Pembeli", "Pembeli senang."}, nil, {"Objective", "Pernyataan", "Misi"}, {"1. Toko ramai", nil, "Misi 1"},
	}}
	sari := fileSheet{name: "KPI Detail Sari", rows: [][]any{head, {1, "1. Toko ramai", "Roti terjual", "Membuka toko", 100, "Min", "Sari"}}}
	bima := fileSheet{name: "KPI Detail Bima", rows: [][]any{head, {1, "1. Toko ramai", "Kue terjual", "Membuat kue", 50, "Min", "Bima"}}}
	notes := fileSheet{name: "KPI Catatan", rows: [][]any{head, {1, "1. Toko ramai", "Bukan KPI", nil, 1, "Min"}}}

	p := e.preview(t, e.supervisorC, workbookOf(t, objectives, sari, bima, notes))
	got := rowStatuses(p)
	if p.Summary.ErrorCount != 0 || got["kpi:Toko ramai/Roti terjual"] != "create" || got["kpi:Toko ramai/Kue terjual"] != "create" || got["kpi:Toko ramai/Bukan KPI"] != "" {
		t.Errorf("named sheets: %+v", p)
	}

	main := fileSheet{name: kpiimport.SheetKPIDetail, rows: [][]any{head, {1, "1. Toko ramai", "Donat terjual", nil, 20, "Min"}}}
	p = e.preview(t, e.supervisorC, workbookOf(t, objectives, main, sari))
	if got := rowStatuses(p); p.Summary.ErrorCount != 0 || got["kpi:Toko ramai/Donat terjual"] != "create" || got["kpi:Toko ramai/Roti terjual"] != "" {
		t.Errorf("a sheet \"KPI Detail\" goes first: %+v", p)
	}
}
