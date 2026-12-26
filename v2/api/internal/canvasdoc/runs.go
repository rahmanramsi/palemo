package canvasdoc

import (
	"math"
	"slices"
	"strconv"
	"strings"

	"github.com/palemo/palemo/v2/api/internal/docx"
)

const (
	maxMergedBytes = 100_000
	linkColor      = "#0563C1"

	unreadableSymbol = "\u25a1"
)

type runKey struct {
	props    runProps
	revision int
	href     string
}

type runWriter struct {
	b          *builder
	base       runProps
	out        []Element
	pending    strings.Builder
	key        runKey
	groups     []string
	href       string
	markGroups []string
}

func (w *runWriter) inline(nodes []*node, base runProps) {
	im := w.b.im
	for _, n := range nodes {
		switch n.name {
		case "r":
			w.run(n, base)
		case "hyperlink":
			w.hyperlink(n, base)
		case "ins", "moveTo":
			im.lose(LossTrackedChanges)
			w.inline(n.children, base)
		case "del", "moveFrom":
			w.removed(n)
		case "smartTag", "customXml", "dir", "bdo":
			w.inline(n.children, base)
		case "sdt":
			for _, c := range n.children {
				if c.name == "sdtContent" {
					w.inline(c.children, base)
					continue
				}
				w.unknown(c, base)
			}
		case "fldSimple":
			f := &field{inResult: true}
			f.instruction.WriteString(n.attr("instr"))
			w.startResult(f)
			im.fields = append(im.fields, f)
			w.inline(n.children, base)
			w.endField(base)
		case "commentRangeStart", "commentRangeEnd":
			im.comments.mark(n)
		case "oMath", "oMathPara":
			im.lose(LossEquation)
			w.text(equationText(n), base)
		case "AlternateContent":
			for _, c := range branch(n).childrenOrNone() {
				w.dispatch(c, base)
			}
		default:
			w.unknown(n, base)
		}
	}
}

func (w *runWriter) marksOnly(n *node) {
	for _, c := range n.children {
		switch {
		case isRangeMark(c):
			w.b.im.comments.mark(c)
		case c.name == "commentReference":
			w.commentReference(c.attr("id"))
		default:
			w.marksOnly(c)
		}
	}
}

func equationText(n *node) string {
	var out strings.Builder
	var walk func(*node)
	walk = func(n *node) {
		if isRemoved(n) {
			return
		}
		if n.isText() {
			out.WriteString(n.take())
		}
		for _, c := range n.children {
			walk(c)
		}
	}
	walk(n)
	return out.String()
}

func (w *runWriter) commentReference(id string) {
	ranges := w.b.im.comments
	group := ranges.groupOf[id]
	if ranges.ignored || group == "" {
		return
	}
	ranges.change(id, false)
	if ranges.placed[group] {
		return
	}
	w.flush()
	for i := len(w.out) - 1; i >= 0; i-- {
		if e := &w.out[i]; e.Type == "" && e.PageNumberKind == "" && len(e.GroupIDs) < maxGroupIDs {
			e.GroupIDs = append(slices.Clone(e.GroupIDs), group)
			ranges.touch([]string{group}, e.Value)
			return
		}
	}
	if ranges.ranged[group] && len(w.markGroups) < maxGroupIDs && !slices.Contains(w.markGroups, group) {
		w.markGroups = append(w.markGroups, group)
		ranges.touch([]string{group}, "")
	}
}

func (w *runWriter) hyperlink(n *node, base runProps) {
	outer := w.href
	if rel, ok := w.b.part.rels[n.attr("id")]; ok && rel.External {
		href, safe := docx.SafeHref(rel.Target)
		if !safe {
			w.b.im.lose(LossUnsafeLink)
		}
		w.href = href
	} else {
		w.b.im.lose(LossInternalLink)
	}
	w.inline(n.children, base)
	w.href = outer
}

func (w *runWriter) target() string {
	if w.href != "" {
		return w.href
	}
	fields := w.b.im.fields
	for i := len(fields) - 1; i >= 0; i-- {
		if fields[i].href != "" {
			return fields[i].href
		}
	}
	return ""
}

