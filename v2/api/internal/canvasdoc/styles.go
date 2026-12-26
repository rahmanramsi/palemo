package canvasdoc

import (
	"cmp"
	"math"
	"slices"
	"strconv"
	"strings"
)

const (
	twipsPerPixel   = 15
	emuPerPixel     = 9525
	pixelsPerPoint  = 96.0 / 72
	indentUnit      = 32
	spacingUnit     = 8
	editorGlyphBox  = 0.94
	usualLineRatio  = 1.1499
	singleRowMargin = 1 + usualLineRatio - editorGlyphBox
	maxStyleDepth   = 20
)

var lineRatios = map[string]float64{
	"aptos": 1.28, "calibri": 1.2207, "calibri light": 1.2207, "cambria": 1.172, "caladea": 1.172, "candara": 1.2207, "carlito": 1.2207,
	"comic sans ms": 1.3936, "consolas": 1.1709, "corbel": 1.2207, "courier new": 1.1328, "garamond": 1.125, "georgia": 1.1362,
	"segoe ui": 1.3301, "tahoma": 1.207, "trebuchet ms": 1.1611, "verdana": 1.2153, "": 1.3,
}

func lineRatio(font string) float64 {
	if v, ok := lineRatios[strings.ToLower(font)]; ok {
		return v
	}
	return usualLineRatio
}

func round(v float64) float64 { return math.Round(v*1000) / 1000 }

func twips(v float64) float64 { return round(v / twipsPerPixel) }

type toggle int8

const (
	unset toggle = iota
	on
	off
)

type runProps struct {
	font      string
	size      float64
	bold      toggle
	italic    toggle
	underline toggle
	strike    toggle
	hidden    toggle
	caps      toggle
	color     string
	highlight string
	vertical  string
	effects   bool
}

type paragraphProps struct {
	Paragraph
	indentLeft, indentRight, firstLine *float64
	numID                              string
	level                              *int
	outline                            *int
	borders                            *node
	lines                              float64
}

type style struct {
	basedOn     string
	name        string
	run         *node
	paragraph   *node
	table       *node
	cell        *node
	conditional map[string]*node
}

type stylesheet struct {
	styles           map[string]style
	defaultParagraph string
	defaultRun       *node
	defaultPara      *node
	themeFonts       map[string]string
}

func readStyles(root, theme *node) *stylesheet {
	s := &stylesheet{styles: map[string]style{}, themeFonts: themeFonts(theme)}
	if root == nil {
		return s
	}
	s.defaultRun = root.path("docDefaults", "rPrDefault", "rPr")
	s.defaultPara = root.path("docDefaults", "pPrDefault", "pPr")
	for _, n := range root.children {
		if n.name != "style" {
			continue
		}
		id := n.attr("styleId")
		st := style{name: n.childVal("name"), basedOn: n.childVal("basedOn"),
			run: n.child("rPr"), paragraph: n.child("pPr"), table: n.child("tblPr"), cell: n.child("tcPr")}
		for _, c := range n.children {
			if c.name == "tblStylePr" {
				if st.conditional == nil {
					st.conditional = map[string]*node{}
				}
				st.conditional[c.attr("type")] = c
			}
		}
		s.styles[id] = st
		if n.attr("type") == "paragraph" && isOn(n.attr("default")) {
			s.defaultParagraph = id
		}
	}
	return s
}

func isOn(v string) bool { return v == "1" || strings.EqualFold(v, "true") }

func themeFonts(theme *node) map[string]string {
	out := map[string]string{}
	scheme := theme.find("fontScheme")
	for _, kind := range []string{"major", "minor"} {
		out[kind] = scheme.path(kind+"Font", "latin").attr("typeface")
	}
	return out
}

func (s *stylesheet) chain(id string) []style {
	var out []style
	for depth := 0; id != "" && depth < maxStyleDepth; depth++ {
		st, ok := s.styles[id]
		if !ok {
			break
		}
		out = append([]style{st}, out...)
		id = st.basedOn
	}
	return out
}

