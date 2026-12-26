package canvasdoc

import (
	"archive/zip"
	"bytes"
	"context"
	"encoding/xml"
	"errors"
	"fmt"
	"maps"
	"math"
	"slices"
	"strconv"
	"strings"
)

const (
	wordNamespaces = ` xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"` +
		` xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"` +
		` xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"` +
		` xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"` +
		` xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"`
	relationshipBase = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/"
	xmlHeader        = xml.Header
	wordContentBase  = "application/vnd.openxmlformats-officedocument.wordprocessingml."
)

type exporter struct {
	ctx             context.Context
	seen            int
	doc             Document
	pictures        map[string]Picture
	comments        *commentWriter
	files           map[string][]byte
	overrides       map[string]string
	noteIDs         map[string]int
	lists           map[string]*exportedList
	listOrder       []string
	listNumbers     numberSet
	drawings        int
	missingPictures int
	written         int
	err             error
	styles          map[string]bool
}

const (
	maxExportedStyles = 1000
	MaxExportedXML    = 128 << 20
)

var ErrExportTooLarge = errors.New("canvasdoc: the exported document is too large")

func (x *exporter) stopped() bool {
	if x.err == nil {
		x.err = x.ctx.Err()
	}
	return x.err != nil
}

func (w *partWriter) full() bool {
	if w.x.err == nil && w.x.written+w.out.Len() > MaxExportedXML {
		w.x.err = ErrExportTooLarge
	}
	return w.x.err != nil
}

func (w *partWriter) stopped() bool { return w.full() || w.x.stopped() }

func (x *exporter) useStyle(id string) bool {
	if x.styles[id] {
		return true
	}
	if isBuiltInStyle(id) || !wordStyleName.MatchString(id) || len(x.styles) >= maxExportedStyles {
		return false
	}
	if x.styles == nil {
		x.styles = map[string]bool{}
	}
	x.styles[id] = true
	return true
}

type exportedList struct {
	id     int
	levels map[int]Element
}

type partWriter struct {
	spaceAfter     float64
	x              *exporter
	name           string
	rels           []string
	out            strings.Builder
	open           bool
	inTitle        int
	commentable    bool
	started        []string
	reached        map[string]int
	firstParagraph int
}

func Export(ctx context.Context, doc Document, pictures map[string]Picture, comments []Comment) ([]byte, error) {
	data, _, err := ExportWithLosses(ctx, doc, pictures, comments)
	return data, err
}

func ExportWithLosses(ctx context.Context, doc Document, pictures map[string]Picture, comments []Comment) ([]byte, map[string]int, error) {
	x := &exporter{ctx: ctx, doc: doc, pictures: pictures, comments: newCommentWriter(comments), files: map[string][]byte{},
		overrides: map[string]string{}, noteIDs: map[string]int{}, lists: map[string]*exportedList{}}
	for kind, notes := range map[string]map[string][]Element{"footnote": doc.Data.Footnotes, "endnote": doc.Data.Endnotes} {
		var numbers numberSet
		for _, id := range noteOrder(doc.Data.Main, notes) {
			x.noteIDs[id] = numbers.assign(id, notePrefix(kind))
		}
	}
	main := x.part("document")
	main.commentable = true
	main.root(doc.Data.Main)
	if main.out.Len() == 0 {
		main.startParagraph(&Element{})
	}
	bands := x.bands(main)
	x.notes(main)
	body := main.finish()
	x.commentParts(main)
	main.relate("styles", "styles.xml", false)
	main.relate("numbering", "numbering.xml", false)
	main.relate("settings", "settings.xml", false)
	x.files["word/document.xml"] = document("document", "<w:body>"+body+x.sectionProperties(doc.Options.PaperDirection, x.lastSectionKind(), bands)+"</w:body>")
	x.overrides["/word/document.xml"] = wordContentBase + "document.main+xml"
	x.files["word/_rels/document.xml.rels"] = relationships(main.rels)
	x.static()
	if x.err == nil && x.written > MaxExportedXML {
		x.err = ErrExportTooLarge
	}
	if x.stopped() {
		return nil, nil, x.err
	}
	data, err := x.zip()
	return data, x.losses(), err
}

func (x *exporter) losses() map[string]int {
	out := map[string]int{}
	if n := x.comments.unplaced(); n > 0 {
		out[LossCommentPosition] = n
	}
	if x.missingPictures > 0 {
		out[LossDrawing] = x.missingPictures
	}
	return out
}

func (x *exporter) lastSectionKind() string {
	for i := len(x.doc.Data.Main) - 1; i >= 0; i-- {
		if e := &x.doc.Data.Main[i]; e.Type == TypeSection {
			return cmpOr(e.SectionBreakType, "nextPage")
		}
	}
	return ""
}

func document(root, inner string) []byte {
	return []byte(xml.Header + "<w:" + root + wordNamespaces + ">" + inner + "</w:" + root + ">")
}

