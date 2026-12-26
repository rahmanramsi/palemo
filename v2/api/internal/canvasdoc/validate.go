package canvasdoc

import (
	"bytes"
	"encoding/json/jsontext"
	"encoding/json/v2"
	"errors"
	"fmt"
	"io"
	"math"
	"regexp"
	"slices"
	"strings"
	"unicode/utf8"

	"github.com/palemo/palemo/v2/api/internal/docx"
)

const (
	MaxJSONBytes      = 32 << 20
	presizedJSONBytes = 1 << 20
	MaxElements       = 200_000
	maxObjects        = 600_000
	maxArrays         = 1_000_000
	maxScalarEntries  = maxGroupIDs
	maxMergedCells    = 200_000
	MaxTextRunes      = 5_000_000
	maxValueRunes     = 200_000
	maxDepth          = 8
	maxRows           = 5000
	maxColumns        = 63
	maxNotes          = 2000
	maxGroupIDs       = 16
	maxAltRunes       = 1000
	maxPixels         = 20_000
	maxSteps          = 1000
	maxShortText      = 64
	maxBulletRunes    = 4
	maxStyleName      = 40
)

var ErrRejected = errors.New("canvasdoc: document not allowed")

var (
	hexColorValue = regexp.MustCompile(`^#[0-9A-Fa-f]{6}$`)
	rgbColorValue = regexp.MustCompile(`^rgba?\([0-9., ]{1,40}\)$`)
	pictureName   = regexp.MustCompile(`^[0-9a-f]{32}\.(png|jpg|gif|webp)$`)
	identifier    = regexp.MustCompile(`^[A-Za-z0-9_-]{1,64}$`)
	fontName      = regexp.MustCompile(`^[\p{L}\p{N} ,._'&()+-]{1,100}$`)
	versionValue  = regexp.MustCompile(`^[0-9A-Za-z.+-]{1,32}$`)
)

func ValidPictureName(name string) bool { return pictureName.MatchString(name) }

func setOf(values ...string) map[string]bool {
	out := map[string]bool{"": true}
	for _, v := range values {
		out[v] = true
	}
	return out
}

var (
	elementTypes = setOf(TypeText, TypeImage, TypeTable, TypeHyperlink, TypeSuperscript, TypeSubscript, TypeSeparator,
		TypePageBreak, TypeLineBreak, TypeSection, TypeTab, TypeTitle, TypeList, TypeNoteRef)
	linkTypes      = setOf(TypeText, TypeSuperscript, TypeSubscript)
	containerTypes = map[string]bool{TypeHyperlink: true, TypeTitle: true, TypeList: true}
	alignValues    = setOf("left", "center", "right", "alignment", "justify")
	levelValues    = setOf("first", "second", "third", "fourth", "fifth", "sixth")
	listTypes      = setOf("ul", "ol")
	listStyles     = setOf("disc", "circle", "square", "checkbox", "decimal", "lowerAlpha", "upperAlpha", "lowerRoman", "upperRoman", "legal")
	listNumbers    = setOf("decimal", "lowerAlpha", "upperAlpha", "lowerRoman", "upperRoman", "bullet")
	tabKinds       = map[string]bool{"left": true, "right": true, "center": true, "decimal": true, "bar": true}
	tabLeaders     = setOf("none", "dot", "dash", "line", "heavyDot")
	imageDisplays  = setOf("inline", "block", "surround", "float-top", "float-bottom")
	anchorNames    = setOf("left", "center", "right", "inside", "outside", "top", "bottom", "margin", "page", "column", "character",
		"leftMargin", "rightMargin", "insideMargin", "outsideMargin", "topMargin", "bottomMargin", "paragraph", "line",
		"wrapSquare", "bothSides", "largest")
	borderTypes   = setOf("all", "empty", "external", "internal", "dash")
	borderStyles  = setOf("solid", "dashed", "dotted")
	lineKinds     = setOf("solid", "dashed", "dotted", "double")
	cellSides     = map[string]bool{"top": true, "right": true, "bottom": true, "left": true}
	verticals     = setOf("top", "middle", "bottom")
	sectionKinds  = setOf("nextPage", "continuous", "evenPage", "oddPage")
	directions    = setOf("vertical", "horizontal")
	pageKinds     = setOf("pageNo", "pageCount")
	pageFormats   = setOf("arabic", "roman-upper", "roman-lower")
	noteTypes     = setOf("footnote", "endnote")
	wordStyleName = regexp.MustCompile(`^[A-Za-z0-9]{0,40}$`)
)

