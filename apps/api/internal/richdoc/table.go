package richdoc

import (
	"math"
	"slices"
	"strconv"
	"strings"
)

type tableLayer struct {
	kind string
	node *node
}

type tableStyle struct {
	layers     []tableLayer
	rowBand    int
	columnBand int
	look       tableLook
}

type tableLook struct {
	firstRow, lastRow, firstColumn, lastColumn, rowBands, columnBands bool
}

func readLook(n *node) tableLook {
	mask, err := strconv.ParseUint(n.val(), 16, 32)
	if n == nil || err != nil {
		mask = 0
		if n == nil {
			mask = 0x0600
		}
	}
	bit := func(name string, value uint64) bool {
		if v := n.attr(name); v != "" {
			return isOn(v)
		}
		return mask&value != 0
	}
	return tableLook{firstRow: bit("firstRow", 0x20), lastRow: bit("lastRow", 0x40), firstColumn: bit("firstColumn", 0x80),
		lastColumn: bit("lastColumn", 0x100), rowBands: !bit("noHBand", 0x200), columnBands: !bit("noVBand", 0x400)}
}

func (im *importer) tableStyle(props *node) tableStyle {
	out := tableStyle{rowBand: 1, columnBand: 1, look: readLook(props.child("tblLook"))}
	for _, st := range im.styles.chain(props.childVal("tblStyle")) {
		out.layers = append(out.layers, tableLayer{"", &node{children: []*node{named(st.run, "rPr"), named(st.paragraph, "pPr"), named(st.cell, "tcPr")}}})
		for _, kind := range conditionalOrder {
			if n := st.conditional[kind]; n != nil {
				out.layers = append(out.layers, tableLayer{kind, n})
			}
		}
		if v, ok := st.table.child("tblStyleRowBandSize").number("val"); ok && v >= 1 {
			out.rowBand = int(min(v, maxRows))
		}
		if v, ok := st.table.child("tblStyleColBandSize").number("val"); ok && v >= 1 {
			out.columnBand = int(min(v, maxColumns))
		}
	}
	slices.SortStableFunc(out.layers, func(a, b tableLayer) int {
		return slices.Index(conditionalOrder, a.kind) - slices.Index(conditionalOrder, b.kind)
	})
	return out
}

func (t *tableStyle) hasHeaderRow() bool {
	return t.look.firstRow && slices.ContainsFunc(t.layers, func(l tableLayer) bool { return l.kind == "firstRow" })
}

func (t *tableStyle) at(place cellPlace) (layers []*node, shade string) {
	for _, layer := range t.layers {
		rows, columns, ok := t.region(layer.kind, place)
		if !ok || !rows.holds(place.rows.from) || !columns.holds(place.columns.from) {
			continue
		}
		layers = append(layers, layer.node)
		if fill := layer.node.child("tcPr").child("shd"); fill != nil {
			shade = background(fill.attr("fill"))
		}
	}
	return layers, shade
}

func named(n *node, name string) *node {
	if n == nil {
		return &node{name: name}
	}
	return n
}

var conditionalOrder = []string{"wholeTable", "band1Vert", "band2Vert", "band1Horz", "band2Horz", "firstRow", "lastRow", "firstCol", "lastCol",
	"nwCell", "neCell", "swCell", "seCell"}

type span struct{ from, to int }

func (s span) holds(index int) bool { return index >= s.from && index < s.to }

type cellPlace struct {
	rows, columns           span
	tableRows, tableColumns int
}

func (t *tableStyle) region(kind string, at cellPlace) (rows, columns span, ok bool) {
	rows, columns = span{0, at.tableRows}, span{0, at.tableColumns}
	first, last := span{0, 1}, func(n int) span { return span{n - 1, n} }
	bandRows, bandColumns := rows, columns
	if t.look.firstRow {
		bandRows.from++
	}
	if t.look.lastRow {
		bandRows.to--
	}
	if t.look.firstColumn {
		bandColumns.from++
	}
	if t.look.lastColumn {
		bandColumns.to--
	}
	switch kind {
	case "", "wholeTable":
		return rows, columns, true
	case "firstRow":
		return first, columns, t.look.firstRow
	case "lastRow":
		return last(at.tableRows), columns, t.look.lastRow
	case "firstCol":
		return rows, first, t.look.firstColumn
	case "lastCol":
		return rows, last(at.tableColumns), t.look.lastColumn
	case "nwCell":
		return first, first, t.look.firstRow && t.look.firstColumn
	case "neCell":
		return first, last(at.tableColumns), t.look.firstRow && t.look.lastColumn
	case "swCell":
		return last(at.tableRows), first, t.look.lastRow && t.look.firstColumn
	case "seCell":
		return last(at.tableRows), last(at.tableColumns), t.look.lastRow && t.look.lastColumn
	case "band1Horz", "band2Horz":
		band, active := bandOf(at.rows.from, bandRows, t.rowBand, kind == "band2Horz")
		return band, columns, active && t.look.rowBands
	case "band1Vert", "band2Vert":
		band, active := bandOf(at.columns.from, bandColumns, t.columnBand, kind == "band2Vert")
		return rows, band, active && t.look.columnBands
	}
	return span{}, span{}, false
}

