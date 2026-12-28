package canvasdoc

import (
	"crypto/sha256"
	"encoding/hex"
	"maps"
	"regexp"
	"strconv"
	"strings"
)

const (
	maxListLevel = 9
	maxListStart = 32_767
	maxLists     = 20_000
)

type listLevel struct {
	format    string
	text      string
	start     int
	paragraph *node
}

type numbering struct {
	levels map[string]map[int]listLevel
}

func readNumbering(root *node) numbering {
	out := numbering{levels: map[string]map[int]listLevel{}}
	if root == nil {
		return out
	}
	abstract := map[string]map[int]listLevel{}
	for _, n := range root.children {
		if n.name == "abstractNum" {
			abstract[n.attr("abstractNumId")] = readLevels(n, nil)
		}
	}
	for _, n := range root.children {
		if n.name != "num" || len(out.levels) >= maxLists {
			continue
		}
		levels := abstract[n.childVal("abstractNumId")]
		if n.child("lvlOverride") != nil {
			levels = maps.Clone(levels)
			if levels == nil {
				levels = map[int]listLevel{}
			}
		}
		for _, o := range n.children {
			if o.name != "lvlOverride" {
				continue
			}
			readLevels(o, levels)
			i, ok := listLevelOf(o)
			if start, set := o.child("startOverride").number("val"); set && ok {
				l := levels[i]
				l.start = listStart(start)
				levels[i] = l
			}
		}
		out.levels[n.attr("numId")] = levels
	}
	return out
}

func listLevelOf(n *node) (int, bool) {
	i, err := strconv.Atoi(n.attr("ilvl"))
	return i, err == nil && i >= 0 && i < maxListLevel
}

func listStart(v float64) int { return int(min(max(v, 0), maxListStart)) }

func readLevels(parent *node, into map[int]listLevel) map[int]listLevel {
	if into == nil {
		into = map[int]listLevel{}
	}
	for _, l := range parent.children {
		if l.name != "lvl" {
			continue
		}
		i, ok := listLevelOf(l)
		if !ok {
			continue
		}
		start := 1
		if v, ok := l.child("start").number("val"); ok {
			start = listStart(v)
		}
		into[i] = listLevel{format: l.childVal("numFmt"), text: l.childVal("lvlText"), start: start, paragraph: l.child("pPr")}
	}
	return into
}

var numberStyles = map[string]string{
	"decimal": "decimal", "decimalZero": "decimal", "lowerLetter": "lowerAlpha", "upperLetter": "upperAlpha",
	"lowerRoman": "lowerRoman", "upperRoman": "upperRoman",
}

var bulletGlyphs = map[string]string{
	"\uf0b7": "•", "\uf0a7": "▪", "o": "◦", "\uf0d8": "➢", "\uf0fc": "✓", "\uf076": "❖", "\uf0a8": "☐", "": "•",
}

var levelReference = regexp.MustCompile(`%[1-9]`)

func (e *Element) applyList(numID string, level int, levels map[int]listLevel) bool {
	l, ok := levels[level]
	if !ok || l.format == "none" {
		return false
	}
	e.ListID = numberedID("n", numID)
	e.ListLevel = level + 1
	if l.format == "bullet" {
		e.ListType, e.ListStyle = "ul", "disc"
		e.ListBulletChar = truncate(l.text, maxBulletRunes)
		if glyph, ok := bulletGlyphs[l.text]; ok {
			e.ListBulletChar = glyph
		}
		return true
	}
	e.ListType, e.ListStyle = "ol", "decimal"
	e.ListNumberStyle = numberStyles[l.format]
	if e.ListNumberStyle == "" {
		e.ListNumberStyle = "decimal"
	}
	e.ListFormat = truncate(l.text, maxShortText)
	if len(levelReference.FindAllString(l.text, -1)) > 1 {
		e.ListStyle = "legal"
	}
	if l.start > 1 {
		e.ListStartValue = l.start
	}
	return true
}

var plainNumber = regexp.MustCompile(`^[1-9][0-9]{0,8}$`)

func numberedID(prefix, id string) string {
	if plainNumber.MatchString(id) {
		return prefix + id
	}
	sum := sha256.Sum256([]byte(id))
	return prefix + "x" + hex.EncodeToString(sum[:8])
}

type numberSet struct {
	taken map[int]bool
	next  int
}

func (s *numberSet) assign(id, prefix string) int {
	if s.taken == nil {
		s.taken = map[int]bool{}
	}
	if rest, ok := strings.CutPrefix(id, prefix); ok && plainNumber.MatchString(rest) {
		if n, err := strconv.Atoi(rest); err == nil && !s.taken[n] {
			s.taken[n] = true
			return n
		}
	}
	for s.next++; s.taken[s.next]; s.next++ {
	}
	s.taken[s.next] = true
	return s.next
}