type validator struct {
	elements int
	merged   int
	runes    int
	pictures map[string]bool
	noteRefs map[string]bool
	groups   map[string]bool
}

type Checked struct {
	Document Document
	Pictures []string
	Groups   []string
	Elements int
}

func Validate(raw []byte) (Checked, error) {
	if len(raw) > MaxJSONBytes {
		return Checked{}, fmt.Errorf("%w: larger than %d bytes", ErrRejected, MaxJSONBytes)
	}
	if err := checkShape(raw); err != nil {
		return Checked{}, fmt.Errorf("%w: %w", ErrRejected, err)
	}
	var doc Document
	if len(raw) > presizedJSONBytes {
		doc.Data.Main = make([]Element, 0, mainElements(raw))
	}
	if err := json.Unmarshal(raw, &doc, json.RejectUnknownMembers(true)); err != nil {
		return Checked{}, fmt.Errorf("%w: %w", ErrRejected, err)
	}
	v := newValidator()
	if err := v.document(doc); err != nil {
		return Checked{}, fmt.Errorf("%w: %w", ErrRejected, err)
	}
	return Checked{Document: doc, Pictures: sortedKeys(v.pictures), Groups: sortedKeys(v.groups), Elements: v.elements}, nil
}

func mainElements(raw []byte) int {
	tokens := jsontext.NewDecoder(bytes.NewReader(raw))
	for {
		tok, err := tokens.ReadToken()
		if err != nil {
			return 0
		}
		if tok.Kind() == '[' && tokens.StackPointer() == "/data/main" {
			break
		}
	}
	count := 0
	for ; count < MaxElements && tokens.PeekKind() == '{'; count++ {
		if tokens.SkipValue() != nil {
			break
		}
	}
	return count
}

func newValidator() *validator {
	return &validator{pictures: map[string]bool{}, noteRefs: map[string]bool{}, groups: map[string]bool{}}
}

type openValue struct {
	list     bool
	elements bool
	entry    bool
	entries  int
	scalars  int
}

var otherLists = map[string]bool{"colgroup": true, "trList": true, "tabStops": true}

type shape struct {
	open     []openValue
	name     string
	objects  int
	elements int
	arrays   int
}

func checkShape(raw []byte) error {
	tokens := jsontext.NewDecoder(bytes.NewReader(raw))
	s := shape{}
	for {
		tok, err := tokens.ReadToken()
		if errors.Is(err, io.EOF) {
			return nil
		}
		if err != nil {
			return err
		}
		if err := s.token(tok); err != nil {
			return err
		}
	}
}

func (s *shape) token(tok jsontext.Token) error {
	kind := tok.Kind()
	if kind == ']' || kind == '}' {
		s.open = s.open[:len(s.open)-1]
		return nil
	}
	var in openValue
	if len(s.open) > 0 {
		at := &s.open[len(s.open)-1]
		in = *at
		at.entries++
		if at.list && kind != '{' {
			at.scalars++
			if kind != '"' && kind != '0' || at.scalars > maxScalarEntries {
				return errors.New("array entry")
			}
		}
		if !at.list && in.entries%2 == 0 {
			s.name = tok.String()
			return nil
		}
	}
	switch kind {
	case '{':
		s.objects++
		if in.list && in.elements {
			s.elements++
		}
		s.open = append(s.open, openValue{entry: in.list})
	case '[':
		s.arrays++
		s.open = append(s.open, openValue{list: true, elements: !in.entry || !otherLists[s.name]})
	}
	if s.objects > maxObjects || s.elements > MaxElements || s.arrays > maxArrays {
		return errors.New("too many entries")
	}
	return nil
}

