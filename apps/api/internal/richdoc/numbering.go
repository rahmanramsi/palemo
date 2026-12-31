package richdoc

import (
	"maps"
	"regexp"
	"strconv"
	"strings"
	"unicode"
)

const (
	maxListLevel    = 9
	maxLists        = MaxNodes
	maxLabelRunes   = 64
	largestLetters  = 26 * 30
	largestRoman    = 3999
	continuesList   = "PalemoContinue"
	defaultNumbered = "%1."
)

type listLevel struct {
	format    string
	text      string
	start     int
	legal     bool
	keeps     bool
	paragraph *node
}

type abstractList struct {
	id        string
	levels    map[int]listLevel
	continues bool
	link      string
}

type numberedList struct {
	*abstractList
	levels    map[int]listLevel
	overrides map[int]int
}

type listCounter struct {
	value  [maxListLevel]int
	active [maxListLevel]bool
}

type numbering struct {
	lists    map[string]*numberedList
	counters map[string]*listCounter
}

func readNumbering(root *node, styles *stylesheet) numbering {
	out := numbering{lists: map[string]*numberedList{}, counters: map[string]*listCounter{}}
	abstract := map[string]*abstractList{}
	for _, n := range root.childrenOrNone() {
		if n.name == "abstractNum" {
			a := &abstractList{id: n.attr("abstractNumId"), levels: map[int]listLevel{}, continues: n.childVal("name") == continuesList, link: n.childVal("numStyleLink")}
			readLevels(n, a.levels)
			abstract[a.id] = a
		}
	}
	for _, n := range root.childrenOrNone() {
		if n.name == "num" && len(out.lists) < maxLists {
			if a := abstract[n.childVal("abstractNumId")]; a != nil {
				out.lists[n.attr("numId")] = numberedFrom(a, n)
			}
		}
	}
	for _, l := range out.lists {
		if l.link == "" || len(l.levels) > 0 {
			continue
		}
		if target := out.lists[styles.styles[l.link].paragraph.child("numPr").childVal("numId")]; target != nil && len(target.levels) > 0 {
			l.levels = target.levels
		}
	}
	return out
}

func numberedFrom(a *abstractList, n *node) *numberedList {
	l := &numberedList{abstractList: a, levels: a.levels}
	for _, o := range n.children {
		if o.name != "lvlOverride" {
			continue
		}
		if l.overrides == nil {
			l.levels, l.overrides = maps.Clone(a.levels), map[int]int{}
		}
		readLevels(o, l.levels)
		at, ok := listLevelOf(o)
		if start, set := o.child("startOverride").number("val"); set && ok {
			level := l.levels[at]
			level.start = listStart(start)
			l.levels[at], l.overrides[at] = level, level.start
		}
	}
	return l
}

func listLevelOf(n *node) (int, bool) {
	i, err := strconv.Atoi(n.attr("ilvl"))
	return i, err == nil && i >= 0 && i < maxListLevel
}

func listStart(v float64) int { return int(min(max(v, 0), maxListStart)) }

func readLevels(parent *node, into map[int]listLevel) {
	for _, n := range parent.children {
		at, ok := listLevelOf(n)
		if n.name != "lvl" || !ok {
			continue
		}
		l := listLevel{format: cmpOr(n.childVal("numFmt"), "decimal"), text: n.childVal("lvlText"), start: 1, legal: n.child("isLgl") != nil && n.child("isLgl").toggle() == on,
			keeps: n.childVal("lvlRestart") == "0", paragraph: n.child("pPr")}
		if n.child("lvlText") == nil {
			l.text = strings.ReplaceAll(defaultNumbered, "1", strconv.Itoa(at+1))
		}
		if v, ok := n.child("start").number("val"); ok {
			l.start = listStart(v)
		}
		into[at] = l
	}
}

func (n *numbering) level(numID string, at int) (listLevel, bool) {
	l := n.lists[numID]
	if l == nil || numID == "0" {
		return listLevel{}, false
	}
	level, ok := l.levels[at]
	return level, ok
}