func (s *stylesheet) applyRun(p *runProps, n *node) {
	if n == nil {
		return
	}
	if fonts := n.child("rFonts"); fonts != nil {
		if theme := fonts.attr("asciiTheme"); theme != "" {
			kind := "minor"
			if strings.HasPrefix(theme, "major") {
				kind = "major"
			}
			if f := s.themeFonts[kind]; f != "" {
				p.font = f
			}
		} else if f := fonts.attr("ascii"); f != "" {
			p.font = f
		}
	}
	if v, ok := n.child("sz").number("val"); ok && v > 0 {
		p.size = round(v / 2 * pixelsPerPoint)
	}
	var shade string
	highlighted := false
	for _, c := range n.children {
		switch c.name {
		case "b":
			p.bold = c.toggle()
		case "i":
			p.italic = c.toggle()
		case "strike":
			p.strike = c.toggle()
		case "dstrike":
			if c.toggle() == on {
				p.strike = on
			}
		case "vanish":
			p.hidden = c.toggle()
		case "caps":
			p.caps = c.toggle()
		case "u":
			p.underline = c.toggle()
		case "color":
			p.color = hexColor(c.val())
		case "highlight":
			p.highlight, highlighted = highlightColors[c.val()], true
		case "shd":
			shade = c.attr("fill")
		case "vertAlign":
			p.vertical = c.val()
		case "smallCaps", "outline", "shadow", "emboss", "imprint":
			p.effects = p.effects || c.toggle() == on
		case "spacing", "position":
			v, _ := c.number("val")
			p.effects = p.effects || v != 0
		}
	}
	if shade != "" && !highlighted {
		p.highlight = hexColor(shade)
	}
}

func hexColor(v string) string {
	if len(v) != 6 {
		return ""
	}
	if _, err := strconv.ParseUint(v, 16, 32); err != nil {
		return ""
	}
	return "#" + strings.ToUpper(v)
}

var highlightColors = map[string]string{
	"yellow": "#FFFF00", "green": "#00FF00", "cyan": "#00FFFF", "magenta": "#FF00FF", "blue": "#0000FF",
	"red": "#FF0000", "darkBlue": "#000080", "darkCyan": "#008080", "darkGreen": "#008000",
	"darkMagenta": "#800080", "darkRed": "#800000", "darkYellow": "#808000", "darkGray": "#808080",
	"lightGray": "#C0C0C0", "black": "#000000", "white": "#FFFFFF",
}

var alignments = map[string]string{
	"center": "center", "right": "right", "end": "right", "both": "alignment", "distribute": "justify",
	"left": "left", "start": "left",
}

func applyParagraph(p *paragraphProps, n *node) {
	if n == nil {
		return
	}
	if v := alignments[n.childVal("jc")]; v != "" {
		p.RowFlex = v
	}
	if ind := n.child("ind"); ind != nil {
		applyIndent(p, ind)
	}
	if sp := n.child("spacing"); sp != nil {
		applySpacing(p, sp)
	}
	if v := n.flag("keepNext"); v != nil {
		p.KeepWithNext = *v
	}
	if v := n.flag("keepLines"); v != nil {
		p.KeepLines = *v
	}
	if v := n.flag("pageBreakBefore"); v != nil {
		p.PageBreakBefore = *v
	}
	if v := n.flag("contextualSpacing"); v != nil {
		p.Contextual = *v
	}
	if shade := n.child("shd"); shade != nil {
		p.ParagraphShading = hexColor(shade.attr("fill"))
	}
	if tabs := n.child("tabs"); tabs != nil {
		p.TabStops = mergeTabStops(p.TabStops, tabs)
	}
	if num := n.child("numPr"); num != nil {
		if id := num.childVal("numId"); id != "" {
			p.numID = id
		}
		if lvl, ok := num.child("ilvl").number("val"); ok {
			level := int(min(max(lvl, 0), maxListLevel-1))
			p.level = &level
		}
	}
	if v, ok := n.child("outlineLvl").number("val"); ok {
		level := int(v)
		p.outline = &level
	}
	if borders := n.child("pBdr"); borders != nil {
		p.borders = borders
	}
}

