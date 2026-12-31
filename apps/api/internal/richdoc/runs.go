package richdoc

import (
	"math"
	"slices"
	"strconv"
	"strings"

	"github.com/palemo/palemo/api/internal/docx"
)

const (
	maxFieldNest = 64
	noteLabel    = "superscript"
)

type field struct {
	instruction strings.Builder
	inResult    bool
	href        string
	held        []heldText
}

type runKey struct {
	props    runProps
	revision int
	href     string
}

type piece struct {
	line  []Node
	block *Node
}

type deferred struct {
	block *Node
	box   *node
}

type runWriter struct {
	b       *builder
	base    runProps
	pieces  []piece
	line    []Node
	divided bool
	after   []deferred
	pending strings.Builder
	key     runKey
	groups  []string
	href    string
}

var bulletGlyphs = map[string]string{
	"\uf0b7": "•", "\uf0a7": "▪", "\uf0d8": "➢", "\uf0fc": "✓", "\uf076": "❖", "\uf0a8": "☐",
}

func truncate(s string, runes int) string {
	if len(s) <= runes {
		return s
	}
	seen := 0
	for i := range s {
		if seen == runes {
			return s[:i]
		}
		seen++
	}
	return s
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
	if group == "" {
		return
	}
	ranges.change(id, false)
	if ranges.placed[group] {
		return
	}
	w.flush()
	for i := len(w.line) - 1; i >= 0; i-- {
		if n := &w.line[i]; n.Type == TypeText {
			n.Marks = append(slices.Clone(n.Marks), Mark{MarkComment, group})
			ranges.placed[group] = true
			return
		}
	}
}

