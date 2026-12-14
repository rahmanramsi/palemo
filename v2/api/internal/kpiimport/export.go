package kpiimport

import (
	"strconv"
	"strings"

	"github.com/xuri/excelize/v2"

	"github.com/palemo/palemo/v2/api/internal/kpiperiod"
)

// Layout written by the template and the export (the owner's file layout:
// "KPI Detail" header in row 3, "KPI Utama" "Tahun:" in row 2 and the
// header in row 4). The importer finds headers by name, so the extra
// columns (Satuan … Bobot, Objective, No KPI Detail) are optional there.
const (
	detailHeaderRow = 3
	mainHeaderRow   = 4
	maxExportTasks  = 100
	validationRows  = MaxRowsPerSheet + 4
)

var detailColumns = []string{"No", "Objective", "KPI", "Key Activities", "Target (teks)", "Target Numerik", "Arah",
	"Baseline", "Aktual", "PIC", "Frekuensi", "Satuan", "Agregasi", "Hanya dipantau", "Sumber aktual", "Bobot"}

func mainColumns() []string {
	out := []string{"KPI Utama", "Satuan", "Agregasi", "Target Numerik", "Arah"}
	out = append(out, monthLabels[:]...)
	return append(out, "Objective", "No KPI Detail")
}

var guide = [][2]string{
	{"Sheet", "Visi Misi Objective: visi, misi (\"Misi 1: Judul\" dan pernyataannya) dan tabel objective (Objective, Pernyataan, Misi). KPI Detail: satu baris per KPI. KPI Utama: nilai per bulan (check-in)."},
	{"Pencocokan", "Misi: nomor, lalu teks. Objective: divisi + tahun + nama (nomor \"1. \" di depan nama diabaikan). KPI: objective + nama. Key activity: KPI + judul. Check-in: KPI + periode. Yang cocok diperbarui; data yang tidak ada di file tidak dihapus."},
	{"Sel kosong", "Sel kosong tidak mengubah nilai yang ada. Kecuali Target Numerik: kosong = KPI hanya dipantau (tanpa capaian)."},
	{"Arah", "Min = hasil harus sama dengan atau di atas target. Maks = hasil harus sama dengan atau di bawah target."},
	{"Persen", "Untuk satuan %, tulis 0,8 atau 80% untuk 80%."},
	{"Frekuensi", "Bulanan, Kuartal atau Tahunan. Kuartal: isi nilai di bulan pertama kuartal (Jan, Apr, Jul, Okt). Tahunan: isi di Jan."},
	{"Agregasi", "Total, Rata-rata atau Terakhir. Kosong: satuan % = Rata-rata, lainnya = Total."},
	{"PIC", "Email atau nama anggota divisi. Tidak cocok: PIC tidak diubah."},
	{"Key Activities", "Satu task per baris di dalam sel."},
	{"Bobot", "Opsional. Isi untuk semua KPI yang dinilai dalam satu objective (total 100). Tanpa bobot lengkap, bobot dibagi rata saat ada KPI baru."},
	{"Hanya dipantau", "Ya = KPI tidak ikut bobot dan capaian."},
	{"KPI Utama", "Baris dicocokkan ke KPI Detail lewat No KPI Detail, lalu Objective + nama, lalu nama. Baris tanpa pasangan menjadi KPI baru yang hanya dipantau di objective yang dipilih saat impor."},
	{"Tahun", "Tahun objective dipilih saat impor."},
}

type xlsxWriter struct {
	f                        *excelize.File
	header, title, pct, wrap int
}

func newWriter() (*xlsxWriter, error) {
	f := excelize.NewFile()
	w := &xlsxWriter{f: f}
	var err error
	if w.header, err = f.NewStyle(&excelize.Style{Font: &excelize.Font{Bold: true},
		Fill:      excelize.Fill{Type: "pattern", Pattern: 1, Color: []string{"DDEBF7"}},
		Alignment: &excelize.Alignment{WrapText: true, Vertical: "top"}}); err != nil {
		return nil, err
	}
	if w.title, err = f.NewStyle(&excelize.Style{Font: &excelize.Font{Bold: true, Size: 14}}); err != nil {
		return nil, err
	}
	if w.pct, err = f.NewStyle(&excelize.Style{NumFmt: 10}); err != nil { // 0.00%
		return nil, err
	}
	if w.wrap, err = f.NewStyle(&excelize.Style{Alignment: &excelize.Alignment{WrapText: true, Vertical: "top"}}); err != nil {
		return nil, err
	}
	return w, nil
}

func axis(col, row int) string { // 0-based col, 1-based row
	a, _ := excelize.CoordinatesToCellName(col+1, row)
	return a
}

func (w *xlsxWriter) set(sh string, col, row int, v any) error {
	return w.f.SetCellValue(sh, axis(col, row), v)
}

func (w *xlsxWriter) headerRow(sh string, row int, cols []string) error {
	for i, c := range cols {
		if err := w.set(sh, i, row, c); err != nil {
			return err
		}
	}
	return w.f.SetCellStyle(sh, axis(0, row), axis(len(cols)-1, row), w.header)
}