func bandOf(index int, area span, size int, second bool) (span, bool) {
	if index < area.from || index >= area.to {
		return span{}, false
	}
	band := (index - area.from) / size
	from := area.from + band*size
	return span{from, min(from+size, area.to)}, (band%2 == 1) == second
}

func isRangeMark(n *node) bool { return n.name == "commentRangeStart" || n.name == "commentRangeEnd" }

type rowSource struct {
	tr    *node
	cells []*node
}

func (b *builder) tableRows(n *node) []rowSource {
	var out []rowSource
	for _, tr := range b.unwrapped(n, "tr") {
		row := rowSource{tr: tr}
		if tr.child("trPr").child("del") != nil {
			b.im.lose(LossTrackedChanges)
			b.im.out.Omitted.Text.Add(b.im.region, tr.spoken(), 1)
			b.im.skipNotes(tr)
			tr.done = true
			continue
		}
		if !isRangeMark(tr) {
			row.cells = b.unwrapped(tr, "tc")
		}
		out = append(out, row)
	}
	return out
}

func (b *builder) unwrapped(n *node, name string) []*node {
	var out []*node
	for _, c := range n.childrenOrNone() {
		switch {
		case c.name == name, isRangeMark(c):
			out = append(out, c)
		case c.name == "sdt":
			out = append(out, b.unwrapped(c, name)...)
		case c.name == "sdtContent", c.name == "ins", c.name == "customXml", c.name == "moveTo", c.name == "smartTag":
			out = append(out, b.unwrapped(c, name)...)
		case c.name == "AlternateContent":
			out = append(out, b.unwrapped(branch(c), name)...)
		case isRemoved(c):
			(&runWriter{b: b}).removed(c)
		case silentNodes[c.name] || !c.carries():
		default:
			b.im.loseUnknown()
			if c.find(name) == nil {
				out = append(out, placed(c, name))
				continue
			}
			b.im.strange++
			out = append(out, b.unwrapped(c, name)...)
			b.im.strange--
		}
	}
	return out
}

func placed(n *node, name string) *node {
	cell := &node{name: "tc", children: []*node{n}}
	if name == "tc" {
		return cell
	}
	return &node{name: "tr", children: []*node{cell}}
}

func spanOf(tcPr *node) int {
	if v, ok := tcPr.child("gridSpan").number("val"); ok && v >= 1 {
		return int(min(v, maxColumns))
	}
	return 1
}

func skipped(trPr *node, name string) int {
	if v, ok := trPr.child(name).number("val"); ok && v >= 1 {
		return int(min(v, maxColumns))
	}
	return 0
}

func countColumns(rows []rowSource) int {
	columns := 0
	for _, row := range rows {
		tr := row.tr
		n := skipped(tr.child("trPr"), "gridBefore")
		for _, tc := range row.cells {
			if !isRangeMark(tc) {
				n += spanOf(tc.child("tcPr"))
			}
		}
		columns = max(columns, n+skipped(tr.child("trPr"), "gridAfter"))
	}
	return min(columns, maxColumns)
}

type openCell struct{ row, cell, seen int }

type tableGrid struct {
	rows    []Node
	columns int
	total   int
	open    map[int]openCell
	widths  []int
	style   *tableStyle
}

func (b *builder) table(n *node) {
	props := n.child("tblPr")
	style := b.im.tableStyle(props)
	outer := b.im.tableText
	defer func() { b.im.tableText = outer }()
	var widths []int
	for _, c := range n.child("tblGrid").childrenOrNone() {
		if c.name == "gridCol" && len(widths) < maxColumns {
			v, _ := c.number("w")
			widths = append(widths, int(min(max(math.Round(v/twipsPerPixel), 0), maxColumnPixels)))
		}
	}
	rows := b.tableRows(n)
	for len(rows) > 0 {
		part := rows[:min(len(rows), maxRows)]
		if rows = rows[len(part):]; len(rows) > 0 {
			b.im.lose(LossTableSize)
		}
		b.tablePart(part, &style, widths)
	}
}

func (b *builder) tablePart(rows []rowSource, style *tableStyle, widths []int) {
	grid := &tableGrid{columns: countColumns(rows), open: map[int]openCell{}, widths: widths, style: style}
	for _, row := range rows {
		if !isRangeMark(row.tr) {
			grid.total++
		}
	}
	headers := true
	for _, row := range rows {
		if isRangeMark(row.tr) {
			b.im.comments.mark(row.tr)
			continue
		}
		if grid.columns == 0 {
			continue
		}
		marked := row.tr.child("trPr").child("tblHeader")
		headers = headers && (marked != nil && marked.toggle() == on || marked == nil && len(grid.rows) == 0 && style.hasHeaderRow())
		b.gridRow(grid, row, headers)
	}
	if grid.columns == 0 || len(grid.rows) == 0 {
		return
	}
	grid.dropCoveredRows()
	b.im.count(len(grid.rows) + 1)
	b.flow.add(Node{Type: TypeTable, Content: grid.rows})
}

