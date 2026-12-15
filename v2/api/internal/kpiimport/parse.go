package kpiimport

import (
	"math"
	"strconv"
	"strings"

	"github.com/palemo/palemo/v2/api/internal/platform/intconv"
)

type fileVision struct {
	row  int
	text string
}

type fileMission struct {
	row   int
	no    int
	title string
	text  string
}

type fileObjective struct {
	row        int
	pos        int
	name       string
	rawName    string
	desc       string
	missionRef string
	cols       map[string]int
}

type fileKPI struct {
	row  int
	no   *int
	obj  string
	name string
	c    map[string]cell
	cols map[string]int
}

type fileMain struct {
	row      int
	name     string
	c        map[string]cell
	cols     map[string]int
	months   [13]cell
	monthCol [13]int
}

type fileModel struct {
	vision     *fileVision
	missions   []fileMission
	objectives []fileObjective
	kpis       []fileKPI
	mains      []fileMain
	fileYear   *int32
	division   string
	issues     []Issue
	hasVM      bool
	hasDetail  bool
	hasMain    bool
}

func (m *fileModel) fileIssue(sev Severity, code, sheetName string, row int, col, field, msg string) {
	is := Issue{Severity: sev, Code: code, Message: msg}
	if sheetName != "" {
		s := sheetName
		is.Sheet = &s
	}
	if row > 0 {
		r := intconv.SaturateInt32(row)
		is.Row = &r
	}
	if col != "" {
		is.Column = &col
	}
	if field != "" {
		is.Field = &field
	}
	m.issues = append(m.issues, is)
}

const (
	colNo         = "no"
	colObjective  = "objective"
	colKPI        = "kpi"
	colActivities = "activities"
	colDefinition = "definition"
	colTarget     = "target"
	colDirection  = "direction"
	colBaseline   = "baseline"
	colActual     = "actual"
	colPIC        = "pic"
	colFrequency  = "frequency"
	colUnit       = "unit"
	colAggregate  = "aggregation"
	colTracking   = "tracking_only"
	colSource     = "actual_source"
	colWeight     = "weight"
	colDetailNo   = "detail_no"
)

var detailHeaders = map[string]string{
	"no": colNo, "no.": colNo, "nomor": colNo,
	"objective": colObjective, "objektif": colObjective,
	"kpi": colKPI, "nama kpi": colKPI,
	"key activities": colActivities, "key activity": colActivities, "aktivitas kunci": colActivities,
	"target (teks)": colDefinition, "target teks": colDefinition, "definisi": colDefinition, "cara menghitung": colDefinition,
	"target numerik": colTarget, "target angka": colTarget,
	"arah":     colDirection,
	"baseline": colBaseline,
	"aktual":   colActual, "actual": colActual,
	"pic":            colPIC,
	"frekuensi":      colFrequency,
	"satuan":         colUnit,
	"agregasi":       colAggregate,
	"hanya dipantau": colTracking, "dipantau": colTracking,
	"sumber aktual": colSource,
	"bobot":         colWeight, "bobot (%)": colWeight,
}

var mainHeaders = map[string]string{
	"satuan": colUnit, "agregasi": colAggregate, "target numerik": colTarget, "target": colTarget,
	"arah": colDirection, "objective": colObjective, "no kpi detail": colDetailNo,
}

func parseFile(wb *workbook) *fileModel {
	m := &fileModel{}
	if s, ok := wb.sheets[SheetObjectives]; ok {
		m.hasVM = true
		parseVisionSheet(m, s)
	}
	if s, ok := wb.sheets[SheetKPIDetail]; ok {
		m.hasDetail = true
		parseDetailSheet(m, s)
	}
	if s, ok := wb.sheets[SheetKPIMain]; ok {
		m.hasMain = true
		parseMainSheet(m, s)
	}
	if !m.hasVM && !m.hasDetail && !m.hasMain {
		m.fileIssue(SeverityError, "sheet_missing", "", 0, "", "",
			`None of the sheets "Visi Misi Objective", "KPI Detail", "KPI Utama" was found.`)
	}
	return m
}

func overflowIssue(m *fileModel, s *sheet) {
	if s.overflow {
		m.fileIssue(SeverityError, "too_many_rows", s.name, 0, "", "",
			"The sheet has more than "+strconv.Itoa(MaxRowsPerSheet)+" rows; split the file.")
	}
}

