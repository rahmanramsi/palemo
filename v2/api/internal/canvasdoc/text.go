package canvasdoc

import (
	"slices"
	"strings"
)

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

const (
	maxReadingBytes = 1536 << 10
	maxStylingBytes = 512 << 10
	inlineCost      = 24
	blockCost       = 32
	imageCost       = 96
)

type textReader struct {
	reading Reading
	bytes   int
	styling int
	search  strings.Builder
	current *paragraphText
	numbers listCounters
	item    *listItem
	cell    *styledText
}

type paragraphText struct {
	kind    string
	level   int
	ordered bool
	item    *listItem
	text    styledText
	images  []Image
}

type textPlace struct {
	kind  string
	level int
	href  string
	list  *Element
}

func ReadingOf(d Document) (Reading, string) {
	r := &textReader{reading: Reading{Blocks: []Block{}}}
	r.read(d.Data.Main)
	for _, notes := range []map[string][]Element{d.Data.Footnotes, d.Data.Endnotes} {
		for _, id := range noteOrder(d.Data.Main, notes) {
			r.read(notes[id])
		}
	}
	return r.reading, strings.TrimSpace(r.search.String())
}

func (r *textReader) read(list []Element) {
	r.numbers, r.item = listCounters{}, nil
	r.walk(list, textPlace{kind: BlockParagraph})
	r.flush()
}

func noteOrder(main []Element, notes map[string][]Element) []string {
	var ids []string
	if len(notes) == 0 {
		return nil
	}
	seen := map[string]bool{}
	var visit func(list []Element)
	visit = func(list []Element) {
		for i := range list {
			e := &list[i]
			if e.Type == TypeNoteRef && notes[e.NoteID] != nil && !seen[e.NoteID] {
				seen[e.NoteID] = true
				ids = append(ids, e.NoteID)
			}
			visit(e.ValueList)
			for _, tr := range e.TrList {
				for _, td := range tr.TdList {
					visit(td.Value)
				}
			}
		}
	}
	visit(main)
	return ids
}

func (r *textReader) walk(list []Element, at textPlace) {
	for i := range list {
		e := &list[i]
		switch e.Type {
		case TypeTitle:
			r.flushIfStarted(e.ValueList)
			r.walk(e.ValueList, textPlace{kind: BlockHeading, level: slices.Index(titleLevels, e.Level), href: at.href})
			r.flush()
		case TypeList:
			r.list(e, at.href)
		case TypeHyperlink:
			at := at
			at.href = e.URL
			r.walk(e.ValueList, at)
		case TypeTable:
			r.flush()
			r.table(e)
		case TypeImage:
			p := r.paragraph(at, e)
			p.images = append(p.images, imageOf(e))
		case TypePageBreak, TypeSection, TypeSeparator:
			r.flush()
		case TypeTab, TypeLineBreak:
			r.add(" ", at, e)
		case TypeNoteRef:
		default:
			for n, line := range strings.Split(strings.ReplaceAll(e.Value, zeroWidth, paragraphStart), paragraphStart) {
				if n > 0 {
					r.flush()
					r.startItem(e, at.list)
				}
				r.add(line, at, e)
			}
		}
	}
}

func (r *textReader) list(e *Element, href string) {
	r.flush()
	r.item = nil
	if first := firstLeaf(e.ValueList); first != nil && !startsParagraph(e.ValueList) {
		r.startItem(first, e)
	}
	r.walk(e.ValueList, textPlace{kind: BlockListItem, href: href, list: e})
	r.flush()
	r.item = nil
}

func firstLeaf(list []Element) *Element {
	for i := range list {
		if !containerTypes[list[i].Type] {
			return &list[i]
		}
		if leaf := firstLeaf(list[i].ValueList); leaf != nil {
			return leaf
		}
	}
	return nil
}

func (r *textReader) startItem(e, list *Element) {
	if e.ListWrap {
		return
	}
	r.item = nil
	if of := listAttributes(e, list); of.ListID != "" {
		r.item = new(r.numbers.next(of))
	}
}

func (r *textReader) flushIfStarted(list []Element) {
	if len(list) > 0 {
		r.flush()
	}
}

func imageOf(e *Element) Image {
	width, height := int32(min(e.Width, maxPixels)), int32(min(e.Height, maxPixels))
	image := Image{Name: e.Value, Width: &width, Height: &height}
	if e.Extension != nil && e.Extension.Alt != "" {
		image.Alt = &e.Extension.Alt
	}
	return image
}

func (r *textReader) paragraph(at textPlace, e *Element) *paragraphText {
	if r.current == nil {
		r.current = &paragraphText{kind: at.kind, level: at.level, item: r.item}
		if at.kind == BlockListItem && r.item == nil {
			of := listAttributes(e, at.list)
			r.current.level, r.current.ordered = of.ListLevel-1, of.ListType == orderedList
		}
		r.item = nil
	}
	return r.current
}

