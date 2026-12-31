package richdoc

import (
	"context"
	"encoding/xml"
	"errors"
	"fmt"
	"slices"
	"strconv"
	"strings"
)

const (
	MaxExportedXML = 128 << 20

	wordNamespaces = ` xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"` +
		` xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"` +
		` xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"` +
		` xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"` +
		` xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"`
	relationshipBase = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/"
	wordContentBase  = "application/vnd.openxmlformats-officedocument.wordprocessingml."

	pageInnerPixels = 602
	gapParagraph    = `<w:p><w:pPr><w:pStyle w:val="BlockGap"/></w:pPr></w:p>`
	coveredCellBody = `<w:p/></w:tc>`
	headerCellMark  = `<w:cnfStyle w:val="100000000000"/>`
)

var wordAlign = map[string]string{"center": "center", "right": "right", "justify": "both"}

var ErrExportTooLarge = errors.New("richdoc: the exported document is too large")

type exporter struct {
	ctx            context.Context
	err            error
	seen           int
	pictures       map[string]Picture
	comments       *commentWriter
	out            strings.Builder
	files          map[string][]byte
	overrides      map[string]string
	rels           []string
	links          map[string]string
	media          map[string]string
	lists          []exportedList
	losses         map[string]int
	drawings       int
	bookmarks      int
	firstParagraph int
}

type levelStyle struct {
	ordered   bool
	numbering string
	start     int
}

type exportedList map[int]levelStyle

type place struct {
	list     int
	depth    int
	item     bool
	quoted   bool
	header   bool
	inQuotes bool
}

func Export(ctx context.Context, doc Document, pictures map[string]Picture, comments []Comment) ([]byte, error) {
	data, _, err := ExportWithLosses(ctx, doc, pictures, comments)
	return data, err
}

func ExportWithLosses(ctx context.Context, doc Document, pictures map[string]Picture, comments []Comment) ([]byte, map[string]int, error) {
	x := &exporter{ctx: ctx, pictures: pictures, comments: newCommentWriter(comments), files: map[string][]byte{}, overrides: map[string]string{},
		links: map[string]string{}, media: map[string]string{}, losses: map[string]int{}}
	x.blocks(doc.Doc.Content, place{})
	if last := len(doc.Doc.Content) - 1; last < 0 || doc.Doc.Content[last].Type == TypeTable {
		x.gap()
	}
	if x.stopped() {
		return nil, nil, x.err
	}
	if n := x.comments.unplaced(); n > 0 {
		x.losses[LossCommentPosition] = n
	}
	x.finishParts()
	if x.stopped() {
		return nil, nil, x.err
	}
	data, err := x.zip()
	return data, x.losses, err
}

func (x *exporter) stopped() bool {
	if x.err == nil {
		x.err = x.ctx.Err()
	}
	if x.err == nil && x.out.Len() > MaxExportedXML {
		x.err = ErrExportTooLarge
	}
	return x.err != nil
}

func escape(s string) string {
	var b strings.Builder
	_ = xml.EscapeText(&b, []byte(s))
	return b.String()
}

func (x *exporter) relate(kind, target string, external bool) string {
	id := "rId" + strconv.Itoa(len(x.rels)+1)
	mode := ""
	if external {
		mode = ` TargetMode="External"`
	}
	x.rels = append(x.rels, fmt.Sprintf(`<Relationship Id="%s" Type="%s" Target="%s"%s/>`, id, kind, escape(target), mode))
	return id
}

func (x *exporter) gap() {
	x.out.WriteString(gapParagraph)
	x.markFirstParagraph(len("</w:p>"))
}

func (x *exporter) markFirstParagraph(back int) {
	if x.firstParagraph == 0 {
		x.firstParagraph = x.out.Len() - back
	}
}

func (n *Node) isSimpleQuote() bool {
	return n.Type == TypeBlockquote && !slices.ContainsFunc(n.Content, func(c Node) bool { return c.Type != TypeParagraph })
}

func needsGap(before, after *Node) bool {
	return before.Type == after.Type && (before.Type == TypeTable || before.Type == TypeCodeBlock || before.isSimpleQuote() && after.isSimpleQuote())
}

func (x *exporter) blocks(list []Node, at place) {
	for i := range list {
		if x.seen++; x.err != nil || x.seen%256 == 0 && x.stopped() {
			return
		}
		if i > 0 && needsGap(&list[i-1], &list[i]) {
			x.gap()
		}
		x.block(&list[i], at)
	}
}