func sortedKeys(m map[string]bool) []string {
	out := make([]string, 0, len(m))
	for k := range m {
		out = append(out, k)
	}
	slices.Sort(out)
	return out
}

func (v *validator) document(d Document) error {
	if !versionValue.MatchString(d.Version) {
		return errors.New("version")
	}
	if err := v.options(d.Options); err != nil {
		return err
	}
	for name, list := range map[string][]Element{"header": d.Data.Header, "headerFirst": d.Data.HeaderFirst, "headerEven": d.Data.HeaderEven,
		"main": d.Data.Main, "footer": d.Data.Footer, "footerFirst": d.Data.FooterFirst, "footerEven": d.Data.FooterEven} {
		if err := v.list(list, place{depth: 1}); err != nil {
			return fmt.Errorf("%s: %w", name, err)
		}
	}
	for _, notes := range []map[string][]Element{d.Data.Footnotes, d.Data.Endnotes} {
		if len(notes) > maxNotes {
			return errors.New("too many notes")
		}
		for id, list := range notes {
			if !validNoteID(id) {
				return errors.New("note id")
			}
			if err := v.list(list, place{depth: 1, inNote: true}); err != nil {
				return fmt.Errorf("note: %w", err)
			}
		}
	}
	return nil
}

func (v *validator) options(o Options) error {
	if !within(maxPixels, o.Width, o.Height, o.DefaultSize) || !directions[o.PaperDirection] || !validFont(o.DefaultFont) {
		return errors.New("options")
	}
	if m := o.Margins; m != nil {
		if !within(maxPixels, m[:]...) || o.Width > 0 && m[1]+m[3] >= o.Width || o.Height > 0 && m[0]+m[2] >= o.Height {
			return errors.New("margins")
		}
	}
	for _, b := range []*Band{o.Header, o.Footer} {
		if b != nil && !within(maxPixels, b.Top, b.Bottom) {
			return errors.New("header or footer position")
		}
	}
	return nil
}

func within(limit float64, values ...float64) bool {
	for _, n := range values {
		if math.IsNaN(n) || n < 0 || n > limit {
			return false
		}
	}
	return true
}

func between(limit float64, values ...float64) bool {
	for _, n := range values {
		if math.IsNaN(n) || math.Abs(n) > limit {
			return false
		}
	}
	return true
}

func validColor(c string) bool {
	return c == "" || hexColorValue.MatchString(c) || rgbColorValue.MatchString(c)
}
func validFont(f string) bool { return f == "" || fontName.MatchString(f) }
func validID(id string) bool  { return id == "" || identifier.MatchString(id) }

var inheritedNames = map[string]bool{"__proto__": true, "constructor": true, "prototype": true, "hasOwnProperty": true, "isPrototypeOf": true,
	"propertyIsEnumerable": true, "toString": true, "toLocaleString": true, "valueOf": true, "__defineGetter__": true, "__defineSetter__": true,
	"__lookupGetter__": true, "__lookupSetter__": true}

func validNoteID(id string) bool { return identifier.MatchString(id) && !inheritedNames[id] }

func forbiddenControl(r rune) bool {
	return r < ' ' && (r < '\t' || r > '\r') || r == 0x7f
}

func hasNoControls(values ...string) bool {
	for _, s := range values {
		if strings.ContainsFunc(s, forbiddenControl) {
			return false
		}
	}
	return true
}

type place struct {
	depth  int
	inNote bool
	inCell bool
	inLink bool
}

func (p place) deeper() place {
	p.depth++
	return p
}

func (v *validator) list(list []Element, at place) error {
	if at.depth > maxDepth {
		return errors.New("nested too deep")
	}
	for i := range list {
		if err := v.element(&list[i], at); err != nil {
			return fmt.Errorf("[%d] %w", i, err)
		}
	}
	return nil
}

