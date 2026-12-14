package kpiimport

import (
	"math"
	"regexp"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/xuri/excelize/v2"

	"github.com/palemo/palemo/v2/api/internal/kpiperiod"
)

// Text rules: names keep the file text (trimmed); matching compares the
// normalized form (whitespace collapsed, case-insensitive).

func trim(s string) string { return strings.TrimSpace(strings.ReplaceAll(s, "\r\n", "\n")) }

func norm(s string) string { return strings.ToLower(strings.Join(strings.Fields(s), " ")) }

func runes(s string) int { return utf8.RuneCountInString(s) }

// objectiveNumber is the "1. " / "1) " numbering the owner's file puts in
// front of objective names (the export writes it too).
var objectiveNumber = regexp.MustCompile(`^\s*\d{1,3}[.)]\s+`)

func stripNumber(s string) string { return trim(objectiveNumber.ReplaceAllString(s, "")) }

// missionRow matches "Misi 1: Judul" (also "Misi 1. Judul", "Misi 1 - Judul").
var missionRow = regexp.MustCompile(`(?is)^misi\s*(\d{1,3})\s*[:.\-–]\s*(.*)$`)

// divisionTitle matches the "Visi Misi Objective" title "<division>: Visi,
// Misi, dan Objective <year>" (the owner's file and the export) and captures
// the division name.
var divisionTitle = regexp.MustCompile(`(?is)^(\S.{0,299}?)\s*[:\-–]\s*visi\b`)

// splitMission splits a stored/file mission text "title: statement" (the
// export's format); title is the whole text when there is no ": ".
func splitMission(text string) (title, statement string) {
	if t, s, ok := strings.Cut(text, ": "); ok && strings.TrimSpace(t) != "" {
		return t, s
	}
	return text, ""
}

// missionRef matches an objective's mission cell "Misi 1".
var missionRef = regexp.MustCompile(`(?i)^misi\s*(\d{1,3})$`)

// listMarker is a bullet/number at the start of a key-activity line.
var listMarker = regexp.MustCompile(`^\s*(\d{1,3}[.)]|[-•*–·])\s*`)

// splitActivities splits a "Key Activities" cell into task titles: one per
// line; bullets/numbers are removed only when every line carries one (so a
// single title such as "2. Fase" stays as written); duplicates dropped.
func splitActivities(s string) []string {
	var lines []string
	for l := range strings.SplitSeq(strings.ReplaceAll(s, "\r\n", "\n"), "\n") {
		if t := strings.TrimSpace(l); t != "" {
			lines = append(lines, t)
		}
	}
	allMarked := len(lines) > 1
	for _, l := range lines {
		if !listMarker.MatchString(l) {
			allMarked = false
		}
	}
	seen := map[string]bool{}
	out := make([]string, 0, len(lines))
	for _, l := range lines {
		if allMarked {
			l = strings.TrimSpace(listMarker.ReplaceAllString(l, ""))
		}
		if l == "" || seen[norm(l)] {
			continue
		}
		seen[norm(l)] = true
		out = append(out, l)
	}
	return out
}

// numKind tells how a number cell was written.
type numKind int

const (
	numPlain           numKind = iota
	numPercentFraction         // percent-formatted cell: raw 0.8 shown as 80%
	numPercentPoints           // text "80%"
)

// maxAbsNumber is the numeric(18,4) bound used by the contract (±1e12).
const maxAbsNumber = 1e12

// parseNumber reads a number cell. ok false: not a number (or out of range).
func parseNumber(c cell) (v float64, kind numKind, ok bool) {
	s := strings.TrimSpace(c.raw)
	kind = numPlain
	if strings.HasSuffix(s, "%") {
		s, kind = strings.TrimSpace(strings.TrimSuffix(s, "%")), numPercentPoints
	} else if c.percentFormatted() {
		kind = numPercentFraction
	}
	s = strings.ReplaceAll(s, " ", "")
	if strings.Count(s, ",") == 1 && !strings.Contains(s, ".") {
		s = strings.Replace(s, ",", ".", 1) // "0,8"
	}
	f, err := strconv.ParseFloat(s, 64)
	if err != nil || math.IsNaN(f) || math.IsInf(f, 0) {
		return 0, kind, false
	}
	if kind == numPercentFraction {
		f *= 100
	}
	f = kpiperiod.Round4(f)
	if math.Abs(f) > maxAbsNumber {
		return 0, kind, false
	}
	return f, kind, true
}

// inUnit converts a parsed number to the KPI unit. Percent-formatted cells
// are already converted; a plain fraction for a "%" KPI is scaled by
// kpiperiod.NormalizePercent (scaled → warning percent_scaled).
func inUnit(v float64, kind numKind, percentUnit bool) (out float64, scaled bool) {
	if kind == numPlain && percentUnit {
		return kpiperiod.NormalizePercent(v)
	}
	return v, false
}

func colName(i int) string { // 0-based → "A"
	n, err := excelize.ColumnNumberToName(i + 1)
	if err != nil {
		return ""
	}
	return n
}