func (x *exporter) block(n *Node, at place) {
	switch n.Type {
	case TypeParagraph:
		style := ""
		switch {
		case at.quoted:
			style = "Quote"
		case at.header:
			style = "TableHeading"
		case at.item:
			style = "ListParagraph"
		}
		x.line(n, style, x.continued(at))
	case TypeHeading:
		x.line(n, "Heading"+strconv.Itoa(n.attrs().Level), x.continued(at))
	case TypeBulletList, TypeOrderedList:
		x.list(n, at)
	case TypeBlockquote:
		x.quote(n, at)
	case TypeCodeBlock:
		x.startParagraph("Code", x.continued(at), "", "")
		for i := range n.Content {
			x.out.WriteString("<w:r>")
			x.text(n.Content[i].Text)
			x.out.WriteString("</w:r>")
		}
		x.out.WriteString("</w:p>")
	case TypeHorizontalRule:
		x.startParagraph("", x.continued(at), `<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="auto"/></w:pBdr>`, "")
		x.out.WriteString("</w:p>")
	case TypeImage:
		x.startParagraph("", x.continued(at), "", "")
		x.image(n.attrs())
		x.out.WriteString("</w:p>")
	case TypeTable:
		x.table(n)
	}
}

func numberingXML(level, list int) string {
	return fmt.Sprintf(`<w:numPr><w:ilvl w:val="%d"/><w:numId w:val="%d"/></w:numPr>`, min(level, maxListLevel)-1, list)
}

func (x *exporter) continued(at place) string {
	if !at.item {
		return ""
	}
	return numberingXML(at.depth, continuationList)
}

func (x *exporter) startParagraph(style, numbered, borders, align string) {
	x.out.WriteString("<w:p>")
	if style != "" {
		style = `<w:pStyle w:val="` + style + `"/>`
	}
	if align != "" {
		align = `<w:jc w:val="` + wordAlign[align] + `"/>`
	}
	if props := style + numbered + borders + align; props != "" {
		x.out.WriteString("<w:pPr>" + props + "</w:pPr>")
	}
	x.markFirstParagraph(0)
}

func (x *exporter) line(n *Node, style, numbered string) {
	x.startParagraph(style, numbered, "", n.attrs().TextAlign)
	x.inline(n.Content)
	x.out.WriteString("</w:p>")
}

func (x *exporter) list(n *Node, at place) {
	depth := at.depth + 1
	if depth > maxListLevel {
		x.losses[LossListLevel]++
	}
	want := levelStyle{ordered: n.Type == TypeOrderedList, numbering: n.attrs().Numbering, start: 1}
	if start := n.attrs().Start; start != nil {
		want.start = *start
	}
	id := at.list
	if id > 0 {
		if have, used := x.lists[id-1][depth]; used && have != want {
			id = 0
		}
	}
	if id == 0 || depth > maxListLevel {
		x.lists = append(x.lists, exportedList{})
		id = len(x.lists)
	}
	x.lists[id-1][min(depth, maxListLevel)] = want
	inside := place{depth: depth, item: true, header: at.header}
	style := "ListParagraph"
	if at.header {
		style = "TableHeading"
	}
	for i := range n.Content {
		if x.stopped() {
			return
		}
		item := n.Content[i].Content
		x.line(&item[0], style, numberingXML(depth, id+continuationList))
		nested := slices.IndexFunc(item, func(c Node) bool { return c.Type == TypeBulletList || c.Type == TypeOrderedList })
		if nested < 0 {
			x.blocks(item[1:], inside)
			continue
		}
		x.blocks(item[1:nested], inside)
		first := inside
		first.list = id
		x.block(&item[nested], first)
		x.blocks(item[nested+1:], inside)
	}
}

func (x *exporter) quote(n *Node, at place) {
	inside := at
	inside.quoted, inside.list = true, 0
	if n.isSimpleQuote() && !at.inQuotes {
		x.blocks(n.Content, inside)
		return
	}
	inside.inQuotes = true
	level := 0
	if at.item {
		level = min(at.depth, maxListLevel)
	}
	x.bookmarks++
	id := x.bookmarks
	fmt.Fprintf(&x.out, `<w:bookmarkStart w:id="%d" w:name="%s%d_%d"/>`, id, quoteBookmark, level, id)
	x.blocks(n.Content, inside)
	fmt.Fprintf(&x.out, `<w:bookmarkEnd w:id="%d"/>`, id)
}