func (n *numbering) next(l *numberedList, at int) *listCounter {
	c := n.counters[l.id]
	if c == nil {
		c = &listCounter{}
		n.counters[l.id] = c
	}
	if start, ok := l.overrides[at]; ok {
		delete(l.overrides, at)
		c.value[at] = start
	} else if c.active[at] {
		c.value[at] = min(c.value[at]+1, maxListStart)
	} else {
		c.value[at] = l.levels[at].start
	}
	c.active[at] = true
	for deeper := at + 1; deeper < maxListLevel; deeper++ {
		c.active[deeper] = c.active[deeper] && l.levels[deeper].keeps
	}
	return c
}

type useKind int

const (
	notInList useKind = iota
	listEntry
	listContinuation
	literalLabel
)

type listUse struct {
	kind      useKind
	level     int
	ordered   bool
	numbering string
	number    int
	list      string
	label     string
}

var (
	wordFormats    = map[string]string{"lower-alpha": "lowerLetter", "upper-alpha": "upperLetter", "lower-roman": "lowerRoman", "upper-roman": "upperRoman"}
	wordNumberings = map[string]string{"decimal": "", "decimalZero": "", "lowerLetter": "lower-alpha", "upperLetter": "upper-alpha", "lowerRoman": "lower-roman", "upperRoman": "upper-roman"}
	levelReference = regexp.MustCompile(`%[1-9]`)
)

func (im *importer) listUse(p *resolved) listUse {
	level, ok := im.numbering.level(p.numID, p.level)
	if !ok {
		return listUse{}
	}
	l := im.numbering.lists[p.numID]
	use := listUse{level: p.level, list: l.id}
	switch {
	case l.continues:
		use.kind = listContinuation
		return use
	case level.format == "none" && strings.TrimSpace(strings.ReplaceAll(level.text, "%"+strconv.Itoa(p.level+1), "")) == "":
		if p.role != roleHeading {
			use.kind = listContinuation
		}
		return use
	}
	counter := im.numbering.next(l, p.level)
	references := levelReference.FindAllString(level.text, -1)
	written := levelReference.ReplaceAllString(level.text, "")
	bullet := level.format == "bullet" || len(references) == 0
	switch {
	case p.role == roleHeading && bullet:
		return listUse{}
	case bullet:
		use.kind = listEntry
		return use
	case p.role == roleHeading, strings.ContainsFunc(written, unicode.IsLetter):
		use.kind, use.label = literalLabel, l.label(counter, p.level)
		return use
	}
	numbered, known := wordNumberings[level.format]
	if !known || len(references) > 1 || references[0] != "%"+strconv.Itoa(p.level+1) {
		im.lose(LossListLabel)
	}
	use.kind, use.ordered, use.numbering, use.number = listEntry, true, numbered, counter.value[p.level]
	return use
}

func (l *numberedList) label(c *listCounter, at int) string {
	text := levelReference.ReplaceAllStringFunc(l.levels[at].text, func(reference string) string {
		level := int(reference[1] - '1')
		value, format := l.levels[level].start, l.levels[level].format
		if c.active[level] {
			value = c.value[level]
		}
		if l.levels[at].legal {
			format = "decimal"
		}
		return formatNumber(format, value)
	})
	return strings.TrimSpace(truncate(plainText(text), maxLabelRunes))
}

func formatNumber(format string, n int) string {
	switch format {
	case "none":
		return ""
	case "decimalZero":
		if n < 10 {
			return "0" + strconv.Itoa(n)
		}
	case "lowerLetter":
		return letters(n)
	case "upperLetter":
		return strings.ToUpper(letters(n))
	case "lowerRoman":
		return roman(n)
	case "upperRoman":
		return strings.ToUpper(roman(n))
	}
	return strconv.Itoa(n)
}

func letters(n int) string {
	if n < 1 || n > largestLetters {
		return strconv.Itoa(n)
	}
	return strings.Repeat(string(rune('a'+(n-1)%26)), (n-1)/26+1)
}

var romanDigits = []struct {
	value int
	text  string
}{{1000, "m"}, {900, "cm"}, {500, "d"}, {400, "cd"}, {100, "c"}, {90, "xc"}, {50, "l"}, {40, "xl"}, {10, "x"}, {9, "ix"}, {5, "v"}, {4, "iv"}, {1, "i"}}

func roman(n int) string {
	if n < 1 || n > largestRoman {
		return strconv.Itoa(n)
	}
	var out strings.Builder
	for _, digit := range romanDigits {
		for ; n >= digit.value; n -= digit.value {
			out.WriteString(digit.text)
		}
	}
	return out.String()
}
