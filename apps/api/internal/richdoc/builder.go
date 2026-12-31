package richdoc

import (
	"slices"
	"strconv"
	"strings"

	"github.com/palemo/palemo/api/internal/docx"
)

const quoteBookmark = "_palemo_q"

type builder struct {
	im      *importer
	rels    map[string]docx.Relationship
	flow    flow
	tables  bool
	header  bool
	held    bool
	carried []*node
	started []*node
}

func newBuilder(im *importer, rels map[string]docx.Relationship, depth int) *builder {
	return &builder{im: im, rels: rels, flow: newFlow(depth)}
}

func (b *builder) finish() []Node {
	b.releaseCarried()
	b.rest()
	return b.flow.finish()
}

func (b *builder) block(n *node) {
	switch n.name {
	case "p":
		b.paragraph(n)
	case "tbl":
		b.releaseCarried()
		if !b.held {
			b.flow.closeLists()
		}
		if !b.tables || len(b.flow.frames) > 1 {
			b.flattenTable(n)
			return
		}
		b.table(n)
	case "sdt":
		for _, c := range n.children {
			if c.name == "sdtContent" {
				b.block(c)
				continue
			}
			b.unknown(c)
		}
	case "ins", "moveTo", "customXml", "smartTag", "sdtContent", "txbxContent":
		for _, c := range n.children {
			b.block(c)
		}
	case "AlternateContent":
		for _, c := range branch(n).childrenOrNone() {
			b.block(c)
		}
	case "del", "moveFrom":
		w := &runWriter{b: b}
		w.removed(n)
	case "commentRangeStart", "commentRangeEnd":
		b.im.comments.mark(n)
	case "bookmarkStart", "bookmarkEnd":
		b.bookmark(n)
	case "altChunk", "subDoc":
		b.im.lose(LossEmbedded)
	default:
		b.unknown(n)
	}
}

func (n *node) childrenOrNone() []*node {
	if n == nil {
		return nil
	}
	return n.children
}

func cmpOr[T comparable](v, fallback T) T {
	var zero T
	if v == zero {
		return fallback
	}
	return v
}

func (b *builder) bookmark(n *node) {
	if n.name == "bookmarkEnd" {
		b.flow.closeQuote(n.attr("id"))
		return
	}
	rest, ok := strings.CutPrefix(n.attr("name"), quoteBookmark)
	if !ok {
		return
	}
	place, _, _ := strings.Cut(rest, "_")
	if level, err := strconv.Atoi(place); err == nil && level >= 0 && level <= maxListLevel {
		b.flow.openQuote(n.attr("id"), level)
	}
}

func isBookmark(n *node) bool { return n.name == "bookmarkStart" || n.name == "bookmarkEnd" }

func (b *builder) releaseCarried() {
	if len(b.carried) > 0 {
		carried := &node{name: "p", children: b.carried}
		b.carried = nil
		if carried.carries() {
			b.paragraph(carried)
		}
	}
}

func (b *builder) paragraph(n *node) {
	pPr := n.child("pPr")
	mark := pPr.child("rPr")
	if mark.child("del") != nil || mark.child("moveFrom") != nil {
		b.im.lose(LossTrackedChanges)
		for _, c := range n.children {
			if c.name != "pPr" {
				b.carried = append(b.carried, c)
			}
		}
		return
	}
	children := n.children
	if len(b.carried) > 0 {
		children = append(b.carried, children...)
		b.carried = nil
	}
	first := slices.IndexFunc(children, func(c *node) bool { return c.name != "pPr" && !isBookmark(c) })
	if first < 0 {
		first = len(children)
	}
	for _, c := range children[:first] {
		if isBookmark(c) {
			b.bookmark(c)
		}
	}
	props := b.im.resolve(pPr, b.im.tableText)
	if b.header {
		props.run.bold = unset
	}
	w := &runWriter{b: b, base: props.run}
	w.inline(children, props.run)
	w.dropUnfinishedFields()
	b.emit(w, &props, pPr)
	for _, c := range children[first:] {
		if c.name == "bookmarkEnd" {
			b.bookmark(c)
		}
	}
}