func (g *tableGrid) dropCoveredRows() {
	kept := make([]int, len(g.rows)+1)
	for i := range g.rows {
		kept[i+1] = kept[i]
		if len(g.rows[i].Content) > 0 {
			kept[i+1]++
		}
	}
	if kept[len(g.rows)] == len(g.rows) {
		return
	}
	for i := range g.rows {
		for c := range g.rows[i].Content {
			cell := &g.rows[i].Content[c]
			if cell.rows() > 1 {
				cell.setSpans(cell.columns(), kept[i+cell.rows()]-kept[i])
			}
		}
	}
	g.rows = slices.DeleteFunc(g.rows, func(row Node) bool { return len(row.Content) == 0 })
}

func (n *Node) setSpans(columns, rows int) {
	a := *n.attrs()
	a.Colspan, a.Rowspan = 0, 0
	if columns > 1 {
		a.Colspan = columns
	}
	if rows > 1 {
		a.Rowspan = rows
	}
	n.Attrs = &a
	if a.Colspan == 0 && a.Rowspan == 0 && a.Colwidth == nil && a.Background == "" {
		n.Attrs = nil
	}
}

func (g *tableGrid) cell(header bool, column, columns int, shade string, blocks []Node) Node {
	n := Node{Type: TypeTableCell, Content: blocks, Attrs: &Attrs{Background: shade}}
	if header {
		n.Type = TypeTableHeader
	}
	widths := make([]int, columns)
	for i := range widths {
		if column+i < len(g.widths) {
			widths[i] = g.widths[column+i]
		}
	}
	if slices.Max(widths) > 0 {
		n.Attrs.Colwidth = widths
	}
	n.setSpans(columns, 1)
	return n
}

func (b *builder) gridRow(grid *tableGrid, from rowSource, header bool) {
	index, tr := len(grid.rows), from.tr
	row := Node{Type: TypeTableRow}
	trPr := tr.child("trPr")
	column := 0
	blank := func(columns int) {
		if columns > 0 {
			row.Content = append(row.Content, grid.cell(header, column, columns, "", []Node{{Type: TypeParagraph}}))
			column += columns
			b.im.count(2)
		}
	}
	blank(min(skipped(trPr, "gridBefore"), grid.columns-1))
	for _, tc := range from.cells {
		if isRangeMark(tc) {
			b.im.comments.mark(tc)
			continue
		}
		tcPr := tc.child("tcPr")
		merge := tcPr.child("vMerge")
		if at, ok := grid.open[column]; ok && at.seen == index-1 && merge != nil && merge.val() != "restart" {
			origin := &grid.rows[at.row].Content[at.cell]
			origin.setSpans(origin.columns(), origin.rows()+1)
			grid.open[column] = openCell{at.row, at.cell, index}
			b.im.omitTree(LossHiddenText, tc)
			column += origin.columns()
			continue
		}
		if column >= grid.columns {
			b.overflow(&row, tc)
			continue
		}
		to := min(column+spanOf(tcPr), grid.columns)
		layers, shade := grid.style.at(cellPlace{span{index, index + 1}, span{column, to}, grid.total, grid.columns})
		if own := tcPr.child("shd"); own != nil {
			shade = background(own.attr("fill"))
		}
		asHeader := header || !grid.style.look.firstRow && marksHeader(tcPr.child("cnfStyle"))
		row.Content = append(row.Content, grid.cell(asHeader, column, to-column, shade, b.cellBlocks(tc, layers, asHeader)))
		delete(grid.open, column)
		if merge != nil {
			grid.open[column] = openCell{index, len(row.Content) - 1, index}
		}
		column = to
	}
	blank(grid.columns - column)
	grid.rows = append(grid.rows, row)
}

func marksHeader(cnf *node) bool {
	return strings.HasPrefix(cnf.val(), "1") || isOn(cnf.attr("firstRow"))
}

func (b *builder) cellBlocks(tc *node, layers []*node, header bool) []Node {
	b.im.count(1)
	outer := b.im.tableText
	b.im.tableText = layers
	defer func() { b.im.tableText = outer }()
	inner := newBuilder(b.im, b.rels, cellDepth)
	inner.header = header
	for _, c := range tc.children {
		inner.block(c)
	}
	return inner.finish()
}

func (b *builder) overflow(row *Node, tc *node) {
	b.im.lose(LossTableSize)
	if len(row.Content) == 0 {
		return
	}
	last := &row.Content[len(row.Content)-1]
	last.Content = append(last.Content, b.cellBlocks(tc, nil, false)...)
}

func (b *builder) flattenTable(n *node) {
	b.im.lose(LossNestedTable)
	for _, row := range b.tableRows(n) {
		if isRangeMark(row.tr) {
			b.im.comments.mark(row.tr)
			continue
		}
		for _, tc := range row.cells {
			if isRangeMark(tc) {
				b.im.comments.mark(tc)
			}
			for _, c := range tc.children {
				b.block(c)
			}
		}
	}
}
