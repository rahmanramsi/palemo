package richdoc

import (
	"slices"
	"strconv"
	"strings"
)

const (
	twipsPerPixel  = 15
	emuPerPixel    = 9525
	pixelsPerPoint = 96.0 / 72
	maxStyleDepth  = 20
	darkest        = 0x40
	lightest       = 0xfa
	greySpread     = 0x10
)

type toggle int8

const (
	unset toggle = iota
	on
	off
)

type runProps struct {
	bold      toggle
	italic    toggle
	underline toggle
	strike    toggle
	hidden    toggle
	caps      toggle
	code      bool
	link      bool
	effects   bool
	color     string
	highlight string
	vertical  string
}

type paragraphProps struct {
	align   string
	left    float64
	numID   string
	level   int
	outline int
	borders *node
}

type role int

const (
	rolePlain role = iota
	roleHeading
	roleQuote
	roleCode
	roleTableHeading
	roleGap
	roleLink
)

var paragraphRoles = map[string]role{
	"title": roleHeading, "subtitle": roleHeading,
	"quote": roleQuote, "intense quote": roleQuote, "block text": roleQuote, "quotations": roleQuote, "block quote": roleQuote, "blockquote": roleQuote, "kutipan": roleQuote,
	"code": roleCode, "code block": roleCode, "html preformatted": roleCode, "source code": roleCode, "preformatted text": roleCode, "macro": roleCode, "macro text": roleCode, "kode": roleCode,
	"table heading": roleTableHeading, "block gap": roleGap,
}

var characterRoles = map[string]role{
	"code": roleCode, "inline code": roleCode, "html code": roleCode, "html typewriter": roleCode, "html keyboard": roleCode, "html sample": roleCode,
	"source text": roleCode, "verbatim": roleCode, "source code": roleCode, "kode": roleCode,
	"hyperlink": roleLink, "followedhyperlink": roleLink, "internet link": roleLink, "visited internet link": roleLink,
}

func headingLevel(name string) int {
	switch name {
	case "title":
		return 1
	case "subtitle":
		return 2
	}
	rest, ok := strings.CutPrefix(name, "heading ")
	if !ok {
		return 0
	}
	v, err := strconv.Atoi(rest)
	if err != nil || v < 1 || v > maxListLevel {
		return 0
	}
	return min(v, maxHeadingLevel)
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

func (s *style) characterRole() role {
	return characterRoles[strings.TrimSuffix(strings.ToLower(s.name), " char")]
}

type stylesheet struct {
	styles           map[string]style
	defaultParagraph string
	defaultRun       *node
	defaultPara      *node
}

func readStyles(root *node) *stylesheet {
	s := &stylesheet{styles: map[string]style{}}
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

func isOn(v string) bool {
	return v == "1" || strings.EqualFold(v, "true") || strings.EqualFold(v, "t") || strings.EqualFold(v, "on")
}

func (s *stylesheet) chain(id string) []style {
	var out []style
	for depth := 0; id != "" && depth < maxStyleDepth; depth++ {
		st, ok := s.styles[id]
		if !ok {
			break
		}
		out = append(out, st)
		id = st.basedOn
	}
	slices.Reverse(out)
	return out
}

func applyRun(p *runProps, n *node) {
	if n == nil {
		return
	}
	shade, highlighted := "", false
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
			p.color = textColor(c.val())
		case "highlight":
			p.highlight, highlighted = background(highlightColors[c.val()]), true
		case "shd":
			shade = c.attr("fill")
		case "vertAlign":
			p.vertical = c.val()
		case "smallCaps", "outline", "shadow", "emboss", "imprint":
			p.effects = p.effects || c.toggle() == on
		}
	}
	if shade != "" && !highlighted {
		p.highlight = background(shade)
	}
}

func channels(v string) (low, high int, ok bool) {
	n, err := strconv.ParseUint(v, 16, 24)
	if len(v) != 6 || err != nil {
		return 0, 0, false
	}
	r, g, b := int(n>>16), int(n>>8&0xff), int(n&0xff)
	return min(r, g, b), max(r, g, b), true
}