func shownProps(p runProps, linked bool) runProps {
	if p.bold != on {
		p.bold = off
	}
	if p.italic != on {
		p.italic = unset
	}
	if p.strike != on {
		p.strike = unset
	}
	if linked {
		if p.color == linkColor {
			p.color = ""
		}
		if p.underline == on {
			p.underline = unset
		}
	} else if p.underline != on {
		p.underline = unset
	}
	if p.vertical != "superscript" && p.vertical != "subscript" {
		p.vertical = ""
	}
	p.caps, p.hidden, p.effects = unset, unset, false
	return p
}

func (w *runWriter) element(p runProps, linked bool) Element {
	p = shownProps(p, linked)
	e := Element{Font: p.font, Size: p.size, Color: p.color, Highlight: p.highlight, Bold: new(p.bold == on), Italic: p.italic == on, Strikeout: p.strike == on}
	switch p.underline {
	case on:
		e.Underline = new(true)
	case off:
		e.Underline = new(false)
	}
	e.Type = p.vertical
	e.GroupIDs = w.b.im.comments.groups
	return e
}

func (w *runWriter) flush() {
	if w.pending.Len() == 0 {
		return
	}
	e := w.element(w.key.props, w.key.href != "")
	e.Value, e.URL, e.GroupIDs = w.pending.String(), w.key.href, w.groups
	w.pending.Reset()
	w.append(e)
}

func (w *runWriter) append(e Element) {
	w.b.im.count(1)
	w.out = append(w.out, e)
}

func plainText(s string) string {
	return strings.Map(func(r rune) rune {
		if r == '\n' || r == '\r' || r == '\t' {
			return ' '
		}
		if r < ' ' || r == '\u200b' {
			return -1
		}
		return r
	}, s)
}

func (w *runWriter) text(s string, p runProps) {
	im := w.b.im
	s = plainText(s)
	if s == "" {
		return
	}
	if w.hold(s, p) {
		if p.hidden != on {
			w.suppressed(p)
		}
		return
	}
	if p.hidden == on {
		im.omit(LossHiddenText, s)
		return
	}
	if p.effects {
		im.lose(LossTextEffect)
	}
	if p.caps == on {
		s = strings.ToUpper(s)
	}
	href := w.target()
	if href != "" && (p.vertical == "superscript" || p.vertical == "subscript") {
		im.lose(LossLinkContent)
		p.vertical = ""
	}
	for len(s) > 0 {
		part := s
		if len(part) > maxMergedBytes {
			part = strings.ToValidUTF8(part[:maxMergedBytes], "")
			if len(part) == 0 {
				return
			}
		}
		s = s[len(part):]
		key := runKey{shownProps(p, href != ""), im.comments.revision, href}
		if key != w.key || w.pending.Len() > maxMergedBytes {
			w.flush()
			w.key, w.groups = key, im.comments.groups
		}
		w.pending.WriteString(part)
		im.comments.touch(w.groups, part)
	}
}

func groupLinks(list []Element) []Element {
	out := make([]Element, 0, len(list))
	for _, e := range list {
		if e.URL == "" {
			out = append(out, e)
			continue
		}
		href := e.URL
		e.URL = ""
		if last := len(out) - 1; last >= 0 && out[last].Type == TypeHyperlink && out[last].URL == href {
			out[last].ValueList = append(out[last].ValueList, e)
			continue
		}
		out = append(out, Element{Type: TypeHyperlink, URL: href, ValueList: []Element{e}})
	}
	return out
}

func (w *runWriter) suppressed(p runProps) bool {
	for _, f := range w.b.im.fields {
		if !f.inResult {
			return true
		}
		if kind, format := pageField(f.instruction.String()); kind != "" {
			if !f.emitted {
				f.emitted = true
				w.pageNumber(kind, format, p)
			}
			return true
		}
	}
	return false
}

func pageField(instruction string) (kind, format string) {
	words := strings.Fields(instruction)
	if len(words) == 0 {
		return "", ""
	}
	switch strings.ToUpper(words[0]) {
	case "PAGE":
		kind = "pageNo"
	case "NUMPAGES", "SECTIONPAGES":
		kind = "pageCount"
	default:
		return "", ""
	}
	switch {
	case slices.Contains(words, "ROMAN"):
		format = "roman-upper"
	case slices.Contains(words, "roman"):
		format = "roman-lower"
	}
	return kind, format
}

