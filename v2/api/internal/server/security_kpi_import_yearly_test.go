package server_test

import (
	"net/http"
	"strconv"
	"testing"
	"time"

	"github.com/xuri/excelize/v2"

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/kpiimport"
	"github.com/palemo/palemo/v2/api/internal/server"
)

type yearlyImportRow struct {
	name, frequency, unit, source string
	aktual, jan                   any
}

func yearlyWorkbook(t *testing.T, year int, rows []yearlyImportRow) []byte {
	t.Helper()
	x := excelize.NewFile()
	must := func(err error) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
	}
	line := func(sheet string, row int, values ...any) {
		t.Helper()
		for i, v := range values {
			if v == nil || v == "" {
				continue
			}
			ax, _ := excelize.CoordinatesToCellName(i+1, row)
			must(x.SetCellValue(sheet, ax, v))
		}
	}
	must(x.SetSheetName("Sheet1", kpiimport.SheetObjectives))
	for _, sheet := range []string{kpiimport.SheetKPIDetail, kpiimport.SheetKPIMain} {
		_, err := x.NewSheet(sheet)
		must(err)
	}
	line(kpiimport.SheetObjectives, 4, "Bagian", "Pernyataan")
	line(kpiimport.SheetObjectives, 5, "Misi 1: Pelanggan", "Fokus.")
	line(kpiimport.SheetObjectives, 7, "Objective", "Pernyataan", "Misi")
	line(kpiimport.SheetObjectives, 8, "1. Grow", "", "Misi 1")
	line(kpiimport.SheetKPIDetail, 3, "No", "Objective", "KPI", "Target Numerik", "Arah", "Aktual", "Frekuensi", "Satuan", "Sumber aktual")
	line(kpiimport.SheetKPIMain, 2, "Tahun:", year)
	line(kpiimport.SheetKPIMain, 4, "KPI Utama", "Satuan", "Jan", "Feb", "Mar", "Objective", "No KPI Detail")
	main := 5
	for i, r := range rows {
		line(kpiimport.SheetKPIDetail, 4+i, i+1, "1. Grow", r.name, 90, "Min", r.aktual, r.frequency, r.unit, r.source)
		if r.jan != nil {
			line(kpiimport.SheetKPIMain, main, r.name, r.unit, r.jan, nil, nil, "1. Grow", i+1)
			main++
		}
	}
	buf, err := x.WriteToBuffer()
	must(err)
	return buf.Bytes()
}