func textColor(v string) string {
	low, high, ok := channels(v)
	if !ok || high <= darkest && high-low <= greySpread {
		return ""
	}
	return "#" + strings.ToLower(v)
}

func background(v string) string {
	low, _, ok := channels(v)
	if !ok || low >= lightest {
		return ""
	}
	return "#" + strings.ToLower(v)
}

var highlightColors = map[string]string{
	"yellow": "ffff00", "green": "00ff00", "cyan": "00ffff", "magenta": "ff00ff", "blue": "0000ff", "red": "ff0000",
	"darkBlue": "000080", "darkCyan": "008080", "darkGreen": "008000", "darkMagenta": "800080", "darkRed": "800000", "darkYellow": "808000",
	"darkGray": "808080", "lightGray": "c0c0c0", "black": "000000", "white": "ffffff",
}

var linkColors = namesOf("#0563c1", "#0000ff", "#1155cc", "#0000ee", "#467886", "#954f72", "#000080")

var wordAlignments = map[string]string{
	"center": "center", "right": "right", "end": "right", "both": "justify", "distribute": "justify", "left": "", "start": "",
}

func applyParagraph(p *paragraphProps, n *node) {
	if n == nil {
		return
	}
	if align, ok := wordAlignments[n.childVal("jc")]; ok {
		p.align = align
	}
	applyIndent(p, n)
	if num := n.child("numPr"); num != nil {
		if id := num.childVal("numId"); id != "" {
			p.numID = id
		}
		if level, ok := num.child("ilvl").number("val"); ok {
			p.level = int(min(max(level, 0), maxListLevel-1))
		}
	}
	if v, ok := n.child("outlineLvl").number("val"); ok {
		p.outline = int(min(max(v, 0), maxListLevel)) + 1
	}
	if borders := n.child("pBdr"); borders != nil {
		p.borders = borders
	}
}

func applyIndent(p *paragraphProps, n *node) {
	for _, name := range []string{"left", "start"} {
		if v, ok := n.child("ind").number(name); ok {
			p.left = v
		}
	}
}

func (p *paragraphProps) bordered() bool {
	for _, side := range p.borders.childrenOrNone() {
		if kind := side.val(); kind != "" && kind != "nil" && kind != "none" {
			return true
		}
	}
	return false
}

func (p *paragraphProps) ruled() bool {
	line := &node{name: "pBdr"}
	for _, side := range p.borders.childrenOrNone() {
		if side.name == "top" || side.name == "bottom" {
			line.children = append(line.children, side)
		}
	}
	return (&paragraphProps{borders: line}).bordered()
}

type resolved struct {
	paragraphProps
	run     runProps
	role    role
	heading int
}

func (im *importer) resolve(pPr *node, layers []*node) resolved {
	s := im.styles
	chain := s.chain(pPr.childVal("pStyle"))
	if len(chain) == 0 {
		chain = s.chain(s.defaultParagraph)
	}
	var out resolved
	for i := range chain {
		name := strings.ToLower(chain[i].name)
		if level := headingLevel(name); level > 0 {
			out.role, out.heading = roleHeading, level
		} else if as, known := paragraphRoles[strings.TrimSuffix(name, " char")]; known {
			out.role = as
		}
	}
	applyRun(&out.run, s.defaultRun)
	applyParagraph(&out.paragraphProps, s.defaultPara)
	for _, layer := range layers {
		applyRun(&out.run, layer.child("rPr"))
		applyParagraph(&out.paragraphProps, layer.child("pPr"))
	}
	for i := range chain {
		applyRun(&out.run, chain[i].run)
		applyParagraph(&out.paragraphProps, chain[i].paragraph)
	}
	direct := out.paragraphProps
	applyParagraph(&direct, pPr)
	if l, ok := im.numbering.level(direct.numID, direct.level); ok && l.paragraph != nil {
		applyIndent(&out.paragraphProps, l.paragraph)
	}
	applyParagraph(&out.paragraphProps, pPr)
	if out.role == rolePlain && out.outline > 0 && out.outline <= maxHeadingLevel {
		out.role, out.heading = roleHeading, out.outline
	}
	if out.role != rolePlain {
		out.run = runProps{hidden: out.run.hidden, caps: out.run.caps}
	}
	return out
}
