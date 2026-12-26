package kpiimport

import (
	"errors"
	"math"
	"regexp"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/xuri/excelize/v2"

	"github.com/palemo/palemo/v2/api/internal/kpiperiod"
)

func trim(s string) string { return strings.TrimSpace(strings.ReplaceAll(s, "\r\n", "\n")) }

func norm(s string) string { return strings.ToLower(strings.Join(strings.Fields(s), " ")) }

func runes(s string) int { return utf8.RuneCountInString(s) }

var objectiveNumber = regexp.MustCompile(`^\s*\d{1,3}[.)]\s+`)

func stripNumber(s string) string { return trim(objectiveNumber.ReplaceAllString(s, "")) }

var missionRow = regexp.MustCompile(`(?is)^misi\s*(\d{1,3})\s*[:.\-–]\s*(.*)$`)

var divisionTitle = regexp.MustCompile(`(?is)^(\S.{0,299}?)\s*[:\-–]\s*visi\b`)

func splitMission(text string) (title, statement string) {
	if t, s, ok := strings.Cut(text, ": "); ok && strings.TrimSpace(t) != "" {
		return t, s
	}
	return text, ""
}

var missionRef = regexp.MustCompile(`(?i)^misi\s*(\d{1,3})$`)

var listMarker = regexp.MustCompile(`^\s*(\d{1,3}\.\d{1,3}\s|\d{1,3}[.)]|[-•*–·])\s*`)

func splitActivities(cells []fileActivity) []fileActivity {
	var lines []fileActivity
	for _, c := range cells {
		for l := range strings.SplitSeq(strings.ReplaceAll(c.text, "\r\n", "\n"), "\n") {
			if t := strings.TrimSpace(l); t != "" {
				line := c
				line.text = t
				lines = append(lines, line)
			}
		}
	}
	allMarked := len(lines) > 1
	for _, l := range lines {
		if !listMarker.MatchString(l.text) {
			allMarked = false
		}
	}
	seen := map[string]bool{}
	out := make([]fileActivity, 0, len(lines))
	for _, l := range lines {
		if allMarked {
			l.text = strings.TrimSpace(listMarker.ReplaceAllString(l.text, ""))
		}
		if l.text == "" || seen[norm(l.text)] {
			continue
		}
		seen[norm(l.text)] = true
		out = append(out, l)
	}
	return out
}

const minFirstSentence = 20

var sentenceEnd = regexp.MustCompile(`[.!?]\s+`)

func activityTitle(text string) (title string, shortened bool) {
	if runes(text) <= maxNameLen {
		return text, false
	}
	for _, at := range sentenceEnd.FindAllStringIndex(text, -1) {
		first := text[:at[0]+1]
		if runes(first) < minFirstSentence {
			continue
		}
		if runes(first) <= maxNameLen {
			return first, true
		}
		break
	}
	return cutAtWord(text, maxNameLen), true
}

func cutAtWord(s string, n int) string {
	if runes(s) <= n {
		return s
	}
	head := cut(s, n-1)
	if i := strings.LastIndexAny(head, " \t\n"); i > 0 {
		head = head[:i]
	}
	return strings.TrimRight(head, " \t\n,;:.") + "…"
}

var leadingCode = regexp.MustCompile(`^\s*([A-Za-z]{1,3})0*(\d{1,3})(?:\s*[.:)]\s+|\s+[\-–]\s+|\s+)`)

var calendarCodes = map[string]bool{"q": true, "h": true, "tw": true, "sm": true}

func codeOf(s string) string {
	g := leadingCode.FindStringSubmatch(s)
	if g == nil {
		return ""
	}
	letters := strings.ToLower(g[1])
	if calendarCodes[letters] {
		return ""
	}
	return letters + g[2]
}

var leadingInteger = regexp.MustCompile(`^\s*(?:0*(\d{1,3})[.)]\s|[A-Za-z]{1,3}0*(\d{1,3})(?:[.:)]|\s))`)

func numberOf(s string) int {
	g := leadingInteger.FindStringSubmatch(s)
	if g == nil {
		return 0
	}
	n, _ := strconv.Atoi(g[1] + g[2])
	return n
}

