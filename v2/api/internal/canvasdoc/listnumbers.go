package canvasdoc

import (
	"strconv"
	"strings"
)

const (
	maxMarkerRunes      = 64
	maxBrowserRoman     = 3999
	checkboxStyle       = "checkbox"
	legalStyle          = "legal"
	orderedList         = "ol"
	currentLevelInLabel = "%N"
)

var readingNumberStyles = map[string]string{
	"decimal": NumberDecimal, "lowerAlpha": NumberLowerAlpha, "upperAlpha": NumberUpperAlpha,
	"lowerRoman": NumberLowerRoman, "upperRoman": NumberUpperRoman,
}

var levelNumberStyles = [3]string{NumberDecimal, NumberLowerAlpha, NumberLowerRoman}

type listItem struct {
	level   int
	ordered bool
	style   string
	own     string
	format  string
	numbers [maxListLevel]int
}

type listCounters struct {
	counted map[string]*[maxListLevel]int
	started map[string]bool
}

func listAttributes(e, list *Element) Element {
	out := Element{ListID: e.ListID, ListType: e.ListType, ListStyle: e.ListStyle, ListLevel: e.ListLevel, ListFormat: e.ListFormat,
		ListNumberStyle: e.ListNumberStyle, ListStartValue: e.ListStartValue}
	if list != nil {
		out.ListID, out.ListType = cmpOr(out.ListID, list.ListID), cmpOr(out.ListType, list.ListType)
		out.ListStyle, out.ListLevel = cmpOr(out.ListStyle, list.ListStyle), cmpOr(out.ListLevel, list.ListLevel)
		out.ListFormat, out.ListNumberStyle = cmpOr(out.ListFormat, list.ListFormat), cmpOr(out.ListNumberStyle, list.ListNumberStyle)
	}
	out.ListLevel = min(max(out.ListLevel, 1), maxListLevel)
	return out
}

func (n *listCounters) next(e Element) listItem {
	key := e.ListID + "|" + e.ListType
	numbers := n.counted[key]
	if numbers == nil {
		if n.counted == nil {
			n.counted, n.started = map[string]*[maxListLevel]int{}, map[string]bool{}
		}
		numbers = new([maxListLevel]int)
		n.counted[key] = numbers
	}
	at := e.ListLevel - 1
	if e.ListStartValue > 0 && !n.started[key] {
		numbers[at], n.started[key] = e.ListStartValue-1, true
	}
	numbers[at]++
	clear(numbers[e.ListLevel:])
	return listItem{level: at, ordered: e.ListType == orderedList, style: e.ListStyle, own: readingNumberStyles[e.ListNumberStyle],
		format: e.ListFormat, numbers: *numbers}
}

func (i *listItem) levelStyle(level int) string {
	if level == i.level && i.own != "" {
		return i.own
	}
	switch {
	case i.style == legalStyle:
		return NumberDecimal
	case level > 0:
		return levelNumberStyles[level%len(levelNumberStyles)]
	}
	return cmpOr(readingNumberStyles[i.style], NumberDecimal)
}

func (i *listItem) numberAt(level int) string {
	return formatNumber(i.levelStyle(level), max(i.numbers[level], 1))
}

func (i *listItem) label() string {
	format := i.format
	if format == "" {
		if i.style != legalStyle {
			return i.numberAt(i.level) + "."
		}
		var out strings.Builder
		for level := range i.level + 1 {
			out.WriteString(strconv.Itoa(max(i.numbers[level], 1)) + ".")
		}
		return out.String()
	}
	out := levelReference.ReplaceAllStringFunc(format, func(reference string) string { return i.numberAt(int(reference[1] - '1')) })
	return truncate(strings.ReplaceAll(out, currentLevelInLabel, i.numberAt(i.level)), maxMarkerRunes)
}

func (i *listItem) describe(b *Block) {
	b.Level, b.Ordered = i.level, i.ordered && i.style != checkboxStyle
	if !b.Ordered {
		return
	}
	b.NumberStyle, b.Number = i.levelStyle(i.level), i.numbers[i.level]
	label := i.label()
	roman := b.NumberStyle == NumberLowerRoman || b.NumberStyle == NumberUpperRoman
	if label != formatNumber(b.NumberStyle, b.Number)+"." || roman && b.Number > maxBrowserRoman {
		b.Marker = label
	}
}

func formatNumber(style string, n int) string {
	switch style {
	case NumberLowerAlpha:
		return letters(n)
	case NumberUpperAlpha:
		return strings.ToUpper(letters(n))
	case NumberLowerRoman:
		return roman(n)
	case NumberUpperRoman:
		return strings.ToUpper(roman(n))
	}
	return strconv.Itoa(n)
}

func letters(n int) string {
	var out []byte
	for ; n > 0; n = (n - 1) / 26 {
		out = append([]byte{byte('a' + (n-1)%26)}, out...)
	}
	return string(out)
}

var romanDigits = []struct {
	value int
	text  string
}{{1000, "m"}, {900, "cm"}, {500, "d"}, {400, "cd"}, {100, "c"}, {90, "xc"}, {50, "l"}, {40, "xl"}, {10, "x"}, {9, "ix"}, {5, "v"}, {4, "iv"}, {1, "i"}}

func roman(n int) string {
	var out strings.Builder
	for _, digit := range romanDigits {
		for ; n >= digit.value; n -= digit.value {
			out.WriteString(digit.text)
		}
	}
	return out.String()
}