func TestKpiImportTakesAktualAsTheActualOfAYearlyKpi(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	year := time.Now().UTC().Year()
	ys := strconv.Itoa(year)
	div := f.seedDivision(t, f.tenant, "BD")
	sup := f.addUser(t, f.tenant, "sup@example.test", "supervisor")
	f.seedSupervisor(t, f.tenant, div, sup, f.admin)
	supC := f.login(t, sup)
	base := "/api/v1/divisions/" + div.String()
	preview := func(file []byte) importResult {
		t.Helper()
		return decodeImport(t, do(h, xlsxReq(http.MethodPost, base+"/imports/objectives/preview?year="+ys, supC, kpiimport.MediaTypeXLSX, file)))
	}
	commit := func(file []byte, key string) importResult {
		t.Helper()
		return decodeImport(t, do(h, idempotent(xlsxReq(http.MethodPost, base+"/imports/objectives?year="+ys, supC, kpiimport.MediaTypeXLSX, file), key)))
	}
	checkins := func(r importResult) map[string]string {
		out := map[string]string{}
		for _, row := range r.Rows {
			if row.Entity == "checkin" {
				out[row.Key] = row.Status
			}
		}
		return out
	}
	warnings := func(r importResult) map[string]string {
		out := map[string]string{}
		for _, row := range r.Rows {
			for _, i := range row.Issues {
				if i.Value != nil {
					out[row.Key+" "+i.Code] = *i.Value
				}
			}
		}
		return out
	}
	rows := func(aktual float64) []yearlyImportRow {
		return []yearlyImportRow{
			{name: "Yearly", frequency: "Tahunan", unit: "klien", aktual: aktual},
			{name: "Percent", frequency: "Tahunan", unit: "%", aktual: 0.45},
			{name: "Zero", frequency: "Tahunan", unit: "klien", aktual: 0},
			{name: "Differs", frequency: "Tahunan", unit: "klien", aktual: 10, jan: 20},
			{name: "Agrees", frequency: "Tahunan", unit: "klien", aktual: 20, jan: 20},
			{name: "Monthly", frequency: "Bulanan", unit: "klien", aktual: 7},
			{name: "Quarterly", frequency: "Kuartal", unit: "klien", aktual: 8},
			{name: "Empty", frequency: "Tahunan", unit: "klien"},
			{name: "From tasks", frequency: "Tahunan", unit: "klien", source: "Task selesai", aktual: 9},
		}
	}
	key := func(name string) string { return "checkin:Grow/" + name + "/" + ys }
	stored := func(name string, value float64) {
		t.Helper()
		if n := f.countRows(t, f.tenant, `SELECT count(*) FROM kpi_checkins c JOIN kpis k ON k.id = c.kpi_id
			WHERE k.name = $1 AND c.value = $2 AND c.period_start = make_date($3, 1, 1)`, name, value, year); n != 1 {
			t.Errorf("%s: %d actuals of %v", name, n, value)
		}
	}

	file := yearlyWorkbook(t, year, rows(40))
	p := preview(file)
	got := checkins(p)
	if !p.Summary.CanCommit || len(got) != 5 {
		t.Fatalf("preview: %+v actuals %v", p.Summary, got)
	}
	for _, name := range []string{"Yearly", "Percent", "Zero", "Differs", "Agrees"} {
		if got[key(name)] != "create" {
			t.Errorf("preview of %s = %q", name, got[key(name)])
		}
	}
	warned := warnings(p)
	for k, want := range map[string]string{
		"kpi:Grow/Differs actual_differs_from_months": "10",
		"kpi:Grow/Monthly actual_not_imported":        "7",
		"kpi:Grow/Quarterly actual_not_imported":      "8",
		"kpi:Grow/Percent percent_scaled":             "45",
	} {
		if warned[k] != want {
			t.Errorf("warning %s = %q, want %q", k, warned[k], want)
		}
		delete(warned, k)
	}
	if len(warned) != 0 {
		t.Errorf("unexpected warnings %v", warned)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM kpi_checkins`); n != 0 {
		t.Fatalf("preview stored %d actuals", n)
	}

	if c := commit(file, "yearly-1"); !c.Committed {
		t.Fatalf("commit: %+v", c.Summary)
	}
	for name, v := range map[string]float64{"Yearly": 40, "Percent": 45, "Zero": 0, "Differs": 20, "Agrees": 20} {
		stored(name, v)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM kpi_checkins`); n != 5 {
		t.Errorf("actuals = %d, want 5", n)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE action = 'kpi.checkin_upsert' AND actor_id = $1
		AND request_id IS NOT NULL AND before IS NULL`, sup); n != 5 {
		t.Errorf("audit events = %d, want 5", n)
	}

	for k, st := range checkins(preview(file)) {
		if st != "unchanged" {
			t.Errorf("same file again: %s = %s", k, st)
		}
	}
	f.exec(t, f.tenant, `UPDATE kpis SET evidence_required = true WHERE tenant_id = $1 AND name = 'Yearly'`, f.tenant)
	f.exec(t, f.tenant, `UPDATE kpi_checkins SET note = 'kept' WHERE tenant_id = $1 AND value = 40`, f.tenant)
	changed := yearlyWorkbook(t, year, rows(55))
	if st := checkins(preview(changed)); st[key("Yearly")] != "update" || st[key("Zero")] != "unchanged" {
		t.Errorf("preview of a new number: %v", st)
	}
	commit(changed, "yearly-2")
	stored("Yearly", 55)
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM kpi_checkins WHERE value = 55 AND note = 'kept' AND version = 2`); n != 1 {
		t.Errorf("updated actual rows = %d", n)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM kpi_checkins`); n != 5 {
		t.Errorf("actuals after re-import = %d, want 5", n)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE action = 'kpi.checkin_upsert'
		AND before->'checkin'->>'value' = '40' AND after->'checkin'->>'value' = '55'`); n != 1 {
		t.Errorf("update audit events = %d", n)
	}

	w := do(h, req(http.MethodGet, base+"/exports/objectives?year="+ys, supC, ""))
	if w.Code != http.StatusOK {
		t.Fatalf("export: %d %s", w.Code, w.Body)
	}
	again := preview(w.Body.Bytes())
	if st := checkins(again); len(st) != 5 || !again.Summary.CanCommit {
		t.Fatalf("export round trip: %v %+v", st, again.Summary)
	}
	for _, row := range again.Rows {
		if row.Status != "unchanged" || len(row.Issues) != 0 {
			t.Errorf("export round trip: %s = %s %v", row.Key, row.Status, row.Issues)
		}
	}

	past := "?year=" + strconv.Itoa(year-1)
	pastFile := yearlyWorkbook(t, year-1, rows(40))
	problemOf(t, do(h, idempotent(xlsxReq(http.MethodPost, base+"/imports/objectives"+past, supC, kpiimport.MediaTypeXLSX, pastFile), "yearly-3")),
		http.StatusForbidden, authz.CodeObjectiveYearClosed)
	next := decodeImport(t, do(h, xlsxReq(http.MethodPost, base+"/imports/objectives/preview?year="+strconv.Itoa(year+1), supC,
		kpiimport.MediaTypeXLSX, yearlyWorkbook(t, year+1, rows(40)))))
	if next.Summary.CanCommit || checkins(next)["checkin:Grow/Yearly/"+strconv.Itoa(year+1)] != "error" {
		t.Errorf("a year that has not started: %+v", next.Summary)
	}
}