// Indonesian labels used in the file.
const (
	labelMin        = "Min"
	labelMax        = "Maks"
	labelMonthly    = "Bulanan"
	labelQuarterly  = "Kuartal"
	labelYearly     = "Tahunan"
	labelSum        = "Total"
	labelAverage    = "Rata-rata"
	labelLatest     = "Terakhir"
	labelYes        = "Ya"
	labelNo         = "Tidak"
	labelManual     = "Manual"
	labelCheckins   = "Check-in"
	labelTasks      = "Task selesai"
	labelTasksPct   = "Task selesai (%)"
	directionHigher = "higher_is_better"
	directionLower  = "lower_is_better"
	sourceManual    = "manual"
	sourceTasks     = "tasks_done"
	sourceTasksPct  = "tasks_done_percent"
	sourceCheckins  = "checkins"
)

func parseDirection(s string) (string, bool) {
	switch norm(s) {
	case "min", "minimal", "minimum", "naik", "higher_is_better", "≥", ">=":
		return directionHigher, true
	case "maks", "max", "maksimal", "maksimum", "turun", "lower_is_better", "≤", "<=":
		return directionLower, true
	}
	return "", false
}

func directionLabel(d string) string {
	if d == directionLower {
		return labelMax
	}
	return labelMin
}

func parseFrequency(s string) (kpiperiod.Frequency, bool) {
	switch norm(s) {
	case "bulanan", "per bulan", "monthly", "bulan":
		return kpiperiod.Monthly, true
	case "kuartal", "kuartalan", "triwulan", "triwulanan", "per kuartal", "quarterly":
		return kpiperiod.Quarterly, true
	case "tahunan", "per tahun", "yearly", "annual", "tahun":
		return kpiperiod.Yearly, true
	}
	return "", false
}

func frequencyLabel(f kpiperiod.Frequency) string {
	switch f {
	case kpiperiod.Quarterly:
		return labelQuarterly
	case kpiperiod.Yearly:
		return labelYearly
	}
	return labelMonthly
}

func parseAggregation(s string) (kpiperiod.Aggregation, bool) {
	switch norm(s) {
	case "total", "jumlah", "sum":
		return kpiperiod.Sum, true
	case "rata-rata", "rata rata", "ratarata", "average", "avg":
		return kpiperiod.Average, true
	case "terakhir", "nilai terakhir", "latest", "last":
		return kpiperiod.Latest, true
	}
	return "", false
}

func aggregationLabel(a kpiperiod.Aggregation) string {
	switch a {
	case kpiperiod.Average:
		return labelAverage
	case kpiperiod.Latest:
		return labelLatest
	}
	return labelSum
}

func parseYesNo(s string) (bool, bool) {
	switch norm(s) {
	case "ya", "y", "yes", "true", "1", "dipantau":
		return true, true
	case "tidak", "t", "no", "false", "0", "dinilai":
		return false, true
	}
	return false, false
}

func yesNoLabel(b bool) string {
	if b {
		return labelYes
	}
	return labelNo
}

func parseSource(s string) (string, bool) {
	switch norm(s) {
	case "manual":
		return sourceManual, true
	case "check-in", "checkin", "check in", "checkins":
		return sourceCheckins, true
	case "task selesai", "tasks_done", "jumlah task selesai":
		return sourceTasks, true
	case "task selesai (%)", "task selesai %", "tasks_done_percent", "persen task selesai":
		return sourceTasksPct, true
	}
	return "", false
}

func sourceLabel(s string) string {
	switch s {
	case sourceCheckins:
		return labelCheckins
	case sourceTasks:
		return labelTasks
	case sourceTasksPct:
		return labelTasksPct
	}
	return labelManual
}

// monthIndex maps a month header ("Jan", "Februari", "Agu", "Okt", "Des")
// to 1..12, 0 when it is not a month.
func monthIndex(s string) int {
	n := norm(s)
	if len(n) < 3 {
		return 0
	}
	switch n[:3] {
	case "jan":
		return 1
	case "feb":
		return 2
	case "mar":
		return 3
	case "apr":
		return 4
	case "mei", "may":
		return 5
	case "jun":
		return 6
	case "jul":
		return 7
	case "agu", "agt", "aug":
		return 8
	case "sep":
		return 9
	case "okt", "oct":
		return 10
	case "nov":
		return 11
	case "des", "dec":
		return 12
	}
	return 0
}

var monthLabels = [12]string{"Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"}

// tokens is the word set of a name (for the word-subset match of "KPI
// Utama" names).
func tokens(s string) map[string]bool {
	out := map[string]bool{}
	for w := range strings.FieldsFuncSeq(strings.ToLower(s), func(r rune) bool {
		return r != '-' && r != '%' && (r < '0' || r > '9') && (r < 'a' || r > 'z') && r <= 127
	}) {
		out[w] = true
	}
	return out
}

func subset(a, b map[string]bool) bool {
	for w := range a {
		if !b[w] {
			return false
		}
	}
	return true
}