func (x *exporter) text(s string) {
	for len(s) > 0 {
		end := strings.IndexAny(s, "\t\n")
		if end != 0 {
			part := s
			if end > 0 {
				part = s[:end]
			}
			x.out.WriteString(`<w:t xml:space="preserve">`)
			_ = xml.EscapeText(&x.out, []byte(part))
			x.out.WriteString("</w:t>")
		}
		if end < 0 {
			return
		}
		if s[end] == '\t' {
			x.out.WriteString("<w:tab/>")
		} else {
			x.out.WriteString("<w:br/>")
		}
		s = s[end+1:]
	}
}

func markOf(marks []Mark, kind MarkType) string {
	for _, m := range marks {
		if m.Type == kind {
			return m.Value
		}
	}
	return ""
}

func (x *exporter) inline(list []Node) {
	inside := ""
	leave := func() {
		if inside != "" {
			x.out.WriteString("</w:hyperlink>")
			inside = ""
		}
	}
	for i := range list {
		n := &list[i]
		if x.seen++; x.seen%256 == 0 && x.stopped() {
			return
		}
		href := markOf(n.Marks, MarkLink)
		if href != "" {
			usable, ok := wordHref(href)
			if !ok {
				x.losses[LossUnsafeLink]++
			}
			href = usable
		}
		if href != inside {
			leave()
		}
		if href != "" && inside == "" {
			if x.links[href] == "" {
				x.links[href] = x.relate(relationshipBase+"hyperlink", href, true)
			}
			fmt.Fprintf(&x.out, `<w:hyperlink r:id="%s">`, x.links[href])
			inside = href
		}
		groups := commentsOf(n.Marks)
		x.openGroups(groups)
		x.out.WriteString("<w:r>" + runProperties(n.Marks, href != ""))
		if n.Type == TypeHardBreak {
			x.out.WriteString("<w:br/>")
		} else {
			x.text(n.Text)
		}
		x.out.WriteString("</w:r>")
		x.reachGroups(groups)
	}
	leave()
}

var runElements = []struct {
	mark MarkType
	xml  string
}{
	{MarkBold, "<w:b/>"}, {MarkItalic, "<w:i/>"}, {MarkStrike, "<w:strike/>"}, {MarkTextColor, `<w:color w:val="%s"/>`}, {MarkUnderline, `<w:u w:val="single"/>`},
	{MarkHighlight, `<w:shd w:val="clear" w:color="auto" w:fill="%s"/>`}, {MarkSuperscript, `<w:vertAlign w:val="superscript"/>`}, {MarkSubscript, `<w:vertAlign w:val="subscript"/>`},
}

func runProperties(marks []Mark, linked bool) string {
	if len(marks) == 0 {
		return ""
	}
	has := map[MarkType]string{}
	for _, m := range marks {
		has[m.Type] = m.Value
	}
	out := ""
	if _, code := has[MarkCode]; code {
		out = `<w:rStyle w:val="InlineCode"/>`
	} else if linked {
		out = `<w:rStyle w:val="Hyperlink"/>`
	}
	if _, raised := has[MarkSuperscript]; raised {
		delete(has, MarkSubscript)
	}
	for _, e := range runElements {
		if value, ok := has[e.mark]; ok {
			out += strings.ReplaceAll(e.xml, "%s", wordColor(value))
		}
	}
	if out == "" {
		return ""
	}
	return "<w:rPr>" + out + "</w:rPr>"
}

func wordColor(c string) string { return strings.ToUpper(strings.TrimPrefix(c, "#")) }

func (x *exporter) image(a *Attrs) {
	picture, ok := x.pictures[a.Name]
	if !ok {
		x.losses[LossDrawing]++
		return
	}
	if x.media[a.Name] == "" {
		x.files["word/media/"+a.Name] = picture.Bytes
		x.media[a.Name] = x.relate(relationshipBase+"image", "media/"+a.Name, false)
	}
	x.drawings++
	width, height := shownSize(a, picture)
	fmt.Fprintf(&x.out, `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="%[1]d" cy="%[2]d"/><wp:docPr id="%[3]d" name="Picture %[3]d" descr="%[4]s"/><wp:cNvGraphicFramePr/>`+
		`<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="%[3]d" name="%[5]s"/><pic:cNvPicPr/></pic:nvPicPr>`+
		`<pic:blipFill><a:blip r:embed="%[6]s"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="%[1]d" cy="%[2]d"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`,
		width*emuPerPixel, height*emuPerPixel, x.drawings, escape(a.Alt), a.Name, x.media[a.Name])
}

