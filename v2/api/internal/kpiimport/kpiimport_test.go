package kpiimport

import (
	"archive/zip"
	"bytes"
	"context"
	"errors"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/xuri/excelize/v2"

	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
)

func TestSplitActivities(t *testing.T) {
	for in, want := range map[string][]string{
		"Melakukan evaluasi setiap divisi": {"Melakukan evaluasi setiap divisi"},
		"2. Fase dua":                      {"2. Fase dua"},
		"- Satu\n- Dua\r\n\n- Satu":        {"Satu", "Dua"},
		"1. Satu\n2) Dua":                  {"Satu", "Dua"},
		"Satu\n- Dua":                      {"Satu", "- Dua"},
		"  \n ":                            {},
		"• Bullet a\n• Bullet b\n• bullet A   ": {"Bullet a", "Bullet b"},
	} {
		got := []string{}
		for _, a := range splitActivities([]fileActivity{{row: 1, text: in}}) {
			got = append(got, a.text)
		}
		if !slices.Equal(got, want) {
			t.Errorf("splitActivities(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestParseNumberAndUnit(t *testing.T) {
	for _, c := range []struct {
		raw, fmt string
		pctUnit  bool
		want     float64
		scaled   bool
		ok       bool
	}{
		{"0.8", "80.0%", false, 80, false, true},
		{"1.2", "120%", true, 120, false, true},
		{"0.8", "0.8", true, 80, true, true},
		{"80", "80", true, 80, false, true},
		{"0,8", "0,8", true, 80, true, true},
		{"80%", "80%", true, 80, false, true},
		{"12.0", "12", false, 12, false, true},
		{"0.333333", "33.33%", true, 33.3333, false, true},
		{"abc", "abc", false, 0, false, false},
		{"1e13", "1e13", false, 0, false, false},
		{"NaN", "NaN", false, 0, false, false},
	} {
		v, kind, ok := parseNumber(cell{raw: c.raw, pct: strings.HasSuffix(c.fmt, "%")})
		if ok != c.ok {
			t.Errorf("%q ok = %v", c.raw, ok)
			continue
		}
		if !ok {
			continue
		}
		got, scaled := inUnit(v, kind, c.pctUnit)
		if got != c.want || scaled != c.scaled {
			t.Errorf("%q/%q pct=%v = %v scaled=%v, want %v %v", c.raw, c.fmt, c.pctUnit, got, scaled, c.want, c.scaled)
		}
	}
}

func TestLabels(t *testing.T) {
	if stripNumber("1. Setiap divisi") != "Setiap divisi" || stripNumber("12) X") != "X" || stripNumber("2027 target") != "2027 target" {
		t.Error("stripNumber")
	}
	if f, ok := parseFrequency(" kuartal "); !ok || f != "quarterly" {
		t.Error("frequency")
	}
	if a, ok := parseAggregation("Rata-rata"); !ok || a != "average" || aggregationLabel(a) != labelAverage {
		t.Error("aggregation")
	}
	if d, ok := parseDirection("Maks"); !ok || d != directionLower || directionLabel(d) != labelMax {
		t.Error("direction")
	}
	if sourceLabel(sourceCheckins) != "Realisasi" {
		t.Error("source label")
	}
	for _, in := range []string{"Realisasi", " realisasi ", "REALISASI PER PERIODE", "Check-in", "checkin", "Check  In", "checkins"} {
		if s, ok := parseSource(in); !ok || s != sourceCheckins {
			t.Errorf("source %q", in)
		}
	}
	for _, in := range []string{"Realisasi bulanan", "Manual"} {
		if _, ok := parseSource(in); ok {
			t.Errorf("source %q accepted", in)
		}
	}
	for i, m := range monthLabels {
		if monthIndex(m) != i+1 {
			t.Errorf("month %s", m)
		}
	}
	if monthIndex("Agustus") != 8 || monthIndex("Hasil") != 0 {
		t.Error("month names")
	}
	if !subset(tokens("Sesi training tim"), tokens("Jumlah sesi training tim")) ||
		subset(tokens("Follow-up evaluasi"), tokens("Persentase evaluasi")) {
		t.Error("tokens")
	}
}

func isFileInvalid(err error) bool {
	var e *apperr.Error
	return errors.As(err, &e) && (e.Code == CodeImportFileInvalid || e.Code == CodeImportFileEncrypted || e.Code == CodeImportFileTooBig)
}

func TestReadWorkbookRejects(t *testing.T) {
	var docx bytes.Buffer
	zw := zip.NewWriter(&docx)
	w, _ := zw.Create("word/document.xml")
	_, _ = w.Write([]byte("<x/>"))
	_ = zw.Close()
	var many bytes.Buffer
	zw = zip.NewWriter(&many)
	for i := 0; i <= maxZipEntries; i++ {
		_, _ = zw.Create("f" + strconv.Itoa(i))
	}
	_ = zw.Close()
	for name, b := range map[string][]byte{
		"text": []byte("hello"), "ole": {0xD0, 0xCF, 0x11, 0xE0, 0, 0}, "docx": docx.Bytes(), "entries": many.Bytes(), "empty": {},
	} {
		if _, err := readWorkbook(context.Background(), b, SheetKPIDetail); !isFileInvalid(err) {
			t.Errorf("%s: err = %v", name, err)
		}
	}
}

func TestReadWorkbookRowLimit(t *testing.T) {
	f := excelize.NewFile()
	_ = f.SetSheetName("Sheet1", SheetKPIDetail)
	sw, err := f.NewStreamWriter(SheetKPIDetail)
	if err != nil {
		t.Fatal(err)
	}
	_ = sw.SetRow("A1", []any{"No", "Objective", "KPI"})
	for i := 2; i <= MaxRowsPerSheet+30; i++ {
		ax, _ := excelize.CoordinatesToCellName(1, i)
		_ = sw.SetRow(ax, []any{i, "O", "K" + strconv.Itoa(i)})
	}
	_ = sw.Flush()
	buf, _ := f.WriteToBuffer()
	wb, err := readWorkbook(context.Background(), buf.Bytes(), SheetKPIDetail)
	if err != nil {
		t.Fatal(err)
	}
	m := parseFile(wb)
	if !wb.sheets[SheetKPIDetail].overflow || !slices.ContainsFunc(m.issues, func(i Issue) bool { return i.Code == codeSheetTooManyRows }) {
		t.Fatalf("overflow not reported: %+v", m.issues)
	}
	if len(m.kpis) > MaxRowsPerSheet+20 {
		t.Fatalf("read %d rows", len(m.kpis))
	}
}

func TestTemplateParses(t *testing.T) {
	b, err := writeWorkbook(&state{divName: "BD"}, 0, false)
	if err != nil {
		t.Fatal(err)
	}
	wb, err := readWorkbook(context.Background(), b, SheetObjectives, SheetKPIDetail, SheetKPIMain)
	if err != nil {
		t.Fatal(err)
	}
	m := parseFile(wb)
	if len(m.issues) != 0 || len(m.kpis) != 0 || len(m.mains) != 0 || len(m.objectives) != 0 || !m.hasVM || !m.hasDetail || !m.hasMain {
		t.Fatalf("template: %+v", m)
	}
	x, err := excelize.OpenReader(bytes.NewReader(b))
	if err != nil {
		t.Fatal(err)
	}
	defer x.Close()
	rows, err := x.GetRows(SheetGuide)
	if err != nil {
		t.Fatal(err)
	}
	var guideText strings.Builder
	for _, r := range rows {
		guideText.WriteString(strings.Join(r, " ") + "\n")
	}
	if g := guideText.String(); strings.Contains(strings.ToLower(g), "check-in") ||
		!strings.Contains(g, "KPI Utama: nilai realisasi per bulan") || !strings.Contains(g, "Realisasi: KPI + periode") ||
		!strings.Contains(g, "Sumber aktual Realisasi (bawaan) = realisasi per periode: isi nilai per bulan di KPI Utama.") {
		t.Errorf("guide: %s", g)
	}
	dvs, err := x.GetDataValidations(SheetKPIDetail)
	if err != nil {
		t.Fatal(err)
	}
	found := false
	for _, dv := range dvs {
		if strings.Contains(dv.Formula1, "Realisasi") {
			found = true
		}
		if strings.Contains(dv.Formula1, "Check-in") {
			t.Errorf("dropdown still lists Check-in: %s", dv.Formula1)
		}
	}
	if !found {
		t.Error("no Realisasi dropdown")
	}
}

func TestReadWorkbookKeptBytesBudget(t *testing.T) {
	f := excelize.NewFile()
	_ = f.SetSheetName("Sheet1", SheetKPIDetail)
	long := strings.Repeat("x", 30000)
	for r := 1; r <= 600; r++ {
		for c := 1; c <= 3; c++ {
			ax, _ := excelize.CoordinatesToCellName(c, r)
			_ = f.SetCellStr(SheetKPIDetail, ax, long)
		}
	}
	buf, _ := f.WriteToBuffer()
	if _, err := readWorkbook(context.Background(), buf.Bytes(), SheetKPIDetail); !isFileInvalid(err) {
		t.Fatalf("err = %v", err)
	}
}

func TestReadWorkbookFarColumns(t *testing.T) {
	f := excelize.NewFile()
	_ = f.SetSheetName("Sheet1", SheetKPIDetail)
	sw, err := f.NewStreamWriter(SheetKPIDetail)
	if err != nil {
		t.Fatal(err)
	}
	for i := 1; i <= 20000; i++ {
		_ = sw.SetRow("XFD"+strconv.Itoa(i), []any{1})
	}
	_ = sw.Flush()
	buf, _ := f.WriteToBuffer()
	start := time.Now()
	wb, err := readWorkbook(context.Background(), buf.Bytes(), SheetKPIDetail)
	if err != nil {
		t.Fatal(err)
	}
	s := wb.sheets[SheetKPIDetail]
	if !s.overflow || len(s.rows) != 0 {
		t.Fatalf("overflow=%v rows=%d", s.overflow, len(s.rows))
	}
	if d := time.Since(start); d > 5*time.Second {
		t.Fatalf("took %v", d)
	}
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if _, err := readWorkbook(ctx, buf.Bytes(), SheetKPIDetail); !errors.Is(err, context.Canceled) {
		t.Fatalf("cancelled: %v", err)
	}
}
