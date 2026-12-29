package canvasdoc

import (
	"reflect"
	"regexp"
	"strconv"
	"strings"
)

type builder struct {
	spaceAfter     float64
	im             *importer
	part           partContext
	list           []Element
	started        bool
	seenList       map[string]bool
	inCell         bool
	topLevel       bool
	border         *drawnBorder
	styled         bool
	bordersChanged bool
}

type drawnBorder struct {
	asWritten   ParagraphBorder
	shown       *ParagraphBorder
	left, right float64
}

func newBuilder(im *importer, part partContext) *builder {
	return &builder{im: im, part: part, seenList: map[string]bool{}}
}

func (b *builder) finish() []Element {
	if b.list == nil {
		b.paragraph(&node{name: "p"})
	}
	return b.list
}

func (b *builder) block(n *node) {
	switch n.name {
	case "p":
		b.paragraph(n)
	case "tbl":
		if b.inCell {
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
	case "ins", "moveTo", "customXml", "smartTag", "sdtContent":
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

func (b *builder) resolve(n *node) (paragraphProps, runProps, int) {
	s := b.im.styles
	pPr := n.child("pPr")
	chain := s.chain(cmpOr(pPr.childVal("pStyle"), s.defaultParagraph))
	var run runProps
	s.applyRun(&run, s.defaultRun)
	for _, layer := range b.im.tableText {
		s.applyRun(&run, layer.child("rPr"))
	}
	for _, st := range chain {
		s.applyRun(&run, st.run)
	}
	run.size = cmpOr(run.size, round(10*pixelsPerPoint))
	var p paragraphProps
	applyParagraph(&p, s.defaultPara)
	for _, layer := range b.im.tableText {
		applyParagraph(&p, layer.child("pPr"))
	}
	heading := 0
	for _, st := range chain {
		applyParagraph(&p, st.paragraph)
		if v := headingLevel(st.name); v > 0 {
			heading = v
		}
	}
	direct := paragraphProps{}
	applyParagraph(&direct, pPr)
	numID, level := cmpOr(direct.numID, p.numID), 0
	if p.level != nil {
		level = *p.level
	}
	if direct.level != nil {
		level = *direct.level
	}
	if l, ok := b.im.numbering.levels[numID][level]; ok && numID != "0" {
		applyParagraph(&p, l.paragraph)
	}
	applyParagraph(&p, pPr)
	p.numID, p.level = numID, &level
	if heading == 0 && p.outline != nil && *p.outline >= 0 && *p.outline < 6 && len(chain) > 0 {
		heading = *p.outline + 1
	}
	return p, run, heading
}

func headingLevel(name string) int {
	rest, ok := strings.CutPrefix(strings.ToLower(name), "heading ")
	if !ok {
		return 0
	}
	v, err := strconv.Atoi(rest)
	if err != nil || v < 1 || v > 9 {
		return 0
	}
	return min(v, 6)
}

var titleLevels = []string{"", "first", "second", "third", "fourth", "fifth", "sixth"}

func (b *builder) paragraph(n *node) {
	b.im.count(1)
	props, run, heading := b.resolve(n)
	pPr := n.child("pPr")
	w := &runWriter{b: b, base: run, markGroups: b.im.comments.continued()}
	w.inline(n.children, run)
	w.dropUnfinishedFields()
	w.flush()
	content := groupLinks(w.out)
	if len(content) == 1 && content[0].ImgDisplay == "block" {
		content[0].ImgDisplay = ""
	}

	mark := run
	b.im.styles.applyRun(&mark, pPr.child("rPr"))
	template := Element{Paragraph: props.finish(b.im.innerPx)}
	inList := props.numID != "" && props.numID != "0" &&
		template.applyList(props.numID, *props.level, b.im.numbering.levels[props.numID])

	sect := pPr.child("sectPr")
	if !b.topLevel && sect != nil {
		b.im.loneSections = append(b.im.loneSections, sect)
		b.im.lose(LossSectionLayout)
		sect = nil
	}
	if sect == nil || len(content) > 0 {
		var border *ParagraphBorder
		if props.borders != nil {
			border = b.im.paragraphBorder(props.borders)
		}
		b.emitParagraph(content, template, paragraphMark{lines: &props, run: mark, border: border, heading: heading, inList: inList, groups: w.markGroups,
			style: b.contextStyle(n, &props, heading)})
	}
	if sect != nil {
		b.list = append(b.list, Element{Type: TypeSection, Value: "\n"})
		b.im.sections = append(b.im.sections, section{props: sect, breakIndex: len(b.list) - 1})
		b.started, b.spaceAfter, b.border = true, 0, nil
	}
}

func firstStyled(list []Element) *Element {
	for i := range list {
		if len(list[i].ValueList) > 0 {
			return firstStyled(list[i].ValueList)
		}
		if list[i].Size > 0 {
			return &list[i]
		}
	}
	return nil
}

func stamp(list []Element, t *Element) {
	for i := range list {
		e := &list[i]
		e.Paragraph = t.Paragraph
		e.ListID, e.ListType, e.ListStyle, e.ListLevel = t.ListID, t.ListType, t.ListStyle, t.ListLevel
		e.ListFormat, e.ListNumberStyle, e.ListBulletChar, e.ListStartValue = t.ListFormat, t.ListNumberStyle, t.ListBulletChar, t.ListStartValue
		stamp(e.ValueList, t)
	}
}

func (b *builder) joinBorder(p *Paragraph, border *ParagraphBorder) *ParagraphBorder {
	if border == nil {
		b.border = nil
		return nil
	}
	shown := *border
	previous := b.border
	b.border = &drawnBorder{asWritten: *border, shown: &shown, left: p.Indent, right: p.RightIndent}
	if previous != nil && border.Between == nil && reflect.DeepEqual(previous.asWritten, *border) && previous.left == p.Indent && previous.right == p.RightIndent {
		previous.shown.Bottom, shown.Top = nil, nil
	}
	return &shown
}

type paragraphMark struct {
	lines   *paragraphProps
	run     runProps
	border  *ParagraphBorder
	heading int
	inList  bool
	groups  []string
	style   string
}

var notInStyleName = regexp.MustCompile(`[^A-Za-z0-9]`)

func isBuiltInStyle(id string) bool {
	return id == "" || id == "Normal" || strings.HasPrefix(id, "Heading")
}

func (b *builder) contextStyle(n *node, props *paragraphProps, heading int) string {
	id := n.child("pPr").childVal("pStyle")
	if !props.Contextual || heading > 0 || id == b.im.styles.defaultParagraph {
		return ""
	}
	id = truncate(notInStyleName.ReplaceAllString(id, ""), maxStyleName)
	if isBuiltInStyle(id) {
		return ""
	}
	return id
}

func (e *Element) setStyle(id string) {
	if id == "" {
		return
	}
	if e.Extension == nil {
		e.Extension = &Extension{}
	}
	e.Extension.WordStyle = id
}

func (b *builder) emitParagraph(content []Element, template Element, of paragraphMark) {
	heading, inList := of.heading, of.inList
	template.SpaceBefore, b.spaceAfter = round(max(template.SpaceBefore-b.spaceAfter, 0)), template.SpaceAfter
	mark := template
	mark.Value, mark.Font, mark.Size = paragraphStart, of.run.font, of.run.size
	if first := firstStyled(content); first != nil {
		mark.Font, mark.Size = first.Font, first.Size
	}
	of.lines.applyLines(&mark.Paragraph, mark.Font, mark.Size)
	template.Paragraph = mark.Paragraph
	border := b.joinBorder(&mark.Paragraph, of.border)
	stamp(content, &template)
	if heading > 0 {
		mark.Bold = new(false)
	}
	mark.GroupIDs, mark.ParagraphBorder = of.groups, border
	mark.setStyle(of.style)
	switch {
	case b.started || inList:
		content = append([]Element{mark}, content...)
	case len(content) == 0:
		mark.Value = ""
		content = []Element{mark}
	default:
		content[0].ParagraphBorder = border
		content[0].setStyle(of.style)
	}
	b.started = true
	if heading > 0 {
		b.list = append(b.list, Element{Type: TypeTitle, Value: "", Level: titleLevels[heading], ValueList: content})
		if inList {
			b.seenList[template.ListID] = true
		}
		return
	}
	if !inList {
		b.list = append(b.list, content...)
		return
	}
	if last := len(b.list) - 1; last >= 0 {
		prev := &b.list[last]
		if prev.Type == TypeList && prev.ListID == template.ListID && prev.ListType == template.ListType && prev.ListStyle == template.ListStyle {
			prev.ValueList = append(prev.ValueList, content...)
			return
		}
	}
	b.list = append(b.list, Element{Type: TypeList, Value: "", ListID: template.ListID, ListType: template.ListType,
		ListStyle: template.ListStyle, ListContinuation: b.seenList[template.ListID], ValueList: content})
	b.seenList[template.ListID] = true
}