func (v *validator) element(e *Element, at place) error {
	v.elements++
	runes := utf8.RuneCountInString(e.Value)
	v.runes += runes
	if v.elements > MaxElements || v.runes > MaxTextRunes || runes > maxValueRunes {
		return errors.New("document too large")
	}
	if !hasNoControls(e.Value, e.ListFormat, e.ListBulletChar) || e.Extension != nil && !hasNoControls(e.Extension.Alt) {
		return errors.New("control character")
	}
	if !elementTypes[e.Type] {
		return fmt.Errorf("type %q", e.Type)
	}
	if err := v.content(e, at); err != nil {
		return err
	}
	if !validStyle(e) || !validParagraph(&e.Paragraph) || !validList(e) {
		return errors.New("formatting")
	}
	if len(e.GroupIDs) > maxGroupIDs {
		return errors.New("too many groups")
	}
	for _, g := range e.GroupIDs {
		if !identifier.MatchString(g) {
			return errors.New("group id")
		}
		v.groups[g] = true
	}
	return v.nested(e, at)
}

func (v *validator) content(e *Element, at place) error {
	if at.inLink && !linkTypes[e.Type] {
		return errors.New("only text inside a link")
	}
	switch e.Type {
	case TypeImage:
		if !pictureName.MatchString(e.Value) || !validPicture(e) {
			return errors.New("image")
		}
		v.pictures[e.Value] = true
	case TypeHyperlink:
		if safe, ok := docx.SafeHref(e.URL); !ok || safe == "" {
			return errors.New("link address")
		}
	case TypeNoteRef:
		if at.inNote || !validNoteID(e.NoteID) || e.NoteType == "" || !noteTypes[e.NoteType] || v.noteRefs[e.NoteID] {
			return errors.New("note reference")
		}
		v.noteRefs[e.NoteID] = true
	}
	if e.Type != TypeHyperlink && e.URL != "" {
		return errors.New("address outside a link")
	}
	if e.Type != TypeImage && (e.ImgDisplay != "" || e.ImgFloatPosition != nil) {
		return errors.New("image fields outside an image")
	}
	if e.Type != TypeTable && (e.TrList != nil || e.Colgroup != nil) {
		return errors.New("table fields outside a table")
	}
	if !containerTypes[e.Type] && e.ValueList != nil {
		return errors.New("nested content")
	}
	return nil
}

func validPicture(e *Element) bool {
	if !imageDisplays[e.ImgDisplay] {
		return false
	}
	p := e.ImgFloatPosition
	if p == nil {
		return true
	}
	for _, s := range []string{p.AlignX, p.AlignY, p.RelativeFromX, p.RelativeFromY, p.WrapType, p.WrapText} {
		if !anchorNames[s] {
			return false
		}
	}
	for _, offset := range []*float64{p.AnchorOffsetX, p.AnchorOffsetY, p.CellOffsetX, p.CellOffsetY} {
		if offset != nil && !between(maxPixels, *offset) {
			return false
		}
	}
	return between(maxPixels*1000, p.X, p.Y) && within(maxPixels, p.DistTop, p.DistRight, p.DistBottom, p.DistLeft) && p.PageNo >= 0
}

func validStyle(e *Element) bool {
	if e.Extension != nil && (utf8.RuneCountInString(e.Extension.Alt) > maxAltRunes || !wordStyleName.MatchString(e.Extension.WordStyle)) {
		return false
	}
	return validID(e.ID) && validID(e.TitleID) && validFont(e.Font) && within(maxPixels, e.Size, e.Width, e.Height, e.LineWidth) &&
		between(maxPixels, e.TranslateX) && validColor(e.Color) && validColor(e.Highlight) && validColor(e.BorderColor) &&
		levelValues[e.Level] && borderTypes[e.BorderType] && sectionKinds[e.SectionBreakType] && directions[e.PaperDirection] &&
		pageKinds[e.PageNumberKind] && pageFormats[e.PageNumberFormat] && len(e.DashArray) <= 8 && within(maxPixels, e.DashArray...)
}

