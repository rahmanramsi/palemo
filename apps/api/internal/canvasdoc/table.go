package canvasdoc

import (
	"math"
	"slices"
	"strconv"
	"strings"
)

const (
	minRowHeight        = 16
	minColumnWidth      = 8
	defaultCellMargin   = 7
	wordCellMargin      = 7.2
	tableEdgeModeSince  = 15
	assumedWordMode     = 12
	overflowBeforeScale = 28
)

var tableSides = [4]string{"top", "right", "bottom", "left"}

type tableLayer struct {
	kind string
	node *node
}

type tableStyle struct {
	layers     []tableLayer
	borders    map[string]borderLine
	margins    []*node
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

func (b *builder) tableStyle(props *node) tableStyle {
	out := tableStyle{borders: map[string]borderLine{}, rowBand: 1, columnBand: 1, look: readLook(props.child("tblLook"))}
	readBorders := func(n *node) {
		for _, side := range n.childrenOrNone() {
			name := cmpOr(map[string]string{"start": "left", "end": "right"}[side.name], side.name)
			out.borders[name] = b.tableLine(side)
		}
	}
	for _, st := range b.im.styles.chain(props.childVal("tblStyle")) {
		out.layers = append(out.layers, tableLayer{"", &node{children: []*node{named(st.run, "rPr"), named(st.paragraph, "pPr"), named(st.cell, "tcPr")}}})
		for _, kind := range conditionalOrder {
			if n := st.conditional[kind]; n != nil {
				out.layers = append(out.layers, tableLayer{kind, n})
			}
		}
		readBorders(st.table.child("tblBorders"))
		if m := st.table.child("tblCellMar"); m != nil {
			out.margins = append(out.margins, m)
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
	readBorders(props.child("tblBorders"))
	if m := props.child("tblCellMar"); m != nil {
		out.margins = append(out.margins, m)
	}
	return out
}

func (b *builder) tableLine(n *node) borderLine {
	line, exact := readLine(n)
	if line.style == "double" {
		line.style, exact = "", false
	}
	b.bordersChanged = b.bordersChanged || !exact
	return line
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

type cellLook struct {
	layers     []*node
	edges      [4]borderLine
	background string
	align      string
}

func (b *builder) cellLook(t *tableStyle, at cellPlace) cellLook {
	var out cellLook
	out.edges = edgesWithin(func(name string) borderLine { return t.borders[name] }, at, span{0, at.tableRows}, span{0, at.tableColumns}, out.edges)
	for _, layer := range t.layers {
		rows, columns, ok := t.region(layer.kind, at)
		if !ok || !rows.holds(at.rows.from) || !columns.holds(at.columns.from) {
			continue
		}
		out.layers = append(out.layers, layer.node)
		tcPr := layer.node.child("tcPr")
		if shade := tcPr.child("shd"); shade != nil {
			out.background = hexColor(shade.attr("fill"))
		}
		if v := tcPr.childVal("vAlign"); v != "" {
			out.align = v
		}
		if borders := tcPr.child("tcBorders"); borders != nil {
			out.edges = edgesWithin(func(name string) borderLine { return b.tableLine(borders.side(name)) }, at, rows, columns, out.edges)
		}
	}
	return out
}

func edgesWithin(line func(string) borderLine, at cellPlace, rows, columns span, edges [4]borderLine) [4]borderLine {
	inside := [4]bool{at.rows.from > rows.from, at.columns.to < columns.to, at.rows.to < rows.to, at.columns.from > columns.from}
	for i, name := range tableSides {
		if inside[i] {
			name = "insideH"
			if i%2 == 1 {
				name = "insideV"
			}
		}
		if l := line(name); l.set {
			edges[i] = l
		}
	}
	return edges
}

func (n *node) side(name string) *node {
	if c := n.child(name); c != nil {
		return c
	}
	switch name {
	case "left":
		return n.child("start")
	case "right":
		return n.child("end")
	}
	return nil
}

func (b *builder) table(n *node) {
	b.spaceAfter, b.border, b.styled, b.bordersChanged = 0, nil, false, false
	props := n.child("tblPr")
	style := b.tableStyle(props)
	outer := b.im.tableText
	defer func() { b.im.tableText = outer }()
	if props.child("tblpPr") != nil {
		b.im.lose(LossTablePosition)
	}
	var widths []float64
	for _, c := range n.child("tblGrid").childrenOrNone() {
		if v, ok := c.number("w"); ok && len(widths) < maxColumns {
			widths = append(widths, min(max(twips(v), minColumnWidth), maxPixels))
		}
	}
	rows := b.tableRows(n)
	for len(rows) > 0 {
		part := rows[:min(len(rows), maxRows)]
		if rows = rows[len(part):]; len(rows) > 0 {
			b.im.lose(LossTableSize)
		}
		b.tablePart(part, props, &style, widths)
	}
	if b.styled {
		b.im.lose(LossTableStyle)
	}
	if b.bordersChanged {
		b.im.lose(LossCellBorder)
	}
}

func (b *builder) tablePart(rows []rowSource, props *node, style *tableStyle, widths []float64) {
	grid := b.grid(rows, style)
	if len(grid.rows) == 0 {
		return
	}
	widths = b.columnWidths(widths, grid)
	total := 0.0
	for _, w := range widths {
		total += w
	}
	if limit := b.im.innerPx; limit > 0 && total > limit+overflowBeforeScale && len(b.im.sections) == 0 {
		for i := range widths {
			widths[i] = round(widths[i] * limit / total)
		}
		total = limit
	}
	e := Element{Type: TypeTable, TrList: grid.rows}
	for _, w := range widths {
		e.Colgroup = append(e.Colgroup, Column{Width: w})
	}
	b.applyEdges(&e, grid.edges)
	switch props.childVal("jc") {
	case "center":
		e.TranslateX = round(max(b.im.innerPx-total, 0) / 2)
	case "right", "end":
		e.TranslateX = round(max(b.im.innerPx-total, 0))
	default:
		e.TranslateX = b.tableIndent(props, style)
	}
	b.list = append(b.list, e)
	b.started = true
}

func (b *builder) tableIndent(props *node, style *tableStyle) float64 {
	indent := 0.0
	if ind := props.child("tblInd"); ind.attr("type") != "pct" && ind.attr("type") != "auto" {
		if v, ok := ind.number("w"); ok {
			indent = twips(v)
		}
	}
	if b.im.wordMode < tableEdgeModeSince {
		margin := wordCellMargin
		if own := cellPadding(style.margins...); own != nil {
			margin = own[3]
		}
		indent -= margin
	}
	return round(min(max(indent, -normalMargin), max(b.im.innerPx-minColumnWidth, 0)))
}

func (b *builder) columnWidths(widths []float64, grid tableGrid) []float64 {
	if len(widths) > grid.columns {
		return slices.Clone(widths[:grid.columns])
	}
	out := slices.Clone(widths)
	for len(out) < grid.columns {
		width := grid.wanted[len(out)]
		if width == 0 {
			width = round(max(b.im.innerPx, minColumnWidth*float64(grid.columns)) / float64(grid.columns))
		}
		out = append(out, min(max(width, minColumnWidth), maxPixels))
	}
	return out
}

func (b *builder) applyEdges(e *Element, edges [][]cellEdges) {
	outer, inner, simple, first := toggle(unset), toggle(unset), true, borderLine{}
	note := func(state *toggle, l borderLine) {
		want := off
		if l.visible {
			want = on
			if !first.visible {
				first = l
			}
			simple = simple && l == first && l.width == 0 && l.style == ""
		}
		simple = simple && (*state == unset || *state == want)
		*state = want
	}
	for r, row := range e.TrList {
		for c, td := range row.TdList {
			column := edges[r][c].column
			for i, l := range edges[r][c].lines {
				outside := [4]bool{r == 0, column+td.Colspan >= len(e.Colgroup), r+td.Rowspan >= len(e.TrList), column == 0}[i]
				if outside {
					note(&outer, l)
				} else {
					note(&inner, l)
				}
			}
		}
	}
	if simple {
		e.BorderColor = first.color
		e.BorderType = borderType(outer == on, inner == on || inner == unset && outer == on)
		return
	}
	e.BorderType = "empty"
	for r := range e.TrList {
		for c := range e.TrList[r].TdList {
			b.explicitEdges(&e.TrList[r].TdList[c], edges[r][c].lines)
		}
	}
}

func (b *builder) explicitEdges(td *TableCell, edges [4]borderLine) {
	td.BorderTypes = []string{}
	var look borderLine
	mixed := false
	for i, l := range edges {
		if !l.visible {
			continue
		}
		td.BorderTypes = append(td.BorderTypes, tableSides[i])
		if !look.visible {
			look = l
		}
		mixed = mixed || look != l
	}
	b.bordersChanged = b.bordersChanged || mixed
	td.BorderColor, td.BorderWidth, td.BorderStyle = look.color, look.width, look.style
}

func borderType(outer, inner bool) string {
	switch {
	case outer && inner:
		return "all"
	case outer:
		return "external"
	case inner:
		return "internal"
	}
	return "empty"
}

func cellPadding(sources ...*node) *[4]float64 {
	found := false
	out := [4]float64{0, defaultCellMargin, 0, defaultCellMargin}
	for _, source := range sources {
		for i, name := range tableSides {
			if v, ok := source.side(name).number("w"); ok {
				out[i], found = min(max(twips(v), 0), maxPixels), true
			}
		}
	}
	if !found {
		return nil
	}
	return &out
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

type tableGrid struct {
	rows    []TableRow
	edges   [][]cellEdges
	columns int
	wanted  [maxColumns]float64
}

type cellEdges struct {
	column int
	lines  [4]borderLine
}

type openCell struct{ row, cell int }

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

func (b *builder) blankCell(columns int) TableCell {
	b.im.tableText = nil
	return TableCell{Colspan: columns, Rowspan: 1, Value: newBuilder(b.im, b.part).finish()}
}

func (b *builder) grid(rows []rowSource, style *tableStyle) tableGrid {
	grid := tableGrid{columns: countColumns(rows)}
	total := 0
	for _, row := range rows {
		if !isRangeMark(row.tr) {
			total++
		}
	}
	open := map[int]openCell{}
	for _, row := range rows {
		if isRangeMark(row.tr) {
			b.im.comments.mark(row.tr)
			continue
		}
		b.gridRow(&grid, row, style, total, open)
	}
	if grid.columns == 0 || !slices.ContainsFunc(grid.rows, func(r TableRow) bool { return len(r.TdList) > 0 }) {
		return tableGrid{}
	}
	return grid
}

func (b *builder) gridRow(grid *tableGrid, from rowSource, style *tableStyle, total int, open map[int]openCell) {
	index, tr := len(grid.rows), from.tr
	row := TableRow{Height: minRowHeight, TdList: []TableCell{}}
	var edges []cellEdges
	trPr := tr.child("trPr")
	if v, ok := trPr.child("trHeight").number("val"); ok {
		row.Height = min(max(twips(v), minRowHeight), maxPixels)
	}
	row.MinHeight = row.Height
	if v := trPr.flag("tblHeader"); v != nil {
		row.PagingRepeat = *v
	}
	column := 0
	blank := func(columns int) {
		if columns > 0 {
			row.TdList, edges = append(row.TdList, b.blankCell(columns)), append(edges, cellEdges{column: column})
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
		place := cellPlace{span{index, index + 1}, span{column, column + spanOf(tcPr)}, total, grid.columns}
		merge := tcPr.child("vMerge")
		if at, ok := open[column]; ok && merge != nil && merge.val() != "restart" {
			origin := &grid.rows[at.row].TdList[at.cell]
			origin.Rowspan++
			grid.edges[at.row][at.cell].lines[2] = b.cellLines(b.cellLook(style, place), tcPr)[2]
			b.im.omitTree(LossHiddenText, tc)
			column += origin.Colspan
			continue
		}
		if column >= grid.columns {
			b.overflow(&row, tc)
			continue
		}
		place.columns.to = min(place.columns.to, grid.columns)
		look := b.cellLook(style, place)
		cell := b.cell(tc, tcPr, look, style)
		cell.Colspan = place.columns.to - column
		if v, ok := tcPr.child("tcW").number("w"); ok && cell.Colspan == 1 && tcPr.child("tcW").attr("type") != "pct" {
			grid.wanted[column] = max(grid.wanted[column], twips(v))
		}
		row.TdList, edges = append(row.TdList, cell), append(edges, cellEdges{column, b.cellLines(look, tcPr)})
		delete(open, column)
		if merge != nil {
			open[column] = openCell{index, len(row.TdList) - 1}
		}
		column = place.columns.to
	}
	blank(grid.columns - column)
	grid.rows, grid.edges = append(grid.rows, row), append(grid.edges, edges)
}

func (b *builder) overflow(row *TableRow, tc *node) {
	b.im.lose(LossTableSize)
	if len(row.TdList) == 0 {
		return
	}
	last := &row.TdList[len(row.TdList)-1]
	inner := newBuilder(b.im, b.part)
	inner.inCell, inner.started = true, true
	for _, c := range tc.children {
		inner.block(c)
	}
	last.Value = append(last.Value, inner.list...)
}

func (b *builder) cellLines(look cellLook, tcPr *node) [4]borderLine {
	edges := look.edges
	borders := tcPr.child("tcBorders")
	for i, name := range tableSides {
		if line := b.tableLine(borders.side(name)); line.set {
			edges[i] = line
		}
	}
	return edges
}

func (b *builder) cell(tc, tcPr *node, look cellLook, style *tableStyle) TableCell {
	b.im.count(1)
	b.styled = b.styled || slices.ContainsFunc(style.layers, func(l tableLayer) bool { return l.kind != "" })
	b.im.tableText = look.layers
	inner := newBuilder(b.im, b.part)
	inner.inCell = true
	for _, c := range tc.children {
		inner.block(c)
	}
	cell := TableCell{Rowspan: 1, Value: inner.finish(), BackgroundColor: look.background}
	if shade := tcPr.child("shd"); shade != nil {
		cell.BackgroundColor = hexColor(shade.attr("fill"))
	}
	if v := tcPr.childVal("vAlign"); v != "" {
		look.align = v
	}
	cell.VerticalAlign = map[string]string{"center": "middle", "bottom": "bottom"}[look.align]
	if own := tcPr.child("tcMar"); own != nil {
		cell.Padding = cellPadding(append(slices.Clone(style.margins), own)...)
	} else {
		cell.Padding = cellPadding(style.margins...)
	}
	if direction := tcPr.childVal("textDirection"); direction != "" && !strings.HasPrefix(direction, "lrTb") {
		b.im.lose(LossCellDirection)
	}
	return cell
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

func halfPoints(px float64) int { return int(math.Round(px / pixelsPerPoint * 2)) }