func (w *runWriter) pageNumber(kind, format string, p runProps) {
	w.flush()
	e := w.element(p, false)
	e.Value, e.PageNumberKind, e.PageNumberFormat = "1", kind, format
	w.append(e)
}

func (w *runWriter) special(kind, value string, p runProps) {
	if p.hidden == on || w.suppressed(p) {
		return
	}
	w.flush()
	p.vertical = ""
	e := w.element(p, false)
	e.Type, e.Value = kind, value
	w.b.im.comments.touch(e.GroupIDs, " ")
	w.append(e)
}

func (w *runWriter) run(n *node, base runProps) {
	s := w.b.im.styles
	p := base
	rPr := n.child("rPr")
	if id := rPr.childVal("rStyle"); id != "" {
		for _, st := range s.chain(id) {
			s.applyRun(&p, st.run)
		}
	}
	s.applyRun(&p, rPr)
	for _, c := range n.children {
		w.runChild(c, p)
	}
}

func (w *runWriter) runChild(c *node, p runProps) {
	im := w.b.im
	if contentNodes[c.name] {
		c.done = true
	}
	switch c.name {
	case "t":
		w.text(c.take(), p)
		if len(c.children) > 0 {
			w.unknown(&node{name: strayText, children: c.children}, p)
		}
	case "tab", "ptab":
		w.special(TypeTab, "", p)
	case "br", "cr":
		switch c.attr("type") {
		case "page":
			w.flush()
			w.append(Element{Type: TypePageBreak, Value: "\n", Font: p.font})
		case "column":
			im.lose(LossColumns)
		default:
			w.special(TypeLineBreak, "\n", p)
		}
	case "ruby":
		w.ruby(c, p)
	case "pgNum":
		if p.hidden != on && !w.suppressed(p) {
			w.pageNumber("pageNo", "", p)
		}
	case "dayShort", "dayLong", "monthShort", "monthLong", "yearShort", "yearLong":
		im.lose(LossUnreadPart)
	case "contentPart":
		im.lose(LossDrawing)
	case "noBreakHyphen":
		w.text("\u2011", p)
	case "sym":
		w.symbol(c, p)
	case "drawing":
		w.drawing(c, p)
	case "pict", "object":
		w.legacyPicture(c, p)
	case "AlternateContent":
		w.alternate(c, p)
	case "footnoteReference", "endnoteReference":
		w.noteReference(c, p)
	case "commentReference":
		w.commentReference(c.attr("id"))
	case "instrText":
		if n := len(im.fields); n > 0 && im.unopened == 0 && !im.fields[n-1].inResult {
			im.fields[n-1].instruction.WriteString(c.text)
		}
	case "fldChar":
		w.fieldChar(c.attr("fldCharType"), p)
	default:
		w.unknown(c, p)
	}
}

func (w *runWriter) noteReference(c *node, p runProps) {
	kind := strings.TrimSuffix(c.name, "Reference")
	id, ok := w.b.im.noteReference(kind, c.attr("id"))
	if !ok {
		w.b.im.lose(LossNote)
		return
	}
	w.flush()
	p.vertical = ""
	e := w.element(p, false)
	e.Type, e.Value, e.NoteID, e.NoteType = TypeNoteRef, "1", id, kind
	w.b.im.comments.touch(e.GroupIDs, "")
	w.append(e)
}

func (w *runWriter) symbol(c *node, p runProps) {
	s, ok := symbolText(c)
	if !ok {
		w.b.im.loseUnknown()
	}
	w.text(s, p)
}

func symbolText(c *node) (string, bool) {
	code, err := strconv.ParseUint(c.attr("char"), 16, 21)
	if err != nil {
		return unreadableSymbol, false
	}
	s := string(rune(code)) //nolint:gosec
	if glyph, ok := bulletGlyphs[s]; ok {
		s = glyph
	} else if code >= 0xF000 && code <= 0xF0FF {
		s = "•"
	}
	return s, true
}