func shownSize(a *Attrs, picture Picture) (width, height int) {
	if a.Width > 0 && a.Height > 0 {
		return a.Width, a.Height
	}
	w, h := pictureSize(picture.Bytes, picture.MediaType)
	ratio := float64(max(h, 1)) / float64(max(w, 1))
	switch {
	case a.Width > 0:
		width = a.Width
	case a.Height > 0:
		return shownPixels(float64(a.Height) / ratio), a.Height
	default:
		width = min(max(w, 1), pageInnerPixels)
	}
	return width, shownPixels(float64(width) * ratio)
}

type gridCell struct {
	node    *Node
	columns int
}

func layout(rows []Node) (cells [][]gridCell, widths []int) {
	var below [maxColumns]gridCell
	var left [maxColumns]int
	for r := range rows {
		var row []gridCell
		column := 0
		covered := func() {
			for column < maxColumns && left[column] > 0 {
				left[column]--
				row = append(row, gridCell{columns: below[column].columns})
				column += below[column].columns
			}
		}
		for c := range rows[r].Content {
			covered()
			n := &rows[r].Content[c]
			if column >= maxColumns {
				break
			}
			cell := gridCell{n, min(n.columns(), maxColumns-column)}
			below[column], left[column] = cell, n.rows()-1
			for len(widths) < column+cell.columns {
				widths = append(widths, 0)
			}
			for i, w := range n.attrs().Colwidth {
				if at := column + i; at < len(widths) && widths[at] == 0 {
					widths[at] = w
				}
			}
			row = append(row, cell)
			column += cell.columns
		}
		covered()
		cells = append(cells, row)
	}
	return cells, widths
}

func widthXML(name string, widths []int) string {
	total := 0
	for _, w := range widths {
		if total += w; w == 0 {
			return `<w:` + name + ` w:w="0" w:type="auto"/>`
		}
	}
	return fmt.Sprintf(`<w:%s w:w="%d" w:type="dxa"/>`, name, total*twipsPerPixel)
}

func isHeaderRow(row *Node) bool {
	return !slices.ContainsFunc(row.Content, func(c Node) bool { return c.Type != TypeTableHeader })
}

func (x *exporter) table(n *Node) {
	cells, widths := layout(n.Content)
	kind := "fixed"
	if slices.Contains(widths, 0) {
		kind = "autofit"
	}
	fmt.Fprintf(&x.out, `<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/>%s<w:tblLayout w:type="%s"/><w:tblLook w:val="0600" w:firstRow="0" w:lastRow="0" w:firstColumn="0" w:lastColumn="0" w:noHBand="1" w:noVBand="1"/></w:tblPr><w:tblGrid>`,
		widthXML("tblW", widths), kind)
	for _, w := range widths {
		if w == 0 {
			x.out.WriteString("<w:gridCol/>")
			continue
		}
		fmt.Fprintf(&x.out, `<w:gridCol w:w="%d"/>`, w*twipsPerPixel)
	}
	x.out.WriteString("</w:tblGrid>")
	headers := true
	for r, row := range cells {
		if x.stopped() {
			return
		}
		x.out.WriteString("<w:tr>")
		if headers = headers && isHeaderRow(&n.Content[r]); headers {
			x.out.WriteString("<w:trPr><w:tblHeader/></w:trPr>")
		}
		column := 0
		for _, cell := range row {
			x.cell(cell, widths[column:column+cell.columns], headers)
			column += cell.columns
		}
		x.out.WriteString("</w:tr>")
	}
	x.out.WriteString("</w:tbl>")
}

func (x *exporter) cell(cell gridCell, widths []int, inHeaderRow bool) {
	x.out.WriteString("<w:tc><w:tcPr>")
	header := cell.node != nil && cell.node.Type == TypeTableHeader
	if header && !inHeaderRow {
		x.out.WriteString(headerCellMark)
	}
	x.out.WriteString(widthXML("tcW", widths))
	if cell.columns > 1 {
		fmt.Fprintf(&x.out, `<w:gridSpan w:val="%d"/>`, cell.columns)
	}
	if cell.node == nil {
		x.out.WriteString("<w:vMerge/></w:tcPr>" + coveredCellBody)
		return
	}
	if cell.node.rows() > 1 {
		x.out.WriteString(`<w:vMerge w:val="restart"/>`)
	}
	if shade := cell.node.attrs().Background; shade != "" {
		fmt.Fprintf(&x.out, `<w:shd w:val="clear" w:color="auto" w:fill="%s"/>`, wordColor(shade))
	}
	x.out.WriteString("</w:tcPr>")
	x.blocks(cell.node.Content, place{header: header})
	x.out.WriteString("</w:tc>")
}
