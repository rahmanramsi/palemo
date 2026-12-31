package richdoc

import (
	"strings"
	"unicode"
)

const (
	strayText        = "#text"
	unreadableSymbol = "\u25a1"
	zeroWidth        = "\u200b"
)

var (
	silentNodes = namesOf("rPr", "pPr", "sectPr", "tblPr", "tblPrEx", "tblGrid", "trPr", "tcPr", "sdtPr", "sdtEndPr", "smartTagPr", "customXmlPr",
		"fldChar", "fldData", "ffData", "instrText", "delText", "delInstrText", "OLEObject", "ClientData", "positionH", "positionV", "sizeRelH", "sizeRelV")
	inlineNodes = namesOf("r", "hyperlink", "ins", "moveTo", "del", "moveFrom", "smartTag", "customXml", "dir", "bdo", "sdt", "fldSimple",
		"commentRangeStart", "commentRangeEnd", "oMath", "oMathPara")
	runNodes = namesOf("t", "tab", "ptab", "br", "cr", "noBreakHyphen", "sym", "drawing", "pict", "object", "ruby", "AlternateContent",
		"footnoteReference", "endnoteReference", "commentReference", "instrText", "fldChar", "pgNum")
	writtenNodes = namesOf("p", "r", "t")
	blockNodes   = namesOf("p", "tbl", "tr", "tc", "txbxContent", "sdtContent")
	contentNodes = namesOf("sym", "drawing", "pict", "object", "footnoteReference", "endnoteReference", "fldChar", "instrText", "pgNum", "noBreakHyphen")
)

func (n *node) isText() bool { return n.name == "t" || n.name == strayText }

func (n *node) take() string {
	n.done = true
	return n.text
}

func isRemoved(n *node) bool { return n.name == "del" || n.name == "moveFrom" }

func isNoteReference(n *node) bool {
	return n.name == "footnoteReference" || n.name == "endnoteReference"
}

func isBlankText(s string) bool {
	return strings.IndexFunc(s, func(r rune) bool {
		return !unicode.IsSpace(r) && !unicode.IsControl(r) && r != '\u200b' && r != '\ufeff'
	}) < 0
}

func (n *node) carries() bool {
	if contentNodes[n.name] || n.isText() && !isBlankText(n.text) {
		return true
	}
	for _, c := range n.children {
		if c.carries() {
			return true
		}
	}
	return false
}

func (n *node) spoken() string {
	var out strings.Builder
	n.speak(&out)
	return out.String()
}

func (n *node) speak(out *strings.Builder) {
	switch {
	case n == nil, isRemoved(n):
		return
	case n.name == "AlternateContent":
		before := out.Len()
		for _, c := range n.children {
			if c.speak(out); out.Len() > before {
				return
			}
		}
		return
	case isNoteReference(n):
		out.WriteString(zeroWidth)
	case n.name == "noBreakHyphen":
		out.WriteString("\u2011")
	case n.name == "sym":
		s, _ := symbolText(n)
		out.WriteString(s)
	case n.isText():
		for word := range strings.FieldsSeq(n.text) {
			out.WriteString(word)
		}
	}
	for _, c := range n.children {
		c.speak(out)
	}
}

func branch(n *node) *node {
	var picked *node
	if n.done {
		for _, c := range n.children {
			if !c.done {
				return c
			}
		}
		return nil
	}
	n.done = true
	choice, fallback, words := n.child("Choice"), n.child("Fallback"), ""
	for _, c := range n.children {
		if words = c.spoken(); words != "" {
			picked = c
			break
		}
	}
	switch {
	case words != "" && (fallback == nil || fallback.spoken() != words):
	case words != "":
		picked = fallback
	case fallback == nil || choice.find("pic") != nil && choice.find("txbxContent") == nil:
		picked = choice
	default:
		picked = fallback
	}
	for _, c := range n.children {
		c.done = c != picked
	}
	return picked
}

func (im *importer) loseUnknown() {
	if im.strange == 0 {
		im.lose(LossUnknownMarkup)
	}
}

func (im *importer) omit(kind, text string) {
	if isBlankText(text) {
		return
	}
	im.lose(kind)
	im.out.Omitted.Text.Add(im.region, text, 1)
}

func (im *importer) omitTree(kind string, n *node) {
	im.omit(kind, n.spoken())
	im.skipNotes(n)
	n.done = true
}

func (im *importer) skipNotes(n *node) {
	if isRemoved(n) {
		return
	}
	if isNoteReference(n) && im.inMain {
		im.skippedNotes[noteKey(n)]++
	}
	for _, c := range n.children {
		im.skipNotes(c)
	}
}

func (w *runWriter) unknown(n *node, p runProps) {
	im := w.b.im
	if silentNodes[n.name] {
		return
	}
	if !n.carries() {
		w.marksOnly(n)
		return
	}
	im.loseUnknown()
	im.strange++
	w.dispatch(n, p)
	im.strange--
}