func (w *runWriter) startResult(f *field) {
	f.inResult = true
	instruction := f.instruction.String()
	if words := strings.Fields(instruction); len(words) == 0 || !strings.EqualFold(words[0], "HYPERLINK") {
		return
	}
	f.href = docx.FieldHref(instruction)
	switch {
	case f.href != "":
	case strings.Contains(strings.ToLower(instruction), `\l`):
		w.b.im.lose(LossInternalLink)
	default:
		w.b.im.lose(LossUnsafeLink)
	}
}

func (w *runWriter) fieldChar(kind string, p runProps) {
	im := w.b.im
	switch kind {
	case "begin":
		if len(im.fields) == maxFieldNest {
			im.unopened++
			return
		}
		im.fields = append(im.fields, &field{})
	case "separate":
		if n := len(im.fields); n > 0 && im.unopened == 0 && !im.fields[n-1].inResult {
			w.startResult(im.fields[n-1])
		}
	case "end":
		if im.unopened > 0 {
			im.unopened--
			return
		}
		w.endField(p)
	}
}

func (w *runWriter) endField(p runProps) {
	im := w.b.im
	if len(im.fields) == 0 {
		return
	}
	f := im.fields[len(im.fields)-1]
	im.fields = im.fields[:len(im.fields)-1]
	defer w.restore(f.release(true))
	instruction := f.instruction.String()
	if kind, format := pageField(instruction); kind != "" {
		if !f.emitted && !w.suppressed(p) {
			w.pageNumber(kind, format, p)
		}
		return
	}
	if words := strings.Fields(instruction); len(words) > 0 && !strings.EqualFold(words[0], "HYPERLINK") {
		im.lose(LossField)
	}
}

func (w *runWriter) alternate(n *node, p runProps) {
	for _, c := range branch(n).childrenOrNone() {
		w.dispatch(c, p)
	}
}

func (w *runWriter) textBoxes(n *node) bool {
	var boxes []*node
	pictures := 0
	var collect func(n *node)
	collect = func(n *node) {
		for _, c := range n.childrenOrNone() {
			switch c.name {
			case "txbxContent":
				boxes = append(boxes, c)
			case "AlternateContent":
				collect(branch(c))
			case "del", "moveFrom":
			default:
				if c.name == "blip" || c.name == "imagedata" {
					pictures++
				}
				collect(c)
			}
		}
	}
	collect(n)
	if pictures > 1 || pictures > 0 && len(boxes) > 0 {
		w.b.im.lose(LossDrawing)
	}
	first := true
	for _, box := range boxes {
		w.b.im.lose(LossTextBox)
		w.flat(box.children, w.base, &first)
	}
	return len(boxes) > 0
}

func (w *runWriter) legacyPicture(n *node, p runProps) {
	if w.textBoxes(n) {
		return
	}
	data := n.find("imagedata")
	rel, ok := w.b.part.rels[data.attr("id")]
	if !ok {
		w.b.im.lose(LossDrawing)
		return
	}
	width, height := cssSize(n.find("shape").attr("style"))
	w.image(rel, width, height, "", nil, p)
}

func cssSize(style string) (float64, float64) {
	var width, height float64
	for part := range strings.SplitSeq(style, ";") {
		name, value, _ := strings.Cut(strings.TrimSpace(part), ":")
		points, err := strconv.ParseFloat(strings.TrimSuffix(value, "pt"), 64)
		if err != nil || math.IsNaN(points) {
			continue
		}
		switch name {
		case "width":
			width = round(points * pixelsPerPoint)
		case "height":
			height = round(points * pixelsPerPoint)
		}
	}
	return width, height
}

func hasImageEffect(frame *node) bool {
	for _, side := range []string{"l", "t", "r", "b"} {
		if v, _ := frame.find("srcRect").number(side); v != 0 {
			return true
		}
	}
	xfrm := frame.find("xfrm")
	rotation, _ := xfrm.number("rot")
	return rotation != 0 || isOn(xfrm.attr("flipH")) || isOn(xfrm.attr("flipV"))
}