func relationships(rels []string) []byte {
	return []byte(xml.Header + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` + strings.Join(rels, "") + `</Relationships>`)
}

func escape(s string) string {
	var b bytes.Buffer
	_ = xml.EscapeText(&b, []byte(s))
	return b.String()
}

func (x *exporter) part(name string) *partWriter {
	return &partWriter{x: x, name: name, reached: map[string]int{}}
}

func (w *partWriter) relate(kind, target string, external bool) string {
	return w.relateType(relationshipBase+kind, target, external)
}

func (w *partWriter) relateType(kind, target string, external bool) string {
	id := "rId" + strconv.Itoa(len(w.rels)+1)
	mode := ""
	if external {
		mode = ` TargetMode="External"`
	}
	w.rels = append(w.rels, fmt.Sprintf(`<Relationship Id="%s" Type="%s" Target="%s"%s/>`, id, kind, escape(target), mode))
	return id
}

func (x *exporter) bands(main *partWriter) string {
	var out strings.Builder
	d := x.doc.Data
	for _, band := range []struct {
		root, kind, name string
		list             []Element
	}{
		{"hdr", "header", "default", d.Header}, {"hdr", "header", "first", d.HeaderFirst}, {"hdr", "header", "even", d.HeaderEven},
		{"ftr", "footer", "default", d.Footer}, {"ftr", "footer", "first", d.FooterFirst}, {"ftr", "footer", "even", d.FooterEven},
	} {
		if len(band.list) == 0 {
			continue
		}
		file := band.kind + "-" + band.name + ".xml"
		w := x.part(file)
		w.root(band.list)
		x.files["word/"+file] = document(band.root, w.finish())
		x.files["word/_rels/"+file+".rels"] = relationships(w.rels)
		x.overrides["/word/"+file] = wordContentBase + band.kind + "+xml"
		fmt.Fprintf(&out, `<w:%sReference w:type="%s" r:id="%s"/>`, band.kind, band.name, main.relate(band.kind, file, false))
	}
	return out.String()
}

func toTwips(px float64) int { return int(math.Round(px * twipsPerPixel)) }

func (x *exporter) sectionProperties(direction, kind, bands string) string {
	o := x.doc.Options
	width, height := cmpOr(o.Width, 794), cmpOr(o.Height, 1123)
	margins := [4]float64{96, 96, 96, 96}
	if o.Margins != nil {
		margins = *o.Margins
	}
	orient := ""
	if direction == "horizontal" {
		width, height, orient = height, width, ` w:orient="landscape"`
		margins = [4]float64{margins[1], margins[2], margins[3], margins[0]}
	}
	header, footer := 47.0, 47.0
	title := ""
	if o.Header != nil {
		header = o.Header.Top
		if o.Header.FirstPageEnabled {
			title = "<w:titlePg/>"
		}
	}
	if o.Footer != nil {
		footer = o.Footer.Bottom
	}
	if kind != "" {
		kind = `<w:type w:val="` + kind + `"/>`
	}
	return fmt.Sprintf(`<w:sectPr>%s%s<w:pgSz w:w="%d" w:h="%d"%s/><w:pgMar w:top="%d" w:right="%d" w:bottom="%d" w:left="%d" w:header="%d" w:footer="%d" w:gutter="0"/>%s</w:sectPr>`,
		bands, kind, toTwips(width), toTwips(height), orient, toTwips(margins[0]), toTwips(margins[1]), toTwips(margins[2]), toTwips(margins[3]),
		toTwips(header), toTwips(footer), title)
}

func isPlain(kind string) bool { return kind == "" || kind == TypeText }

func breaksFirst(list []Element) bool {
	if len(list) == 0 || list[0].Type == TypeList {
		return false
	}
	if containerTypes[list[0].Type] {
		return breaksFirst(list[0].ValueList)
	}
	return isPlain(list[0].Type) && strings.HasPrefix(list[0].Value, paragraphStart)
}

func (w *partWriter) root(list []Element) {
	if breaksFirst(list) {
		w.startParagraph(&Element{Font: list[0].Font, Size: list[0].Size})
	}
	w.elements(withLeadingMark(list))
}

func withLeadingMark(list []Element) []Element {
	if len(list) < 2 || !isPlain(list[0].Type) || list[0].Value != zeroWidth || list[1].Type == TypeTable || containerTypes[list[1].Type] || startsParagraph(list[1:]) {
		return list
	}
	mark := list[1]
	mark.Type, mark.Value, mark.GroupIDs, mark.ParagraphBorder = "", zeroWidth, nil, list[0].ParagraphBorder
	mark.ParagraphShading = cmpOr(list[0].ParagraphShading, mark.ParagraphShading)
	return append([]Element{mark}, list[1:]...)
}

func (w *partWriter) elements(list []Element) {
	for i := range list {
		if w.x.seen++; w.full() || w.x.seen%256 == 0 && w.stopped() {
			return
		}
		w.elementAt(list, i)
	}
}

func (w *partWriter) elementAt(list []Element, i int) {
	e := &list[i]
	switch e.Type {
	case TypeTitle:
		w.inTitle = slices.Index(titleLevels, e.Level)
		if !startsParagraph(e.ValueList) && w.open {
			w.closeParagraph()
		}
		w.elements(e.ValueList)
		w.closeParagraph()
		w.inTitle = 0
	case TypeList:
		w.elements(listed(e))
		w.closeParagraph()
	case TypeTable:
		w.closeParagraph()
		w.table(e)
		if i == len(list)-1 {
			w.out.WriteString("<w:p/>")
		}
	case TypeSection:
		w.section(list, i)
	case TypePageBreak:
		w.ensure(e)
		w.out.WriteString(`<w:r><w:br w:type="page"/></w:r>`)
	case TypeHyperlink:
		w.link(e)
	case TypeSeparator:
		w.closeParagraph()
		w.out.WriteString(`<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="auto"/></w:pBdr></w:pPr></w:p>`)
	default:
		w.text(e)
	}
}

func startsParagraph(list []Element) bool {
	return len(list) > 0 && isPlain(list[0].Type) && (strings.HasPrefix(list[0].Value, paragraphStart) || strings.HasPrefix(list[0].Value, zeroWidth))
}

func listed(e *Element) []Element {
	out := slices.Clone(e.ValueList)
	for i := range out {
		out[i].ListID, out[i].ListType = cmpOr(out[i].ListID, e.ListID), cmpOr(out[i].ListType, e.ListType)
		out[i].ListStyle, out[i].ListLevel = cmpOr(out[i].ListStyle, e.ListStyle), cmpOr(out[i].ListLevel, max(e.ListLevel, 1))
	}
	if !startsParagraph(out) && len(out) > 0 {
		mark := out[0]
		mark.Type, mark.Value = "", paragraphStart
		out = append([]Element{mark}, out...)
	}
	return out
}

func (w *partWriter) section(list []Element, i int) {
	kind := "nextPage"
	for j := i - 1; j >= 0; j-- {
		if list[j].Type == TypeSection {
			kind = cmpOr(list[j].SectionBreakType, kind)
			break
		}
	}
	direction := cmpOr(list[i].PaperDirection, w.x.doc.Options.PaperDirection)
	w.closeParagraph()
	w.out.WriteString("<w:p><w:pPr>" + w.x.sectionProperties(direction, kind, "") + "</w:pPr></w:p>")
	w.spaceAfter = 0
}

func (w *partWriter) closeParagraph() {
	if !w.open {
		return
	}
	w.out.WriteString("</w:p>")
	w.open = false
}

func (w *partWriter) ensure(e *Element) {
	if !w.open {
		w.startParagraph(e)
	}
}

func (w *partWriter) startParagraph(e *Element) {
	w.closeParagraph()
	w.out.WriteString("<w:p>" + w.paragraphProperties(e))
	w.open = true
	if w.firstParagraph == 0 {
		w.firstParagraph = w.out.Len()
	}
}

func (w *partWriter) paragraphProperties(e *Element) string {
	var b strings.Builder
	p := &e.Paragraph
	if w.inTitle > 0 {
		fmt.Fprintf(&b, `<w:pStyle w:val="Heading%d"/>`, w.inTitle)
	} else if e.Extension != nil && w.x.useStyle(e.Extension.WordStyle) {
		fmt.Fprintf(&b, `<w:pStyle w:val="%s"/>`, e.Extension.WordStyle)
	}
	if p.KeepWithNext {
		b.WriteString("<w:keepNext/>")
	}
	if p.KeepLines {
		b.WriteString("<w:keepLines/>")
	}
	if p.PageBreakBefore {
		b.WriteString("<w:pageBreakBefore/>")
	}
	if e.ListID != "" {
		fmt.Fprintf(&b, `<w:numPr><w:ilvl w:val="%d"/><w:numId w:val="%d"/></w:numPr>`, min(max(e.ListLevel, 1), maxListLevel)-1, w.x.list(e))
	}
	b.WriteString(paragraphBorders(p.ParagraphBorder))
	if p.ParagraphShading != "" {
		fmt.Fprintf(&b, `<w:shd w:val="clear" w:color="auto" w:fill="%s"/>`, wordColor(p.ParagraphShading))
	}
	if len(p.TabStops) > 0 {
		b.WriteString("<w:tabs>")
		for _, t := range p.TabStops {
			leader := map[string]string{"dot": "dot", "dash": "hyphen", "line": "underscore", "heavyDot": "middleDot"}[t.Leader]
			fmt.Fprintf(&b, `<w:tab w:val="%s" w:leader="%s" w:pos="%d"/>`, t.Type, cmpOr(leader, "none"), toTwips(t.Position))
		}
		b.WriteString("</w:tabs>")
	}
	b.WriteString(spacing(p, e.Font, w.spaceAfter))
	w.spaceAfter = p.SpaceAfter
	if p.Indent != 0 || p.RightIndent != 0 || p.FirstLineIndent != 0 {
		fmt.Fprintf(&b, `<w:ind w:left="%d" w:right="%d"`, toTwips(p.Indent*indentUnit), toTwips(p.RightIndent*indentUnit))
		if p.FirstLineIndent < 0 {
			fmt.Fprintf(&b, ` w:hanging="%d"/>`, toTwips(-p.FirstLineIndent*indentUnit))
		} else {
			fmt.Fprintf(&b, ` w:firstLine="%d"/>`, toTwips(p.FirstLineIndent*indentUnit))
		}
	}
	if p.Contextual {
		b.WriteString("<w:contextualSpacing/>")
	}
	if align := map[string]string{"center": "center", "right": "right", "alignment": "both", "justify": "both", "left": "left"}[p.RowFlex]; align != "" {
		b.WriteString(`<w:jc w:val="` + align + `"/>`)
	}
	b.WriteString(w.runProperties(e))
	return "<w:pPr>" + b.String() + "</w:pPr>"
}

func borderLineXML(name, color string, width float64, style string, space int) string {
	if color == "" {
		color = "auto"
	} else {
		color = wordColor(color)
	}
	kind := map[string]string{"dashed": "dashed", "dotted": "dotted", "double": "double"}[style]
	return fmt.Sprintf(`<w:%s w:val="%s" w:sz="%d" w:space="%d" w:color="%s"/>`, name, cmpOr(kind, "single"), lineEighths(width), space, color)
}

func paragraphBorders(b *ParagraphBorder) string {
	if b == nil || b.empty() {
		return ""
	}
	padding := [4]float64{}
	if b.Padding != nil {
		padding = *b.Padding
	}
	out := "<w:pBdr>"
	for _, side := range []struct {
		name  string
		line  *BorderSide
		space float64
	}{{"top", b.Top, padding[0]}, {"left", b.Left, padding[3]}, {"bottom", b.Bottom, padding[2]}, {"right", b.Right, padding[1]}, {"between", b.Between, 0}} {
		if side.line != nil {
			out += borderLineXML(side.name, side.line.Color, side.line.Width, side.line.Style, int(math.Round(side.space/pixelsPerPoint)))
		}
	}
	return out + "</w:pBdr>"
}

func spacing(p *Paragraph, font string, previousAfter float64) string {
	line, rule := 240, "auto"
	switch {
	case p.ExactLineHeight > 0:
		line, rule = toTwips(p.ExactLineHeight), "exact"
	case p.MinLineHeight > 0:
		line, rule = toTwips(p.MinLineHeight), "atLeast"
	case p.RowMargin != nil && *p.RowMargin >= 1:
		line = int(math.Round(240 * (*p.RowMargin - 1 + editorGlyphBox) / lineRatio(font)))
	}
	before := p.SpaceBefore
	if before > 0 {
		before += previousAfter
	}
	return fmt.Sprintf(`<w:spacing w:before="%d" w:after="%d" w:line="%d" w:lineRule="%s"/>`,
		toTwips(before*spacingUnit), toTwips(p.SpaceAfter*spacingUnit), line, rule)
}

func wordColor(c string) string {
	if hexColorValue.MatchString(c) {
		return strings.ToUpper(c[1:])
	}
	parts := strings.Split(strings.TrimSuffix(c[strings.Index(c, "(")+1:], ")"), ",")
	if len(parts) < 3 {
		return "000000"
	}
	out := ""
	for _, p := range parts[:3] {
		n, _ := strconv.Atoi(strings.TrimSpace(p))
		out += fmt.Sprintf("%02X", min(max(n, 0), 255))
	}
	return out
}

func (w *partWriter) runProperties(e *Element) string {
	var b strings.Builder
	o := w.x.doc.Options
	b.WriteString(fontXML(cmpOr(e.Font, o.DefaultFont)))
	bold := w.inTitle > 0
	if e.Bold != nil {
		bold = *e.Bold
	}
	if bold {
		b.WriteString("<w:b/>")
	} else if w.inTitle > 0 {
		b.WriteString(`<w:b w:val="0"/>`)
	}
	if e.Italic {
		b.WriteString("<w:i/>")
	}
	if e.Strikeout {
		b.WriteString("<w:strike/>")
	}
	if e.Color != "" {
		fmt.Fprintf(&b, `<w:color w:val="%s"/>`, wordColor(e.Color))
	}
	size := e.Size
	if size == 0 && w.inTitle > 0 {
		size = titleSizes[w.inTitle]
	}
	fmt.Fprintf(&b, `<w:sz w:val="%d"/>`, max(halfPoints(cmpOr(size, cmpOr(o.DefaultSize, 16))), 1))
	if e.Underline != nil && *e.Underline {
		b.WriteString(`<w:u w:val="single"/>`)
	} else if e.Underline != nil {
		b.WriteString(`<w:u w:val="none"/>`)
	}
	if e.Highlight != "" {
		fmt.Fprintf(&b, `<w:shd w:val="clear" w:color="auto" w:fill="%s"/>`, wordColor(e.Highlight))
	}
	switch e.Type {
	case TypeSuperscript, TypeNoteRef:
		b.WriteString(`<w:vertAlign w:val="superscript"/>`)
	case TypeSubscript:
		b.WriteString(`<w:vertAlign w:val="subscript"/>`)
	}
	return "<w:rPr>" + b.String() + "</w:rPr>"
}

func fontXML(name string) string {
	if name == "" {
		return ""
	}
	return fmt.Sprintf(`<w:rFonts w:ascii="%[1]s" w:hAnsi="%[1]s" w:cs="%[1]s"/>`, escape(name))
}

var titleSizes = []float64{0, 26, 24, 22, 20, 18, 16}

func (w *partWriter) text(e *Element) {
	if !isPlain(e.Type) && e.Type != TypeSuperscript && e.Type != TypeSubscript {
		w.ensure(e)
		w.openGroups(e.GroupIDs)
		w.inlineObject(e)
		w.reachGroups(e.GroupIDs)
		return
	}
	if e.Value == "" {
		w.ensure(e)
		return
	}
	for i, line := range lines(e) {
		if i%256 == 255 && w.stopped() {
			return
		}
		if i > 0 {
			w.startParagraph(e)
			w.openGroups(e.GroupIDs)
			w.reachGroups(e.GroupIDs)
		}
		if line != "" {
			w.ensure(e)
			w.line(e, line)
		}
	}
}

func lines(e *Element) []string {
	return strings.Split(strings.ReplaceAll(e.Value, zeroWidth, paragraphStart), paragraphStart)
}

var softBreaks = strings.NewReplacer("\v", " ", "\f", " ")

func (w *partWriter) line(e *Element, line string) {
	w.openGroups(e.GroupIDs)
	if e.PageNumberKind != "" {
		instruction := map[string]string{"pageNo": "PAGE", "pageCount": "NUMPAGES"}[e.PageNumberKind]
		instruction += map[string]string{"roman-upper": ` \* ROMAN`, "roman-lower": ` \* roman`}[e.PageNumberFormat]
		fmt.Fprintf(&w.out, `<w:fldSimple w:instr=" %s "><w:r>%s<w:t>1</w:t></w:r></w:fldSimple>`, instruction, w.runProperties(e))
	} else {
		fmt.Fprintf(&w.out, `<w:r>%s<w:t xml:space="preserve">%s</w:t></w:r>`, w.runProperties(e), escape(softBreaks.Replace(line)))
	}
	w.reachGroups(e.GroupIDs)
}

func (w *partWriter) inlineObject(e *Element) {
	switch e.Type {
	case TypeTab:
		w.out.WriteString("<w:r>" + w.runProperties(e) + "<w:tab/></w:r>")
	case TypeLineBreak:
		w.out.WriteString("<w:r>" + w.runProperties(e) + "<w:br/></w:r>")
	case TypeNoteRef:
		fmt.Fprintf(&w.out, `<w:r>%s<w:%sReference w:id="%d"/></w:r>`, w.runProperties(e), e.NoteType, w.x.noteIDs[e.NoteID])
	case TypeImage:
		w.image(e)
	}
}

func (w *partWriter) link(e *Element) {
	id, inside := "", false
	leave := func() {
		if inside {
			w.out.WriteString("</w:hyperlink>")
			inside = false
		}
	}
	for i := range e.ValueList {
		child := e.ValueList[i]
		child.Color = cmpOr(child.Color, linkColor)
		if child.Underline == nil {
			child.Underline = new(true)
		}
		for n, line := range lines(&child) {
			if n%256 == 255 && w.stopped() {
				return
			}
			if n > 0 {
				leave()
				w.startParagraph(&e.ValueList[i])
			}
			if line == "" {
				continue
			}
			w.ensure(&e.ValueList[i])
			if !inside {
				if id == "" {
					id = w.relate("hyperlink", e.URL, true)
				}
				fmt.Fprintf(&w.out, `<w:hyperlink r:id="%s">`, id)
				inside = true
			}
			w.line(&child, line)
		}
	}
	leave()
}

func (w *partWriter) image(e *Element) {
	picture, ok := w.x.pictures[e.Value]
	if !ok {
		w.x.missingPictures++
		return
	}
	w.x.files["word/media/"+e.Value] = picture.Bytes
	w.x.drawings++
	alt := ""
	if e.Extension != nil {
		alt = e.Extension.Alt
	}
	cx, cy := emu(e.Width), emu(e.Height)
	graphic := fmt.Sprintf(`<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="%[1]d" name="%[2]s"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="%[3]s"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="%[4]d" cy="%[5]d"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic>`,
		w.x.drawings, e.Value, w.relate("image", "media/"+e.Value, false), cx, cy)
	common := fmt.Sprintf(`<wp:docPr id="%d" name="Picture %d" descr="%s"/><wp:cNvGraphicFramePr/>`, w.x.drawings, w.x.drawings, escape(alt))
	if e.ImgDisplay == "block" {
		w.out.WriteString(anchored(e, &FloatPosition{}, cx, cy, common+graphic))
		return
	}
	if p := e.ImgFloatPosition; p != nil && (e.ImgDisplay == "surround" || strings.HasPrefix(e.ImgDisplay, "float")) {
		w.out.WriteString(anchored(e, p, cx, cy, common+graphic))
		return
	}
	fmt.Fprintf(&w.out, `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="%d" cy="%d"/>%s%s</wp:inline></w:drawing></w:r>`, cx, cy, common, graphic)
}

func emu(px float64) int { return int(math.Round(px * emuPerPixel)) }

func anchored(e *Element, p *FloatPosition, cx, cy int, inner string) string {
	axis := func(name, relative, fallback, align string, offset *float64) string {
		position := "<wp:posOffset>0</wp:posOffset>"
		if align != "" {
			position = "<wp:align>" + align + "</wp:align>"
		} else if offset != nil {
			position = fmt.Sprintf("<wp:posOffset>%d</wp:posOffset>", emu(*offset))
		}
		return fmt.Sprintf(`<wp:position%s relativeFrom="%s">%s</wp:position%s>`, name, cmpOr(relative, fallback), position, name)
	}
	wrap := "<wp:wrapNone/>"
	if e.ImgDisplay == "surround" {
		wrap = `<wp:wrapSquare wrapText="` + cmpOr(p.WrapText, "bothSides") + `"/>`
	}
	if e.ImgDisplay == "block" {
		wrap = "<wp:wrapTopAndBottom/>"
	}
	behind := "0"
	if e.ImgDisplay == "float-bottom" {
		behind = "1"
	}
	return fmt.Sprintf(`<w:r><w:drawing><wp:anchor distT="%d" distB="%d" distL="%d" distR="%d" simplePos="0" relativeHeight="251658240" behindDoc="%s" locked="0" layoutInCell="1" allowOverlap="1"><wp:simplePos x="0" y="0"/>%s%s<wp:extent cx="%d" cy="%d"/>%s%s</wp:anchor></w:drawing></w:r>`,
		emu(p.DistTop), emu(p.DistBottom), emu(p.DistLeft), emu(p.DistRight), behind,
		axis("H", p.RelativeFromX, "column", p.AlignX, p.AnchorOffsetX), axis("V", p.RelativeFromY, "paragraph", p.AlignY, p.AnchorOffsetY), cx, cy, wrap, inner)
}

func (w *partWriter) table(e *Element) {
	line := func(name string, shown bool) string {
		if !shown {
			return `<w:` + name + ` w:val="nil"/>`
		}
		return borderLineXML(name, e.BorderColor, 0, "", 0)
	}
	outer := e.BorderType == "" || e.BorderType == "all" || e.BorderType == "external" || e.BorderType == "dash"
	inner := e.BorderType == "" || e.BorderType == "all" || e.BorderType == "internal" || e.BorderType == "dash"
	fmt.Fprintf(&w.out, `<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/><w:tblInd w:w="%d" w:type="dxa"/><w:tblBorders>%s%s%s%s%s%s</w:tblBorders><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>`,
		toTwips(e.TranslateX), line("top", outer), line("left", outer), line("bottom", outer), line("right", outer), line("insideH", inner), line("insideV", inner))
	for _, c := range e.Colgroup {
		fmt.Fprintf(&w.out, `<w:gridCol w:w="%d"/>`, toTwips(c.Width))
	}
	w.out.WriteString("</w:tblGrid>")
	w.spaceAfter = 0
	covered := map[int]coveredCell{}
	for _, tr := range e.TrList {
		if w.stopped() {
			return
		}
		w.tableRow(e, tr, covered)
	}
	w.out.WriteString("</w:tbl>")
}

type coveredCell struct{ rows, span int }

func (w *partWriter) tableRow(e *Element, tr TableRow, covered map[int]coveredCell) {
	fmt.Fprintf(&w.out, `<w:tr><w:trPr><w:cantSplit w:val="0"/><w:trHeight w:val="%d" w:hRule="atLeast"/>`, toTwips(min(tr.MinHeight, cmpOr(tr.Height, tr.MinHeight))))
	if tr.PagingRepeat {
		w.out.WriteString("<w:tblHeader/>")
	}
	w.out.WriteString("</w:trPr>")
	column := 0
	fillCovered := func() {
		for {
			c, ok := covered[column]
			if !ok {
				return
			}
			fmt.Fprintf(&w.out, `<w:tc><w:tcPr><w:gridSpan w:val="%d"/><w:vMerge/></w:tcPr><w:p/></w:tc>`, c.span)
			if c.rows--; c.rows <= 0 {
				delete(covered, column)
			} else {
				covered[column] = c
			}
			column += c.span
		}
	}
	for i := range tr.TdList {
		fillCovered()
		td := &tr.TdList[i]
		w.tableCell(e, td, column)
		if td.Rowspan > 1 && column < maxColumns {
			covered[column] = coveredCell{td.Rowspan - 1, td.Colspan}
		}
		column += td.Colspan
	}
	for column < len(e.Colgroup) {
		before := column
		fillCovered()
		if column == before {
			break
		}
	}
	w.out.WriteString("</w:tr>")
}

func (w *partWriter) tableCell(e *Element, td *TableCell, column int) {
	width := 0.0
	for i := column; i < min(column+td.Colspan, len(e.Colgroup)); i++ {
		width += e.Colgroup[i].Width
	}
	fmt.Fprintf(&w.out, `<w:tc><w:tcPr><w:tcW w:w="%d" w:type="dxa"/><w:gridSpan w:val="%d"/>`, toTwips(width), td.Colspan)
	if td.Rowspan > 1 {
		w.out.WriteString(`<w:vMerge w:val="restart"/>`)
	}
	if td.BorderTypes != nil {
		w.out.WriteString("<w:tcBorders>")
		for _, side := range []string{"top", "left", "bottom", "right"} {
			if slices.Contains(td.BorderTypes, side) {
				w.out.WriteString(borderLineXML(side, cmpOr(td.BorderColor, e.BorderColor), td.BorderWidth, td.BorderStyle, 0))
			} else {
				w.out.WriteString("<w:" + side + ` w:val="nil"/>`)
			}
		}
		w.out.WriteString("</w:tcBorders>")
	}
	if td.BackgroundColor != "" {
		fmt.Fprintf(&w.out, `<w:shd w:val="clear" w:color="auto" w:fill="%s"/>`, wordColor(td.BackgroundColor))
	}
	if p := td.Padding; p != nil {
		fmt.Fprintf(&w.out, `<w:tcMar><w:top w:w="%d" w:type="dxa"/><w:left w:w="%d" w:type="dxa"/><w:bottom w:w="%d" w:type="dxa"/><w:right w:w="%d" w:type="dxa"/></w:tcMar>`,
			toTwips(p[0]), toTwips(p[3]), toTwips(p[2]), toTwips(p[1]))
	}
	if align := map[string]string{"middle": "center", "bottom": "bottom"}[td.VerticalAlign]; align != "" {
		w.out.WriteString(`<w:vAlign w:val="` + align + `"/>`)
	}
	w.out.WriteString("</w:tcPr>")
	before := w.out.Len()
	w.spaceAfter = 0
	w.root(td.Value)
	w.closeParagraph()
	w.spaceAfter = 0
	if w.out.Len() == before {
		w.out.WriteString("<w:p/>")
	}
	w.out.WriteString("</w:tc>")
}

func (x *exporter) list(e *Element) int {
	l := x.lists[e.ListID]
	if l == nil {
		l = &exportedList{id: x.listNumbers.assign(e.ListID, "n"), levels: map[int]Element{}}
		x.lists[e.ListID] = l
		x.listOrder = append(x.listOrder, e.ListID)
	}
	level := min(max(e.ListLevel, 1), maxListLevel)
	if _, ok := l.levels[level]; !ok {
		l.levels[level] = *e
	}
	return l.id
}

func (x *exporter) numberingPart() []byte {
	var abstract, numbers strings.Builder
	formats := map[string]string{"decimal": "decimal", "lowerAlpha": "lowerLetter", "upperAlpha": "upperLetter", "lowerRoman": "lowerRoman", "upperRoman": "upperRoman"}
	for _, key := range x.listOrder {
		if x.written+abstract.Len() > MaxExportedXML {
			x.err = ErrExportTooLarge
			break
		}
		l := x.lists[key]
		fmt.Fprintf(&abstract, `<w:abstractNum w:abstractNumId="%d"><w:multiLevelType w:val="multilevel"/>`, l.id)
		for level := 1; level <= 9; level++ {
			e, used := l.levels[level]
			if !used {
				e = Element{ListType: "ol"}
			}
			format, text := formats[cmpOr(e.ListNumberStyle, e.ListStyle)], strings.ReplaceAll(e.ListFormat, "%N", "%"+strconv.Itoa(level))
			format = cmpOr(format, "decimal")
			if text == "" {
				text = "%" + strconv.Itoa(level) + "."
			}
			if e.ListType == "ul" {
				format, text = "bullet", cmpOr(e.ListBulletChar, []string{"•", "◦", "▪"}[(level-1)%3])
			}
			left, hanging := 720*level, 360
			fmt.Fprintf(&abstract, `<w:lvl w:ilvl="%d"><w:start w:val="%d"/><w:numFmt w:val="%s"/><w:lvlText w:val="%s"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="%d" w:hanging="%d"/></w:pPr></w:lvl>`,
				level-1, max(e.ListStartValue, 1), format, escape(text), left, hanging)
		}
		abstract.WriteString("</w:abstractNum>")
		fmt.Fprintf(&numbers, `<w:num w:numId="%[1]d"><w:abstractNumId w:val="%[1]d"/></w:num>`, l.id)
	}
	return document("numbering", abstract.String()+numbers.String())
}

func (x *exporter) notes(main *partWriter) {
	for _, kind := range []string{"footnote", "endnote"} {
		notes := x.doc.Data.Footnotes
		if kind == "endnote" {
			notes = x.doc.Data.Endnotes
		}
		if len(notes) == 0 {
			continue
		}
		w := x.part(kind + "s")
		w.commentable = true
		fmt.Fprintf(&w.out, `<w:%[1]s w:type="separator" w:id="-1"><w:p><w:r><w:separator/></w:r></w:p></w:%[1]s><w:%[1]s w:type="continuationSeparator" w:id="0"><w:p><w:r><w:continuationSeparator/></w:r></w:p></w:%[1]s>`, kind)
		for _, id := range noteOrder(x.doc.Data.Main, notes) {
			fmt.Fprintf(&w.out, `<w:%s w:id="%d">`, kind, x.noteIDs[id])
			first := &Element{}
			if len(notes[id]) > 0 {
				first = &notes[id][0]
			}
			w.spaceAfter = 0
			w.startParagraph(first)
			fmt.Fprintf(&w.out, `<w:r><w:rPr><w:vertAlign w:val="superscript"/></w:rPr><w:%sRef/></w:r><w:r><w:t xml:space="preserve"> </w:t></w:r>`, kind)
			list := slices.Clone(notes[id])
			if startsParagraph(list) {
				list[0].Value = strings.TrimLeft(list[0].Value, paragraphStart+zeroWidth)
			}
			w.elements(list)
			w.closeParagraph()
			fmt.Fprintf(&w.out, `</w:%s>`, kind)
		}
		x.files["word/"+kind+"s.xml"] = document(kind+"s", w.finish())
		x.files["word/_rels/"+kind+"s.xml.rels"] = relationships(w.rels)
		x.overrides["/word/"+kind+"s.xml"] = wordContentBase + kind + "s+xml"
		main.relate(kind+"s", kind+"s.xml", false)
	}
}

func (x *exporter) static() {
	var styles strings.Builder
	o := x.doc.Options
	font, size := fontXML(o.DefaultFont), max(halfPoints(cmpOr(o.DefaultSize, 16)), 1)
	fmt.Fprintf(&styles, `<w:docDefaults><w:rPrDefault><w:rPr>%s<w:sz w:val="%d"/></w:rPr></w:rPrDefault><w:pPrDefault/></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>`, font, size)
	for level := 1; level <= 6; level++ {
		fmt.Fprintf(&styles, `<w:style w:type="paragraph" w:styleId="Heading%[1]d"><w:name w:val="heading %[1]d"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:outlineLvl w:val="%[2]d"/></w:pPr><w:rPr><w:b/><w:sz w:val="%[3]d"/></w:rPr></w:style>`, level, level-1, int(titleSizes[level]/pixelsPerPoint*2))
	}
	for _, id := range slices.Sorted(maps.Keys(x.styles)) {
		fmt.Fprintf(&styles, `<w:style w:type="paragraph" w:customStyle="1" w:styleId="%[1]s"><w:name w:val="%[1]s"/><w:basedOn w:val="Normal"/></w:style>`, id)
	}
	x.files["word/styles.xml"] = document("styles", styles.String())
	x.overrides["/word/styles.xml"] = wordContentBase + "styles+xml"
	x.files["word/numbering.xml"] = x.numberingPart()
	x.overrides["/word/numbering.xml"] = wordContentBase + "numbering+xml"
	settings := `<w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat>`
	if o.Header != nil && o.Header.OddEvenEnabled {
		settings = "<w:evenAndOddHeaders/>" + settings
	}
	x.files["word/settings.xml"] = document("settings", settings)
	x.overrides["/word/settings.xml"] = wordContentBase + "settings+xml"
	x.files["_rels/.rels"] = relationships([]string{`<Relationship Id="rId1" Type="` + relationshipBase + `officeDocument" Target="word/document.xml"/>`})
	var types strings.Builder
	types.WriteString(xml.Header + `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>`)
	for _, mediaType := range slices.Sorted(maps.Keys(pictureExtensions)) {
		fmt.Fprintf(&types, `<Default Extension="%s" ContentType="%s"/>`, pictureExtensions[mediaType], mediaType)
	}
	for _, part := range slices.Sorted(maps.Keys(x.overrides)) {
		fmt.Fprintf(&types, `<Override PartName="%s" ContentType="%s"/>`, part, x.overrides[part])
	}
	types.WriteString("</Types>")
	x.files["[Content_Types].xml"] = []byte(types.String())
}

func (x *exporter) zip() ([]byte, error) {
	var out bytes.Buffer
	z := zip.NewWriter(&out)
	names := slices.Sorted(maps.Keys(x.files))
	slices.SortStableFunc(names, func(a, b string) int { return strings.Compare(firstPart(a), firstPart(b)) })
	for _, name := range names {
		if err := x.ctx.Err(); err != nil {
			return nil, err
		}
		f, err := z.Create(name)
		if err != nil {
			return nil, err
		}
		if _, err := f.Write(x.files[name]); err != nil {
			return nil, err
		}
	}
	if err := z.Close(); err != nil {
		return nil, err
	}
	return out.Bytes(), nil
}

func firstPart(name string) string {
	if name == "[Content_Types].xml" {
		return ""
	}
	return name
}