func (w *runWriter) dispatch(n *node, p runProps) {
	switch {
	case inlineNodes[n.name]:
		w.inline([]*node{n}, p)
	case runNodes[n.name]:
		w.runChild(n, p)
	case blockNodes[n.name]:
		first := len(w.line) == 0 && w.pending.Len() == 0
		w.flat([]*node{n}, p, &first)
	case n.name == strayText:
		w.text(n.take(), p)
		for _, c := range n.children {
			w.dispatch(c, p)
		}
	case silentNodes[n.name]:
	default:
		for _, c := range n.children {
			w.dispatch(c, p)
		}
	}
}

func (w *runWriter) flat(nodes []*node, p runProps, first *bool) {
	for _, n := range nodes {
		switch {
		case n.name == "p":
			if !*first {
				w.lineBreak(p)
			}
			*first = false
			w.inline(n.children, p)
		case n.name == "AlternateContent":
			w.flat(branch(n).childrenOrNone(), p, first)
		case isRemoved(n):
			w.removed(n)
		case blockNodes[n.name], n.name == "sdt", n.name == "ins", n.name == "moveTo", n.name == "customXml", n.name == "smartTag":
			w.flat(n.children, p, first)
		default:
			w.unknown(n, p)
		}
	}
}

func (w *runWriter) removed(n *node) {
	w.b.im.lose(LossTrackedChanges)
	w.marksOnly(n)
	n.done = true
}

func (w *runWriter) ruby(n *node, p runProps) {
	w.b.im.loseUnknown()
	w.b.im.strange++
	defer func() { w.b.im.strange-- }()
	guide := n.child("rt")
	for _, c := range n.children {
		if c != guide {
			w.dispatch(c, p)
		}
	}
	if guide != nil && !isBlankText(guide.spoken()) {
		w.text(" (", p)
		w.dispatch(guide, p)
		w.text(")", p)
	}
}

func (w *runWriter) restore(held []heldText) {
	counted := false
	for _, h := range held {
		if !counted && !isBlankText(h.text) {
			counted = true
			w.b.im.loseUnknown()
		}
		w.text(h.text, h.props)
	}
}

func (b *builder) blockAndRest(n *node) {
	b.block(n)
	b.started = append(b.started, n)
	if len(b.carried) == 0 {
		b.rest()
	}
}

func (b *builder) rest() {
	var rest strings.Builder
	for _, n := range b.started {
		b.im.unread(n, &rest)
	}
	clear(b.started)
	b.started = b.started[:0]
	if text := rest.String(); !isBlankText(text) {
		b.im.lose(LossUnknownMarkup)
		b.paragraph(&node{name: "p", children: []*node{{name: "r", children: []*node{{name: "t", text: text}}}}})
	}
}

func (im *importer) unread(n *node, out *strings.Builder) {
	switch {
	case isRemoved(n):
		if !n.done && n.carries() {
			im.lose(LossTrackedChanges)
		}
		return
	case n.name == "AlternateContent":
		if c := branch(n); c != nil {
			im.unread(c, out)
		}
		return
	case n.isText():
		if !n.done {
			out.WriteString(n.take())
		}
	case n.name == "drawing", n.name == "pict", n.name == "object":
		if !n.done {
			im.lose(LossDrawing)
		}
	case n.done:
		return
	case isNoteReference(n):
		im.skipNotes(n)
	case n.name == "sym", n.name == "noBreakHyphen":
		n.speak(out)
	}
	for _, c := range n.children {
		im.unread(c, out)
	}
}

func (b *builder) unknown(n *node) {
	im := b.im
	switch {
	case silentNodes[n.name]:
		return
	case !n.carries():
		for _, c := range n.children {
			if isRangeMark(c) {
				im.comments.mark(c)
			}
		}
		return
	}
	im.loseUnknown()
	im.strange++
	defer func() { im.strange-- }()
	if n.name == "p" || n.name == "tbl" {
		b.block(n)
		return
	}
	if n.find("p") == nil && n.find("tbl") == nil {
		b.paragraph(&node{name: "p", children: []*node{n}})
		return
	}
	for _, c := range n.children {
		b.block(c)
	}
}

type heldText struct {
	text  string
	props runProps
	stray bool
}

func (w *runWriter) hold(text string, p runProps) bool {
	fields := w.b.im.fields
	for i, f := range fields {
		if !f.inResult {
			f.held = append(f.held, heldText{text, p, i == len(fields)-1})
			return true
		}
	}
	return false
}

func (f *field) release(closed bool) []heldText {
	var out []heldText
	for _, h := range f.held {
		if !closed || h.stray {
			out = append(out, h)
		}
	}
	f.held = nil
	return out
}

func (w *runWriter) dropUnfinishedFields() {
	im := w.b.im
	im.unopened = 0
	open := im.fields
	im.fields = nil
	var held []heldText
	for _, f := range open {
		held = append(held, f.release(f.inResult)...)
		if f.inResult {
			im.fields = append(im.fields, f)
		}
	}
	w.restore(held)
}