func (r *textReader) add(text string, at textPlace, e *Element) {
	if text == "" {
		return
	}
	p := r.paragraph(at, e)
	if p.item != nil && p.item.format == "" {
		p.item.format = e.ListFormat
	}
	bold := at.kind == BlockHeading
	if e.Bold != nil {
		bold = *e.Bold
	}
	p.text.add(text, textStyle{href: at.href, bold: bold, italic: e.Italic})
}

func (r *textReader) flush() {
	p := r.current
	r.current = nil
	if p == nil {
		return
	}
	if r.cell != nil {
		r.flushCell(p)
		return
	}
	if text := p.text.String(); strings.TrimSpace(text) != "" {
		r.write(text)
		r.textBlock(p)
	}
	for i := range p.images {
		cost := imageCost
		if alt := p.images[i].Alt; alt != nil {
			r.write(*alt)
			cost += len(*alt)
		}
		r.block(Block{Type: BlockImage, Inlines: []Inline{}, Rows: [][][]Inline{}, Image: &p.images[i]}, cost)
	}
}

func (r *textReader) flushCell(p *paragraphText) {
	if text := p.text.String(); strings.TrimSpace(text) != "" {
		r.cell.append(&p.text, 0, len(text))
		r.cell.add(paragraphStart, textStyle{})
	}
	for i := range p.images {
		if alt := p.images[i].Alt; alt != nil {
			r.cell.add(*alt+paragraphStart, textStyle{})
		}
	}
}

func (r *textReader) textBlock(p *paragraphText) {
	b := Block{Type: p.kind, Level: p.level, Ordered: p.ordered, Rows: [][][]Inline{}}
	if p.kind == BlockListItem {
		b.Continuation = p.item == nil
		if p.item != nil {
			p.item.describe(&b)
		}
	}
	if p.kind == BlockHeading {
		p.text.dropFullBold()
	}
	to := len(p.text.String())
	inlines, cut := p.text.inlines(0, to, linksOnly)
	cost := blockCost + inlinesCost(inlines)
	if p.text.styled() {
		styled, styledCut := p.text.inlines(0, to, everyStyle)
		if extra := inlinesCost(styled) - inlinesCost(inlines); !styledCut && r.afford(extra) {
			inlines = styled
		}
	}
	if len(b.Marker) > 0 && !r.afford(len(b.Marker)) {
		b.Marker = ""
	}
	b.Inlines = inlines
	r.reading.Truncated = r.reading.Truncated || cut
	r.block(b, cost)
}

func (r *textReader) afford(cost int) bool {
	if r.styling+cost > maxStylingBytes {
		return false
	}
	r.styling += cost
	return true
}

func (r *textReader) block(b Block, cost int) {
	if len(r.reading.Blocks) >= MaxBlocks || r.bytes+cost > maxReadingBytes {
		r.reading.Truncated = true
		return
	}
	r.bytes += cost
	r.reading.Blocks = append(r.reading.Blocks, b)
}

func (r *textReader) write(text string) {
	room := MaxTextBytes - r.search.Len() - 1
	if len(text) > room {
		r.reading.Truncated = true
		text = strings.ToValidUTF8(text[:max(room, 0)], "")
	}
	if text != "" {
		r.search.WriteString(text)
		r.search.WriteByte('\n')
	}
}

func (r *textReader) table(e *Element) {
	rows := make([][][]Inline, 0, min(len(e.TrList), maxReadingRows))
	cost := blockCost
	for _, tr := range e.TrList {
		cells := make([][]Inline, 0, min(len(tr.TdList), maxReadingCells))
		for _, td := range tr.TdList {
			content := cellText(td.Value)
			from, to := content.trimmed()
			text := content.String()[from:to]
			r.write(text)
			if len(cells) == maxReadingCells {
				r.reading.Truncated = true
				continue
			}
			if short := truncate(text, maxCellRunes); len(short) < len(text) {
				text, r.reading.Truncated = short, true
			}
			cost += len(text) + inlineCost
			if len(rows) < maxReadingRows {
				cells = append(cells, r.cellInlines(content, from, from+len(text)))
			}
		}
		if len(rows) == maxReadingRows {
			r.reading.Truncated = true
			continue
		}
		rows = append(rows, cells)
	}
	r.block(Block{Type: BlockTable, Inlines: []Inline{}, Rows: rows}, cost)
}

func (r *textReader) cellInlines(content *styledText, from, to int) []Inline {
	for _, keep := range []kept{everyStyle, linksOnly} {
		inlines, cut := content.inlines(from, to, keep)
		if extra := inlinesCost(inlines) - inlineCost - (to - from); !cut && r.afford(max(extra, 0)) {
			return inlines
		}
	}
	inlines, _ := content.inlines(from, to, textOnly)
	return inlines
}

func cellText(list []Element) *styledText {
	inner := &textReader{cell: &styledText{}}
	inner.read(list)
	return inner.cell
}