func (w *runWriter) content() []piece {
	w.flush()
	if len(w.line) > 0 {
		w.pieces = append(w.pieces, piece{line: w.line})
	}
	if w.divided {
		return slices.DeleteFunc(w.pieces, func(p piece) bool { return p.block == nil && isBlankLine(p.line) })
	}
	return w.pieces
}

func (b *builder) emit(w *runWriter, props *resolved, pPr *node) {
	pieces := w.content()
	use := b.im.listUse(props)
	empty := len(pieces) == 0
	if empty && use.kind != listEntry && use.kind != literalLabel {
		if !w.divided && (props.role == roleGap || hasHiddenMark(pPr)) {
			b.flow.top().settle()
			return
		}
		if w.divided || len(w.after) > 0 || pPr.child("sectPr") != nil {
			b.deferred(w.after)
			return
		}
	}
	if use.label != "" {
		b.im.out.Omitted.Text.Add(b.im.region, use.label, -1)
		pieces = withLabel(pieces, use.label+" ")
	}
	if props.role == rolePlain || props.role == roleHeading {
		if empty && props.role == rolePlain && use.kind != listEntry && props.ruled() {
			pieces = []piece{{block: &Node{Type: TypeHorizontalRule}}}
		} else if props.bordered() {
			b.im.lose(LossParagraphLine)
		}
	}
	entry := false
	switch {
	case use.kind == listEntry:
		entry = b.flow.openItem(use, props.left)
	case use.kind == listContinuation:
		b.flow.keepLevel(use.level)
	case b.held:
	case use.kind == notInList && props.role == rolePlain:
		b.flow.keepIndented(props.left)
	default:
		b.flow.closeLists()
	}
	if entry {
		props.role = rolePlain
	}
	if len(pieces) == 0 || entry && pieces[0].block != nil {
		pieces = append([]piece{{}}, pieces...)
	}
	for _, p := range pieces {
		b.add(p, props)
	}
	b.deferred(w.after)
}

func hasHiddenMark(pPr *node) bool {
	v := pPr.child("rPr").child("vanish")
	return v != nil && v.toggle() == on
}

func withLabel(pieces []piece, label string) []piece {
	if len(pieces) == 0 || pieces[0].block != nil {
		return append([]piece{{line: []Node{{Type: TypeText, Text: strings.TrimSpace(label)}}}}, pieces...)
	}
	if first := &pieces[0].line[0]; first.Type == TypeText && len(first.Marks) == 0 {
		first.Text = label + first.Text
		return pieces
	}
	pieces[0].line = append([]Node{{Type: TypeText, Text: label}}, pieces[0].line...)
	return pieces
}

func (b *builder) add(p piece, props *resolved) {
	b.im.count(1)
	if p.block != nil {
		if props.role == roleQuote && b.flow.canOpen(1) {
			b.flow.addQuoted(*p.block)
			return
		}
		b.flow.add(*p.block)
		return
	}
	if props.role == roleCode {
		b.flow.addCode(codeLine(p.line))
		return
	}
	n := Node{Type: TypeParagraph, Content: p.line}
	if props.align != "" {
		n.Attrs = &Attrs{TextAlign: props.align}
	}
	if props.role == roleHeading {
		n.Type, n.Attrs = TypeHeading, &Attrs{TextAlign: props.align, Level: props.heading}
	}
	if props.role == roleQuote && b.flow.canOpen(1) && !b.insideQuote() {
		b.flow.addQuoted(n)
		return
	}
	b.flow.add(n)
}

func (b *builder) insideQuote() bool { return b.flow.top().quote }

func codeLine(line []Node) string {
	var out strings.Builder
	for i := range line {
		if line[i].Type == TypeHardBreak {
			out.WriteByte('\n')
		}
		out.WriteString(line[i].Text)
	}
	return out.String()
}

func (b *builder) deferred(list []deferred) {
	outer := b.held
	b.held = true
	defer func() { b.held = outer }()
	for _, d := range list {
		if d.block != nil {
			b.flow.add(*d.block)
			continue
		}
		b.block(d.box)
	}
}