var fillerWords = map[string]bool{
	"yang": true, "yg": true, "dan": true, "di": true, "per": true, "selesai": true, "terlaksana": true,
	"minggu": true, "bulan": true, "kuartal": true, "tahun": true,
}

func significant(words map[string]bool) map[string]bool {
	out := make(map[string]bool, len(words))
	for w := range words {
		if !fillerWords[w] {
			out[w] = true
		}
	}
	return out
}

func isWeekly(s string) bool {
	n := norm(s)
	return strings.Contains(n, "minggu") || strings.Contains(n, "weekly") || strings.Contains(n, "fortnight")
}

var percentInText = regexp.MustCompile(`(\d{1,3}(?:[.,]\d{1,4})?)\s*%`)

func textStatesPercent(text string, points float64) bool {
	for _, g := range percentInText.FindAllStringSubmatch(text, 100) {
		v, err := strconv.ParseFloat(strings.Replace(g[1], ",", ".", 1), 64)
		if err == nil && kpiperiod.Round4(v) == kpiperiod.Round4(points) {
			return true
		}
	}
	return false
}

var personTitle = regexp.MustCompile(`(?i)^(?:mas|mbak|mba|bapak|pak|ibu|bu|kak|bang|sdri|sdr)(?:\.\s*|\s+)`)

func withoutPersonTitle(s string) string {
	return norm(personTitle.ReplaceAllString(strings.TrimSpace(s), ""))
}

var peopleSeparator = regexp.MustCompile(`(?i)\s*[,;&]\s*|\s+dan\s+`)

func splitPeople(s string) []string {
	var out []string
	for _, part := range peopleSeparator.Split(s, -1) {
		if t := trim(part); t != "" {
			out = append(out, t)
		}
	}
	return out
}

var footnote = regexp.MustCompile(`(?i)^(?:catatan|keterangan|note)\s*:`)

type numKind int

const (
	numPlain numKind = iota
	numPercentFraction
	numPercentPoints
)

const maxAbsNumber = 1e12

func numberProblem(c cell) (code IssueCode, msg string) {
	v, err := strconv.ParseFloat(numberText(c.raw), 64)
	finite := err == nil && !math.IsNaN(v) && !math.IsInf(v, 0)
	if finite || errors.Is(err, strconv.ErrRange) {
		return codeNumberTooLarge, "The number must be between -1e12 and 1e12."
	}
	return codeInvalidNumber, `"` + cut(trim(c.raw), 50) + `" is not a number.`
}

func numberText(raw string) string {
	s := strings.TrimSpace(strings.TrimSuffix(strings.TrimSpace(raw), "%"))
	s = strings.ReplaceAll(s, " ", "")
	if strings.Count(s, ",") == 1 && !strings.Contains(s, ".") {
		s = strings.Replace(s, ",", ".", 1)
	}
	return s
}

func parseNumber(c cell) (v float64, kind numKind, ok bool) {
	kind = numPlain
	if strings.HasSuffix(strings.TrimSpace(c.raw), "%") {
		kind = numPercentPoints
	} else if c.percentFormatted() {
		kind = numPercentFraction
	}
	f, err := strconv.ParseFloat(numberText(c.raw), 64)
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

func inUnit(v float64, kind numKind, percentUnit bool) (out float64, scaled bool) {
	if kind == numPlain && percentUnit {
		return kpiperiod.NormalizePercent(v)
	}
	return v, false
}

func colName(i int) string {
	n, err := excelize.ColumnNumberToName(i + 1)
	if err != nil {
		return ""
	}
	return n
}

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
	labelCheckins   = "Realisasi"
	labelTasks      = "Task selesai"
	labelTasksPct   = "Task selesai (%)"
	directionHigher = "higher_is_better"
	directionLower  = "lower_is_better"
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
	case "realisasi", "realisasi per periode", "realisasi periode", "check-in", "checkin", "check in", "checkins":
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
	case sourceTasks:
		return labelTasks
	case sourceTasksPct:
		return labelTasksPct
	}
	return labelCheckins
}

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