func applyIndent(p *paragraphProps, ind *node) {
	for _, name := range []string{"left", "start"} {
		if v, ok := ind.number(name); ok {
			v = twips(v)
			p.indentLeft = &v
		}
	}
	for _, name := range []string{"right", "end"} {
		if v, ok := ind.number(name); ok {
			v = twips(v)
			p.indentRight = &v
		}
	}
	if v, ok := ind.number("firstLine"); ok {
		v = twips(v)
		p.firstLine = &v
	}
	if v, ok := ind.number("hanging"); ok {
		v = -twips(v)
		p.firstLine = &v
	}
}

func applySpacing(p *paragraphProps, sp *node) {
	if v, ok := sp.number("before"); ok {
		p.SpaceBefore = round(v / twipsPerPixel / spacingUnit)
	}
	if v, ok := sp.number("after"); ok {
		p.SpaceAfter = round(v / twipsPerPixel / spacingUnit)
	}
	line, ok := sp.number("line")
	if !ok {
		return
	}
	p.lines, p.ExactLineHeight, p.MinLineHeight = 0, 0, 0
	switch sp.attr("lineRule") {
	case "exact":
		p.ExactLineHeight = twips(line)
	case "atLeast":
		p.MinLineHeight = twips(line)
	default:
		p.lines = line / 240
	}
}

func (p *paragraphProps) applyLines(out *Paragraph, font string, size float64) {
	if p.ExactLineHeight > 0 || p.MinLineHeight > 0 {
		return
	}
	height := cmpOr(p.lines, 1) * lineRatio(font)
	if height < editorGlyphBox {
		out.ExactLineHeight = round(height * size)
		return
	}
	if margin := round(1 + height - editorGlyphBox); margin != round(singleRowMargin) {
		out.RowMargin = &margin
	}
}

func tabStops(tabs *node) []TabStop {
	var out []TabStop
	for _, t := range tabs.children {
		kind := t.val()
		pos, ok := t.number("pos")
		switch kind {
		case "start":
			kind = "left"
		case "end":
			kind = "right"
		}
		if !ok || pos < 0 || !tabKinds[kind] || len(out) == maxTabStops {
			continue
		}
		stop := TabStop{Position: twips(pos), Type: kind}
		switch t.attr("leader") {
		case "dot", "middleDot":
			stop.Leader = "dot"
		case "hyphen":
			stop.Leader = "dash"
		case "underscore", "heavy":
			stop.Leader = "line"
		}
		out = append(out, stop)
	}
	return out
}

func mergeTabStops(inherited []TabStop, tabs *node) []TabStop {
	out := slices.Clone(inherited)
	for _, t := range tabs.children {
		if pos, ok := t.number("pos"); ok {
			out = slices.DeleteFunc(out, func(stop TabStop) bool { return stop.Position == twips(pos) })
		}
	}
	out = append(out, tabStops(tabs)...)
	slices.SortFunc(out, func(a, b TabStop) int { return cmp.Compare(a.Position, b.Position) })
	return out[:min(len(out), maxTabStops)]
}

func keepInsideMargin(stops []TabStop, innerPx float64) {
	for i := range stops {
		if over := stops[i].Position - innerPx; stops[i].Type == "right" && over > -1 && over < 2*indentUnit && innerPx > 0 {
			stops[i].Position = round(innerPx - 1)
		}
	}
}

func (p *paragraphProps) finish(innerPx float64) Paragraph {
	out := p.Paragraph
	out.TabStops = slices.Clone(out.TabStops)
	if p.indentLeft != nil {
		out.Indent = round(max(*p.indentLeft, 0) / indentUnit)
	}
	if p.indentRight != nil {
		out.RightIndent = round(max(*p.indentRight, 0) / indentUnit)
	}
	if p.firstLine != nil {
		out.FirstLineIndent = round(max(*p.firstLine/indentUnit, -out.Indent))
	}
	keepInsideMargin(out.TabStops, innerPx)
	return out
}