func validParagraph(p *Paragraph) bool {
	if p.RowMargin != nil && !within(maxSteps, *p.RowMargin) || len(p.TabStops) > maxTabStops {
		return false
	}
	for _, t := range p.TabStops {
		if !tabKinds[t.Type] || !tabLeaders[t.Leader] || !within(maxPixels, t.Position) {
			return false
		}
	}
	return validBorder(p.ParagraphBorder) && alignValues[p.RowFlex] && validColor(p.ParagraphShading) && within(maxPixels, p.ExactLineHeight, p.MinLineHeight) &&
		within(maxSteps, p.Indent, p.RightIndent, p.SpaceBefore, p.SpaceAfter) && between(maxSteps, p.FirstLineIndent)
}

func validBorder(b *ParagraphBorder) bool {
	if b == nil {
		return true
	}
	for _, side := range []*BorderSide{b.Top, b.Bottom, b.Left, b.Right, b.Between} {
		if side != nil && (!validColor(side.Color) || !within(maxBorderWidth, side.Width) || !lineKinds[side.Style]) {
			return false
		}
	}
	return b.Padding == nil || within(maxPixels, b.Padding[:]...)
}

func validList(e *Element) bool {
	return validID(e.ListID) && listTypes[e.ListType] && listStyles[e.ListStyle] && listNumbers[e.ListNumberStyle] &&
		e.ListLevel >= 0 && e.ListLevel <= 9 && e.ListStartValue >= 0 && e.ListStartValue <= maxListStart &&
		utf8.RuneCountInString(e.ListFormat) <= maxShortText && utf8.RuneCountInString(e.ListBulletChar) <= maxBulletRunes
}

func (v *validator) nested(e *Element, at place) error {
	inner := at.deeper()
	inner.inLink = e.Type == TypeHyperlink
	if err := v.list(e.ValueList, inner); err != nil {
		return err
	}
	if e.Type != TypeTable {
		return nil
	}
	if at.inCell {
		return errors.New("table inside a table")
	}
	inner.inCell = true
	if len(e.TrList) == 0 || len(e.TrList) > maxRows || len(e.Colgroup) > maxColumns {
		return errors.New("table size")
	}
	for _, c := range e.Colgroup {
		if !validID(c.ID) || !within(maxPixels, c.Width, c.MinimumWidth) {
			return errors.New("table column")
		}
	}
	var grid rowGrid
	for _, tr := range e.TrList {
		merged, ok := grid.add(tr.TdList)
		if v.merged += merged; !ok || v.merged > maxMergedCells {
			return errors.New("merged cells")
		}
		if len(tr.TdList) > maxColumns || !validID(tr.ID) || !within(maxPixels, tr.Height, tr.MinHeight, tr.MinimumHeight) {
			return errors.New("table row")
		}
		for _, td := range tr.TdList {
			if !validCell(&td) {
				return errors.New("table cell")
			}
			v.elements++
			if err := v.list(td.Value, inner); err != nil {
				return err
			}
		}
	}
	return nil
}

type rowGrid struct{ below [maxColumns]int }

func (g *rowGrid) add(cells []TableCell) (merged int, ok bool) {
	column := 0
	skip := func() {
		for column < maxColumns && g.below[column] > 0 {
			g.below[column]--
			merged++
			column++
		}
	}
	for i := range cells {
		skip()
		width, height := cells[i].Colspan, cells[i].Rowspan
		if width < 1 || width > maxColumns-column {
			return merged, false
		}
		for range width {
			g.below[column] = max(height-1, g.below[column]-1, 0)
			column++
		}
	}
	for column < maxColumns {
		if g.below[column] == 0 {
			column++
			continue
		}
		skip()
	}
	return merged, true
}

func validCell(td *TableCell) bool {
	if td.Colspan < 1 || td.Colspan > maxColumns || td.Rowspan < 1 || td.Rowspan > maxRows || len(td.BorderTypes) > 4 {
		return false
	}
	for _, side := range td.BorderTypes {
		if !cellSides[side] {
			return false
		}
	}
	if td.Padding != nil && !within(maxPixels, td.Padding[:]...) {
		return false
	}
	return validID(td.ID) && verticals[td.VerticalAlign] && borderStyles[td.BorderStyle] && within(maxPixels, td.BorderWidth) &&
		validColor(td.BackgroundColor) && validColor(td.BorderColor)
}