// number writes a value in the KPI unit; "%" values are written as
// percent-formatted fractions (80 → 0.8 shown as 80.00%), which the
// importer reads back exactly.
func (w *xlsxWriter) number(sh string, col, row int, v *float64, pct bool) error {
	if v == nil {
		return nil
	}
	a := axis(col, row)
	if pct {
		if err := w.f.SetCellFloat(sh, a, *v/100, -1, 64); err != nil {
			return err
		}
		return w.f.SetCellStyle(sh, a, a, w.pct)
	}
	return w.f.SetCellFloat(sh, a, *v, -1, 64)
}

func (w *xlsxWriter) dropList(sh, sqref string, values []string) error {
	dv := excelize.NewDataValidation(true)
	dv.Sqref = sqref
	if err := dv.SetDropList(values); err != nil {
		return err
	}
	return w.f.AddDataValidation(sh, dv)
}

func colRange(col, from, to int) string { return axis(col, from) + ":" + axis(col, to) }

// writeWorkbook builds the template (st has no objectives and year 0) or
// the export of st for year.
func writeWorkbook(st *state, year int, data bool) ([]byte, error) {
	w, err := newWriter()
	if err != nil {
		return nil, err
	}
	f := w.f
	if err := f.SetSheetName("Sheet1", SheetObjectives); err != nil {
		return nil, err
	}
	for _, n := range []string{SheetKPIDetail, SheetKPIMain, SheetGuide} {
		if _, err := f.NewSheet(n); err != nil {
			return nil, err
		}
	}
	yearText := ""
	if data {
		yearText = " " + strconv.Itoa(year)
	}
	// ---- Visi Misi Objective
	sh := SheetObjectives
	if err := w.set(sh, 0, 1, st.divName+": Visi, Misi, dan Objective"+yearText); err != nil {
		return nil, err
	}
	_ = f.SetCellStyle(sh, "A1", "A1", w.title)
	if err := w.headerRow(sh, 4, []string{"Bagian", "Pernyataan"}); err != nil {
		return nil, err
	}
	row := 5
	if err := w.set(sh, 0, row, "Visi"); err != nil {
		return nil, err
	}
	if data && st.vision != nil {
		if err := w.set(sh, 1, row, *st.vision); err != nil {
			return nil, err
		}
	}
	row++
	missionNo := map[int32]int{} // position → number in the file
	if data {
		for i, m := range st.missions {
			title, statement := m.text, ""
			if t, s, ok := strings.Cut(m.text, ": "); ok && t != "" {
				title, statement = t, s
			}
			missionNo[m.position] = i + 1
			if err := w.set(sh, 0, row, "Misi "+strconv.Itoa(i+1)+": "+title); err != nil {
				return nil, err
			}
			if statement != "" {
				if err := w.set(sh, 1, row, statement); err != nil {
					return nil, err
				}
			}
			row++
		}
	}
	row++ // blank row ends the table
	if err := w.headerRow(sh, row, []string{"Objective", "Pernyataan", "Misi"}); err != nil {
		return nil, err
	}
	row++
	objNames := map[*objState]string{}
	if data {
		for i, o := range st.objectives {
			name := strconv.Itoa(i+1) + ". " + o.name
			objNames[o] = name
			if err := w.set(sh, 0, row, name); err != nil {
				return nil, err
			}
			if o.desc != nil {
				if err := w.set(sh, 1, row, *o.desc); err != nil {
					return nil, err
				}
			}
			if n, ok := missionNo[o.missionPos]; ok && !o.missionArchived {
				if err := w.set(sh, 2, row, "Misi "+strconv.Itoa(n)); err != nil {
					return nil, err
				}
			}
			row++
		}
	}
	_ = f.SetColWidth(sh, "A", "A", 60)
	_ = f.SetColWidth(sh, "B", "B", 80)
	_ = f.SetColWidth(sh, "C", "C", 12)

	// ---- KPI Detail
	sh = SheetKPIDetail
	_ = w.set(sh, 0, 1, "KPI Detail per Objective")
	_ = f.SetCellStyle(sh, "A1", "A1", w.title)
	if err := w.headerRow(sh, detailHeaderRow, detailColumns); err != nil {
		return nil, err
	}
	type mainRef struct {
		k   *kpiState
		no  int
		obj string
	}
	var mains []mainRef
	row = detailHeaderRow + 1
	no := 0
	if data {
		for _, o := range st.objectives {
			for _, k := range o.kpis {
				no++
				if err := w.detailRow(sh, row, no, objNames[o], k); err != nil {
					return nil, err
				}
				if k.vals.Source == sourceCheckins {
					mains = append(mains, mainRef{k: k, no: no, obj: objNames[o]})
				}
				row++
			}
		}
	}
	last := detailHeaderRow + validationRows
	for _, v := range []struct {
		col  int
		list []string
	}{
		{6, []string{labelMin, labelMax}},
		{10, []string{labelMonthly, labelQuarterly, labelYearly}},
		{12, []string{labelSum, labelAverage, labelLatest}},
		{13, []string{labelYes, labelNo}},
		{14, []string{labelManual, labelCheckins, labelTasks, labelTasksPct}},
	} {
		if err := w.dropList(sh, colRange(v.col, detailHeaderRow+1, last), v.list); err != nil {
			return nil, err
		}
	}
	for i, wd := range []float64{6, 40, 45, 50, 40, 14, 8, 12, 12, 24, 12, 10, 12, 14, 16, 8} {
		_ = f.SetColWidth(sh, colName(i), colName(i), wd)
	}

	// ---- KPI Utama
	sh = SheetKPIMain
	_ = w.set(sh, 0, 1, "KPI Utama dan Tracking Bulanan")
	_ = f.SetCellStyle(sh, "A1", "A1", w.title)
	_ = w.set(sh, 0, 2, "Tahun:")
	if data {
		_ = w.set(sh, 1, 2, year)
	}
	if err := w.headerRow(sh, mainHeaderRow, mainColumns()); err != nil {
		return nil, err
	}
	row = mainHeaderRow + 1
	for _, m := range mains {
		k := m.k
		pct := k.vals.Unit != nil && kpiperiod.IsPercentUnit(*k.vals.Unit)
		cells := []any{k.vals.Name, strAny(k.vals.Unit), aggregationLabel(k.vals.Aggregation), nil, directionLabel(k.vals.Direction)}
		for i, v := range cells {
			if v != nil {
				if err := w.set(sh, i, row, v); err != nil {
					return nil, err
				}
			}
		}
		if err := w.number(sh, 3, row, k.vals.Target, pct); err != nil {
			return nil, err
		}
		for start, c := range k.checkins {
			if start.Year() != year {
				continue
			}
			if err := w.number(sh, 5+int(start.Month())-1, row, &c.value, pct); err != nil {
				return nil, err
			}
		}
		_ = w.set(sh, 17, row, m.obj)
		_ = w.set(sh, 18, row, m.no)
		row++
	}
	last = mainHeaderRow + validationRows
	if err := w.dropList(sh, colRange(2, mainHeaderRow+1, last), []string{labelSum, labelAverage, labelLatest}); err != nil {
		return nil, err
	}
	if err := w.dropList(sh, colRange(4, mainHeaderRow+1, last), []string{labelMin, labelMax}); err != nil {
		return nil, err
	}
	_ = f.SetColWidth(sh, "A", "A", 45)
	_ = f.SetColWidth(sh, "R", "R", 40)
	_ = f.SetColWidth(sh, "S", "S", 14)

	// ---- Petunjuk
	sh = SheetGuide
	_ = w.set(sh, 0, 1, "Petunjuk impor objective dan KPI")
	_ = f.SetCellStyle(sh, "A1", "A1", w.title)
	for i, g := range guide {
		_ = w.set(sh, 0, i+3, g[0])
		_ = w.set(sh, 1, i+3, g[1])
		_ = f.SetCellStyle(sh, axis(0, i+3), axis(0, i+3), w.header)
		_ = f.SetCellStyle(sh, axis(1, i+3), axis(1, i+3), w.wrap)
	}
	_ = f.SetColWidth(sh, "A", "A", 18)
	_ = f.SetColWidth(sh, "B", "B", 110)
	f.SetActiveSheet(0)
	buf, err := f.WriteToBuffer()
	if err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}