func parseVisionSheet(m *fileModel, s *sheet) {
	overflowIssue(m, s)
	const (
		none = iota
		vm
		obj
	)
	section, seenVM, seenObj := none, false, false
	var objCols map[string]int
	for i := range s.rows {
		row := i + 1
		a, b := norm(s.at(i, 0).raw), norm(s.at(i, 1).raw)
		if section == none && !seenVM && !seenObj && m.division == "" && i < 10 {
			if g := divisionTitle.FindStringSubmatch(trim(s.at(i, 0).raw)); g != nil {
				m.division = cut(trim(g[1]), maxNameLen)
			}
		}
		switch {
		case s.blankRow(i):
			section = none
			continue
		case a == "bagian" && !seenVM:
			section, seenVM = vm, true
			continue
		case a == "objective" && !seenObj:
			section, seenObj = obj, true
			objCols = map[string]int{}
			for j, c := range s.rows[i] {
				switch norm(c.raw) {
				case "objective":
					objCols["name"] = j
				case "pernyataan", "deskripsi", "keterangan":
					objCols["desc"] = j
				case "misi":
					objCols["mission"] = j
				}
			}
			continue
		case b == "pernyataan" || a == "versi singkat":
			section = none
			continue
		}
		switch section {
		case vm:
			text := trim(s.at(i, 1).raw)
			switch {
			case a == "visi":
				if m.vision == nil {
					m.vision = &fileVision{row: row, text: text}
				}
			case missionRow.MatchString(trim(s.at(i, 0).raw)):
				g := missionRow.FindStringSubmatch(trim(s.at(i, 0).raw))
				no, _ := strconv.Atoi(g[1])
				title := trim(g[2])
				full := title
				switch {
				case title == "":
					full = text
				case text != "":
					full = title + ": " + text
				}
				m.missions = append(m.missions, fileMission{row: row, no: no, title: title, text: full})
			}
		case obj:
			raw := trim(s.at(i, objCols["name"]).raw)
			if raw == "" {
				continue
			}
			o := fileObjective{row: row, pos: len(m.objectives) + 1, rawName: raw, name: stripNumber(raw), cols: objCols}
			if j, ok := objCols["desc"]; ok {
				o.desc = trim(s.at(i, j).raw)
			}
			if j, ok := objCols["mission"]; ok {
				o.missionRef = trim(s.at(i, j).raw)
			}
			m.objectives = append(m.objectives, o)
		}
	}
}

func headerRow(s *sheet, required ...string) int {
	for i := 0; i < len(s.rows) && i < 20; i++ {
		found := 0
		for _, c := range s.rows[i] {
			for _, r := range required {
				if norm(c.raw) == r {
					found++
				}
			}
		}
		if found >= len(required) {
			return i
		}
	}
	return -1
}

func parseDetailSheet(m *fileModel, s *sheet) {
	overflowIssue(m, s)
	h := headerRow(s, "objective", "kpi")
	if h < 0 {
		m.fileIssue(SeverityError, "header_missing", s.name, 0, "", "",
			`Header row with "Objective" and "KPI" not found.`)
		return
	}
	cols := map[string]int{}
	for j, c := range s.rows[h] {
		if k, ok := detailHeaders[norm(c.raw)]; ok {
			if _, dup := cols[k]; !dup {
				cols[k] = j
			}
		}
	}
	for i := h + 1; i < len(s.rows); i++ {
		name := trim(s.at(i, cols[colKPI]).raw)
		obj := trim(s.at(i, cols[colObjective]).raw)
		if name == "" && obj == "" {
			continue
		}
		k := fileKPI{row: i + 1, obj: stripNumber(obj), name: name, c: map[string]cell{}, cols: cols}
		for key, j := range cols {
			k.c[key] = s.at(i, j)
		}
		if j, ok := cols[colNo]; ok {
			if v, _, ok := parseNumber(s.at(i, j)); ok && v == math.Trunc(v) && v > 0 && v < 1e6 {
				n := int(v)
				k.no = &n
			}
		}
		m.kpis = append(m.kpis, k)
	}
}

func parseMainSheet(m *fileModel, s *sheet) {
	overflowIssue(m, s)
	for i := 0; i < len(s.rows) && i < 20; i++ {
		if strings.HasPrefix(norm(s.at(i, 0).raw), "tahun") {
			if v, _, ok := parseNumber(s.at(i, 1)); ok && v == math.Trunc(v) && v >= 1900 && v <= 2200 {
				y := int32(v)
				m.fileYear = &y
			}
			break
		}
	}
	var cur *struct {
		cols     map[string]int
		monthCol [13]int
	}
	headers := 0
	for i := range s.rows {
		if s.blankRow(i) {
			cur = nil
			continue
		}
		months, cols := [13]int{}, map[string]int{}
		nMonths := 0
		for j, c := range s.rows[i] {
			if j == 0 {
				continue
			}
			if mi := monthIndex(c.raw); mi > 0 && len(norm(c.raw)) <= 9 && months[mi] == 0 {
				months[mi] = j + 1
				nMonths++
				continue
			}
			if k, ok := mainHeaders[norm(c.raw)]; ok {
				if _, dup := cols[k]; !dup {
					cols[k] = j
				}
			}
		}
		if nMonths >= 3 {
			headers++
			cur = &struct {
				cols     map[string]int
				monthCol [13]int
			}{cols: cols, monthCol: months}
			continue
		}
		if cur == nil {
			continue
		}
		name := trim(s.at(i, 0).raw)
		if name == "" {
			continue
		}
		r := fileMain{row: i + 1, name: name, c: map[string]cell{}, cols: cur.cols}
		for key, j := range cur.cols {
			r.c[key] = s.at(i, j)
		}
		for mi := 1; mi <= 12; mi++ {
			if j := cur.monthCol[mi]; j > 0 {
				r.months[mi] = s.at(i, j-1)
				r.monthCol[mi] = j - 1
			} else {
				r.monthCol[mi] = -1
			}
		}
		m.mains = append(m.mains, r)
	}
	if headers == 0 && len(s.rows) > 0 {
		m.fileIssue(SeverityError, "header_missing", s.name, 0, "", "",
			`Header row with the months "Jan" … "Des" not found.`)
	}
}