func (w *runWriter) drawing(n *node, p runProps) {
	im := w.b.im
	frame := n.child("inline")
	anchor := n.child("anchor")
	if frame == nil {
		frame = anchor
	}
	if w.textBoxes(n) {
		return
	}
	blip := frame.find("blip")
	if blip == nil {
		im.lose(LossDrawing)
		return
	}
	rel, ok := w.b.part.rels[blip.attr("embed")]
	if !ok {
		im.lose(LossRemoteImage)
		return
	}
	if hasImageEffect(frame) {
		im.lose(LossImageEffect)
	}
	extent := frame.child("extent")
	cx, _ := extent.number("cx")
	cy, _ := extent.number("cy")
	w.image(rel, round(cx/emuPerPixel), round(cy/emuPerPixel), frame.child("docPr").attr("descr"), anchor, p)
}

func (w *runWriter) image(rel docx.Relationship, width, height float64, alt string, anchor *node, p runProps) {
	im := w.b.im
	if p.hidden == on {
		im.lose(LossHiddenText)
		return
	}
	if w.suppressed(p) {
		return
	}
	if rel.External {
		im.lose(LossRemoteImage)
		return
	}
	name, ok := im.picture(rel.Target)
	if !ok {
		im.lose(LossImageFormat)
		return
	}
	if width <= 0 || height <= 0 {
		width, height = 200, 200
	}
	if im.innerPx > 0 && width > im.innerPx && anchor == nil {
		height, width = round(height*im.innerPx/width), im.innerPx
	}
	w.flush()
	if w.target() != "" {
		im.lose(LossLinkContent)
	}
	e := Element{Type: TypeImage, Value: name, Width: clamp(width, 1, maxPixels), Height: clamp(height, 1, maxPixels), Font: p.font, Size: p.size,
		GroupIDs: im.comments.groups}
	im.comments.touch(e.GroupIDs, "")
	if alt = strings.TrimSpace(plainText(alt)); alt != "" {
		e.Extension = &Extension{Alt: truncate(alt, maxAltRunes)}
	}
	if anchor != nil {
		e.ImgDisplay, e.ImgFloatPosition = floating(anchor)
	}
	w.append(e)
}

func anchorName(s string) string {
	if anchorNames[s] {
		return s
	}
	return ""
}

func floating(anchor *node) (string, *FloatPosition) {
	if anchor.child("wrapTopAndBottom") != nil {
		return "block", nil
	}
	pos := &FloatPosition{RelativeFromX: anchorName(anchor.child("positionH").attr("relativeFrom")),
		RelativeFromY: anchorName(anchor.child("positionV").attr("relativeFrom"))}
	pos.AlignX = anchorName(textOf(anchor.path("positionH", "align")))
	pos.AlignY = anchorName(textOf(anchor.path("positionV", "align")))
	if v, ok := parseText(anchor.path("positionH", "posOffset")); ok && pos.AlignX == "" {
		pos.AnchorOffsetX, pos.X = &v, v
	}
	if v, ok := parseText(anchor.path("positionV", "posOffset")); ok && pos.AlignY == "" {
		pos.AnchorOffsetY, pos.Y = &v, v
	}
	for name, target := range map[string]*float64{"distT": &pos.DistTop, "distR": &pos.DistRight, "distB": &pos.DistBottom, "distL": &pos.DistLeft} {
		if v, ok := anchor.number(name); ok {
			*target = clamp(round(v/emuPerPixel), 0, maxPixels)
		}
	}
	for _, wrap := range []string{"wrapSquare", "wrapTight", "wrapThrough"} {
		if n := anchor.child(wrap); n != nil {
			pos.WrapType, pos.WrapText = "wrapSquare", cmpOr(anchorName(n.attr("wrapText")), "bothSides")
			return "surround", pos
		}
	}
	if isOn(anchor.attr("behindDoc")) {
		return "float-bottom", pos
	}
	return "float-top", pos
}

func textOf(n *node) string {
	if n == nil {
		return ""
	}
	return strings.TrimSpace(n.text)
}

func parseText(n *node) (float64, bool) {
	v, err := strconv.ParseFloat(textOf(n), 64)
	if err != nil || math.IsNaN(v) {
		return 0, false
	}
	return clamp(round(v/emuPerPixel), -maxPixels, maxPixels), true
}