func (w *xlsxWriter) detailRow(sh string, row, no int, objName string, k *kpiState) error {
	v := k.vals
	pct := v.Unit != nil && kpiperiod.IsPercentUnit(*v.Unit)
	titles := make([]string, 0, min(len(k.tasks), maxExportTasks))
	for i, t := range k.tasks {
		if i >= maxExportTasks {
			break
		}
		titles = append(titles, t.title)
	}
	cells := map[int]any{
		0: no, 1: objName, 2: v.Name, 6: directionLabel(v.Direction), 10: frequencyLabel(v.Frequency),
		12: aggregationLabel(v.Aggregation), 13: yesNoLabel(v.TrackingOnly), 14: sourceLabel(v.Source),
	}
	if len(titles) > 0 {
		cells[3] = strings.Join(titles, "\n")
	}
	if v.Definition != nil {
		cells[4] = *v.Definition
	}
	if k.picName != "" {
		cells[9] = k.picName
	}
	if v.Unit != nil {
		cells[11] = *v.Unit
	}
	if !v.monitoring() {
		cells[15] = v.Weight
	}
	for c, val := range cells {
		if err := w.set(sh, c, row, val); err != nil {
			return err
		}
	}
	if len(titles) > 0 {
		_ = w.f.SetCellStyle(sh, axis(3, row), axis(3, row), w.wrap)
	}
	if err := w.number(sh, 5, row, v.Target, pct); err != nil {
		return err
	}
	if err := w.number(sh, 7, row, v.Baseline, pct); err != nil {
		return err
	}
	if v.Source == sourceManual {
		return w.number(sh, 8, row, v.Actual, pct)
	}
	return nil
}