func (w *runWriter) hyperlink(n *node, base runProps) {
	im, outer := w.b.im, w.href
	if rel, ok := w.b.rels[n.attr("id")]; ok && rel.External {
		target := rel.Target
		if anchor := n.attr("anchor"); anchor != "" && !strings.Contains(target, "#") {
			target += "#" + anchor
		}
		href, safe := wordHref(target)
		if !safe {
			im.lose(LossUnsafeLink)
		}
		w.href = href
	} else if len(im.fields) == 0 {
		im.lose(LossInternalLink)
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
	for _, t := range []*toggle{&p.bold, &p.italic, &p.strike, &p.underline} {
		if *t != on {
			*t = unset
		}
	}
	if linked {
		if linkColors[p.color] {
			p.color = ""
		}
		if !p.link {
			p.underline = unset
		}
	}
	if p.vertical != "superscript" && p.vertical != "subscript" {
		p.vertical = ""
	}
	p.caps, p.hidden, p.effects, p.link = unset, unset, false, false
	return p
}

func (k *runKey) marks(groups []string) []Mark {
	var out []Mark
	for _, m := range []struct {
		set  bool
		mark Mark
	}{
		{k.props.bold == on, Mark{Type: MarkBold}}, {k.props.italic == on, Mark{Type: MarkItalic}}, {k.props.underline == on, Mark{Type: MarkUnderline}},
		{k.props.strike == on, Mark{Type: MarkStrike}}, {k.props.code, Mark{Type: MarkCode}}, {k.props.vertical == "subscript", Mark{Type: MarkSubscript}},
		{k.props.vertical == "superscript", Mark{Type: MarkSuperscript}}, {k.href != "", Mark{MarkLink, k.href}},
		{k.props.color != "", Mark{MarkTextColor, k.props.color}}, {k.props.highlight != "", Mark{MarkHighlight, k.props.highlight}},
	} {
		if m.set {
			out = append(out, m.mark)
		}
	}
	for _, g := range groups {
		out = append(out, Mark{MarkComment, g})
	}
	return out
}

func (w *runWriter) flush() {
	if w.pending.Len() == 0 {
		return
	}
	marks := w.key.marks(w.groups)
	text := w.pending.String()
	w.pending.Reset()
	if last := len(w.line) - 1; last >= 0 && w.line[last].Type == TypeText && slices.Equal(w.line[last].Marks, marks) {
		w.line[last].Text += text
		return
	}
	w.b.im.count(1)
	w.line = append(w.line, Node{Type: TypeText, Text: text, Marks: marks})
}

func plainText(s string) string {
	return strings.Map(func(r rune) rune {
		if r == '\n' || r == '\r' {
			return ' '
		}
		if r != '\t' && (r < ' ' || r == 0x7f) {
			return -1
		}
		return r
	}, s)
}

func (w *runWriter) text(s string, p runProps) {
	im := w.b.im
	s = plainText(s)
	if s == "" || w.hold(s, p) || im.probing && w.inPageNumber() {
		return
	}
	if p.hidden == on {
		im.omit(LossHiddenText, s)
		return
	}
	if p.effects && !isBlankText(s) {
		im.lose(LossTextEffect)
	}
	if p.caps == on {
		s = strings.ToUpper(s)
	}
	href := w.target()
	if key := (runKey{shownProps(p, href != ""), im.comments.revision, href}); key != w.key || w.pending.Len() == 0 {
		w.flush()
		w.key, w.groups = key, im.comments.groups
	}
	w.pending.WriteString(s)
	for _, g := range w.groups {
		im.comments.placed[g] = true
	}
}

func (w *runWriter) inPageNumber() bool {
	return slices.ContainsFunc(w.b.im.fields, func(f *field) bool {
		words := strings.Fields(f.instruction.String())
		return len(words) > 0 && slices.Contains([]string{"PAGE", "NUMPAGES", "SECTIONPAGES"}, strings.ToUpper(words[0]))
	})
}

func (w *runWriter) inFieldCode() bool {
	return slices.ContainsFunc(w.b.im.fields, func(f *field) bool { return !f.inResult })
}

func (w *runWriter) lineBreak(p runProps) {
	if p.hidden == on || w.inFieldCode() {
		return
	}
	w.flush()
	w.b.im.count(1)
	w.line = append(w.line, Node{Type: TypeHardBreak})
}

func (w *runWriter) cut() {
	w.flush()
	w.divided = true
	if len(w.line) > 0 {
		w.pieces = append(w.pieces, piece{line: w.line})
		w.line = nil
	}
}

func isBlankLine(line []Node) bool {
	return !slices.ContainsFunc(line, func(n Node) bool { return !isBlankText(n.Text) })
}

func (w *runWriter) started() bool {
	w.flush()
	return !isBlankLine(w.line) || slices.ContainsFunc(w.pieces, func(p piece) bool { return !isBlankLine(p.line) })
}

func (w *runWriter) place(n Node, floating bool) {
	w.b.im.count(1)
	if floating && w.started() {
		w.after = append(w.after, deferred{block: &n})
		return
	}
	w.cut()
	w.pieces = append(w.pieces, piece{block: &n})
}

func (w *runWriter) run(n *node, base runProps) {
	p := base
	rPr := n.child("rPr")
	if id := rPr.childVal("rStyle"); id != "" {
		chain := w.b.im.styles.chain(id)
		as := rolePlain
		for i := range chain {
			if own := chain[i].characterRole(); own != rolePlain {
				as = own
			}
		}
		switch as {
		case roleCode:
			p.code = true
		case roleLink:
			p.link = true
		default:
			for i := range chain {
				applyRun(&p, chain[i].run)
			}
		}
	}
	applyRun(&p, rPr)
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
		w.text("\t", p)
	case "br", "cr":
		if kind := c.attr("type"); kind == "page" || kind == "column" {
			w.cut()
			return
		}
		w.lineBreak(p)
	case "ruby":
		w.ruby(c, p)
	case "dayShort", "dayLong", "monthShort", "monthLong", "yearShort", "yearLong":
		im.lose(LossUnreadPart)
	case "contentPart":
		im.lose(LossDrawing)
	case "noBreakHyphen":
		w.text("\u2011", p)
	case "sym":
		s, ok := symbolText(c)
		if !ok {
			im.loseUnknown()
		}
		w.text(s, p)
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
	im := w.b.im
	switch {
	case !im.inMain:
		im.lose(LossNote)
	case p.hidden == on, w.inFieldCode():
		im.lose(LossHiddenText)
		im.skipNotes(c)
	default:
		label := strconv.Itoa(im.noteNumber(c))
		im.out.Omitted.Text.Add(im.region, label, -1)
		p.vertical = noteLabel
		w.text(label, p)
	}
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
	f.href, _ = wordHref(docx.FieldHref(instruction))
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
	w.restore(f.release(true))
	words := strings.Fields(f.instruction.String())
	if f.inResult && len(im.fields) == 0 && len(words) > 0 && !strings.EqualFold(words[0], "HYPERLINK") {
		im.lose(LossField)
	}
}

func (w *runWriter) alternate(n *node, p runProps) {
	for _, c := range branch(n).childrenOrNone() {
		w.dispatch(c, p)
	}
}

type graphics struct {
	boxes    []*node
	pictures []*node
}

func (g *graphics) collect(n *node) {
	for _, c := range n.childrenOrNone() {
		switch c.name {
		case "txbxContent":
			g.boxes = append(g.boxes, c)
		case "AlternateContent":
			g.collect(branch(c))
		case "del", "moveFrom":
		case "pic":
			g.pictures = append(g.pictures, c)
		default:
			if c.name == "imagedata" || c.name == "blip" {
				g.pictures = append(g.pictures, c)
				continue
			}
			g.collect(c)
		}
	}
}

func (w *runWriter) textBoxes(boxes []*node) {
	for _, box := range boxes {
		w.b.im.lose(LossTextBox)
		w.after = append(w.after, deferred{box: box})
	}
}

func (w *runWriter) legacyPicture(n *node, p runProps) {
	if isOn(n.find("rect").attr("hr")) {
		w.place(Node{Type: TypeHorizontalRule}, false)
		return
	}
	var found graphics
	found.collect(n)
	w.textBoxes(found.boxes)
	if len(found.boxes) == 0 && len(found.pictures) != 1 || len(found.pictures) > 1 {
		w.b.im.lose(LossDrawing)
	}
	for _, data := range found.pictures {
		rel, ok := w.b.rels[data.attr("id")]
		if !ok {
			w.b.im.lose(LossRemoteImage)
			continue
		}
		width, height := cssSize(n.find("shape").attr("style"))
		w.image(rel, width, height, "", false, p)
	}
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
			width = points * pixelsPerPoint
		case "height":
			height = points * pixelsPerPoint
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
	frame, floating := n.child("inline"), false
	if frame == nil {
		frame, floating = n.child("anchor"), true
	}
	var found graphics
	found.collect(n)
	w.textBoxes(found.boxes)
	if len(found.boxes) == 0 && len(found.pictures) == 0 || len(found.pictures) > 1 {
		im.lose(LossDrawing)
	}
	for _, pic := range found.pictures {
		blip := pic
		if pic.name == "pic" {
			blip = pic.find("blip")
		}
		rel, ok := w.b.rels[blip.attr("embed")]
		if !ok {
			im.lose(LossRemoteImage)
			continue
		}
		size, effects := pic.find("ext"), pic
		if len(found.pictures)+len(found.boxes) == 1 {
			size, effects = frame.child("extent"), frame
		}
		if hasImageEffect(effects) {
			im.lose(LossImageEffect)
		}
		cx, _ := size.number("cx")
		cy, _ := size.number("cy")
		w.image(rel, cx/emuPerPixel, cy/emuPerPixel, frame.child("docPr").attr("descr"), floating, p)
	}
}

func shownPixels(v float64) int { return int(min(max(math.Round(v), 1), maxPicturePixel)) }

func (w *runWriter) image(rel docx.Relationship, width, height float64, alt string, floating bool, p runProps) {
	im := w.b.im
	switch {
	case p.hidden == on:
		im.lose(LossHiddenText)
		return
	case w.inFieldCode():
		im.lose(LossDrawing)
		return
	case rel.External:
		im.lose(LossRemoteImage)
		return
	}
	name, ok := im.picture(rel.Target)
	if !ok {
		im.lose(LossImageFormat)
		return
	}
	if w.target() != "" {
		im.lose(LossImageLink)
	}
	attrs := &Attrs{Name: name, Alt: truncate(strings.TrimSpace(strings.ReplaceAll(plainText(alt), "\t", " ")), maxAltRunes)}
	if width > 0 && height > 0 {
		attrs.Width, attrs.Height = shownPixels(width), shownPixels(height)
	}
	w.place(Node{Type: TypeImage, Attrs: attrs}, floating)
}
