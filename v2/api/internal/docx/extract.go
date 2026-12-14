package docx

import (
	"context"
	"encoding/xml"
	"errors"
	"fmt"
	"io"
	"net/url"
	"path"
	"strconv"
	"strings"
	"unicode"
	"unicode/utf8"
)

// Namespaces matched by URI (prefixes are arbitrary).
const (
	nsMarkupCompat = "http://schemas.openxmlformats.org/markup-compatibility/2006"
)

var (
	errTooManyTokens = errors.New("docx: token limit reached")
	errTooDeep       = errors.New("docx: nesting limit reached")
)

// maxDepth bounds element nesting: encoding/xml keeps one stack entry per
// open element, so unbounded nesting would grow memory with the input.
// Real documents nest a few dozen levels (tables in tables, text boxes).
const maxDepth = 256

// newDecoder returns a strict decoder: no entity map (only the five
// predefined entities and character references), no charset conversion
// (OOXML parts are UTF-8; others fail extraction), no DTD processing.
func newDecoder(r io.Reader) *xml.Decoder {
	d := xml.NewDecoder(r)
	d.Strict = true
	return d
}

// tokenReader wraps a strict decoder and bounds element nesting
// (errTooDeep). All reads go through it, including skips and element
// decoding, so the depth is tracked exactly.
type tokenReader struct {
	d     *xml.Decoder
	depth int
}

func newTokenReader(r io.Reader) *tokenReader { return &tokenReader{d: newDecoder(r)} }

func (t *tokenReader) Token() (xml.Token, error) {
	tok, err := t.d.Token()
	if err != nil {
		return nil, err
	}
	switch tok.(type) {
	case xml.StartElement:
		t.depth++
		if t.depth > maxDepth {
			return nil, errTooDeep
		}
	case xml.EndElement:
		t.depth--
	case xml.Directive:
		return nil, ErrUnsafe
	}
	return tok, nil
}

// Skip consumes the rest of the element whose start was just read.
func (t *tokenReader) Skip() error {
	for depth := 1; depth > 0; {
		tok, err := t.Token()
		if err != nil {
			return err
		}
		switch tok.(type) {
		case xml.StartElement:
			depth++
		case xml.EndElement:
			depth--
		}
	}
	return nil
}

// DecodeElement decodes the element whose start was just read into v (a
// struct of pointer fields only, so repeated children never accumulate);
// encoding/xml itself bounds the nesting below it (maxUnmarshalDepth).
func (t *tokenReader) DecodeElement(v any, se *xml.StartElement) error {
	err := t.d.DecodeElement(v, se)
	t.depth-- // the matching end element was consumed
	return err
}

// ---- package structure -------------------------------------------------

type relationship struct {
	ID         string
	Type       string
	Target     string
	TargetMode string
}

// Bounds of the structural parts (relationships, [Content_Types].xml,
// styles, numbering). They are streamed token by token, never decoded into
// unbounded slices; a part larger than maxStructuralPart (uncompressed) is
// ignored (defaults apply), so a small upload cannot make the decoder
// allocate millions of objects.
const (
	maxStructuralPart = 8 << 20
	maxRels           = 10_000
	maxOverrides      = 10_000
)

// openStructural opens a small structural part; ok=false when it is missing
// or larger than maxStructuralPart.
func (p *pkgFiles) openStructural(name string) (*tokenReader, func(), bool) {
	f, ok := p.files[strings.ToLower(name)]
	if !ok || f.UncompressedSize64 > maxStructuralPart {
		return nil, nil, false
	}
	rc, err := p.open(f)
	if err != nil {
		return nil, nil, false
	}
	return newTokenReader(io.LimitReader(rc, maxStructuralPart)), func() { rc.Close() }, true
}

// readRels streams the relationships of a .rels part (at most maxRels).
func (p *pkgFiles) readRels(ctx context.Context, name string) []relationship {
	t, done, ok := p.openStructural(name)
	if !ok {
		return nil
	}
	defer done()
	var out []relationship
	for n := 0; len(out) < maxRels; n++ {
		if n%4096 == 0 && ctx.Err() != nil {
			return out
		}
		tok, err := t.Token()
		if err != nil {
			return out
		}
		se, ok := tok.(xml.StartElement)
		if !ok || se.Name.Local != "Relationship" {
			continue
		}
		r := relationship{}
		r.ID, _ = attr(se, "Id")
		r.Type, _ = attr(se, "Type")
		r.Target, _ = attr(se, "Target")
		r.TargetMode, _ = attr(se, "TargetMode")
		out = append(out, r)
	}
	return out
}

func relsName(part string) string {
	dir, base := path.Split(part)
	return dir + "_rels/" + base + ".rels"
}

// resolveTarget resolves an internal relationship target against the
// directory of the source part.
func resolveTarget(sourceDir, target string) string {
	if strings.HasPrefix(target, "/") {
		return path.Clean(strings.TrimPrefix(target, "/"))
	}
	return strings.TrimPrefix(path.Clean(path.Join(sourceDir, target)), "/")
}

func relTypeIs(t, suffix string) bool { return strings.HasSuffix(t, "/"+suffix) }

// mainPart returns the main document part name and its detected media type.
func (p *pkgFiles) mainPart(ctx context.Context) (string, string) {
	main := "word/document.xml"
	for _, r := range p.readRels(ctx, "_rels/.rels") {
		if relTypeIs(r.Type, "officeDocument") && !strings.EqualFold(r.TargetMode, "External") {
			main = resolveTarget("", r.Target)
			break
		}
	}
	return main, p.mainMediaType(ctx, main)
}

// mainMediaType streams [Content_Types].xml for the Override of main.
func (p *pkgFiles) mainMediaType(ctx context.Context, main string) string {
	t, done, ok := p.openStructural("[Content_Types].xml")
	if !ok {
		return ""
	}
	defer done()
	for n, overrides := 0, 0; overrides < maxOverrides; n++ {
		if n%4096 == 0 && ctx.Err() != nil {
			return ""
		}
		tok, err := t.Token()
		if err != nil {
			return ""
		}
		se, ok := tok.(xml.StartElement)
		if !ok || se.Name.Local != "Override" {
			continue
		}
		overrides++
		name, _ := attr(se, "PartName")
		if !strings.EqualFold(strings.TrimPrefix(name, "/"), main) {
			continue
		}
		ct, _ := attr(se, "ContentType")
		switch ct = strings.ToLower(ct); {
		case strings.Contains(ct, "macroenabled"):
			return MediaDocm
		case strings.Contains(ct, "wordprocessingml"):
			return MediaDocx
		}
		return ""
	}
	return ""
}

// ---- styles and numbering ---------------------------------------------

type valAttr struct {
	Val string `xml:"val,attr"`
}

type numPrXML struct {
	Ilvl  *valAttr `xml:"ilvl"`
	NumID *valAttr `xml:"numId"`
}

type pPrXML struct {
	PStyle     *valAttr  `xml:"pStyle"`
	NumPr      *numPrXML `xml:"numPr"`
	OutlineLvl *valAttr  `xml:"outlineLvl"`
}

type styleXML struct {
	Type    string   `xml:"type,attr"`
	ID      string   `xml:"styleId,attr"`
	Name    *valAttr `xml:"name"`
	BasedOn *valAttr `xml:"basedOn"`
	PPr     *pPrXML  `xml:"pPr"`
}

type styleInfo struct {
	heading int // 1..9, 0 = none
	numID   string
	ilvl    string
	basedOn string
}

const maxStyles = 20_000

func headingFromName(name string) int {
	n := strings.ToLower(strings.TrimSpace(name))
	if n == "title" {
		return 1
	}
	if rest, ok := strings.CutPrefix(n, "heading"); ok {
		if v, err := strconv.Atoi(strings.TrimSpace(rest)); err == nil && v >= 1 && v <= 9 {
			return v
		}
	}
	return 0
}

func outlineLevel(v *valAttr) int {
	if v == nil {
		return 0
	}
	n, err := strconv.Atoi(v.Val)
	if err != nil || n < 0 || n > 8 {
		return 0 // 9 = body text
	}
	return n + 1
}

// loadStyles reads paragraph styles (heading level, list numbering, basedOn).
func (p *pkgFiles) loadStyles(ctx context.Context, name string) map[string]styleInfo {
	out := map[string]styleInfo{}
	d, done, ok := p.openStructural(name)
	if !ok {
		return out
	}
	defer done()
	for n := 0; len(out) < maxStyles; n++ {
		if n%4096 == 0 && ctx.Err() != nil {
			return out
		}
		tok, err := d.Token()
		if err != nil {
			return out
		}
		se, ok := tok.(xml.StartElement)
		if !ok || se.Name.Local != "style" {
			continue
		}
		var s styleXML
		if err := d.DecodeElement(&s, &se); err != nil {
			return out
		}
		if s.Type != "" && s.Type != "paragraph" {
			continue
		}
		info := styleInfo{}
		if s.Name != nil {
			info.heading = headingFromName(s.Name.Val)
		}
		if info.heading == 0 {
			info.heading = headingFromName(splitCamel(s.ID))
		}
		if s.PPr != nil {
			if info.heading == 0 {
				info.heading = outlineLevel(s.PPr.OutlineLvl)
			}
			if s.PPr.NumPr != nil {
				if s.PPr.NumPr.NumID != nil {
					info.numID = s.PPr.NumPr.NumID.Val
				}
				if s.PPr.NumPr.Ilvl != nil {
					info.ilvl = s.PPr.NumPr.Ilvl.Val
				}
			}
		}
		if s.BasedOn != nil {
			info.basedOn = s.BasedOn.Val
		}
		out[s.ID] = info
	}
	return out
}

// splitCamel turns a style id like "Heading2" into "Heading 2".
func splitCamel(id string) string {
	i := strings.IndexFunc(id, unicode.IsDigit)
	if i <= 0 {
		return id
	}
	return id[:i] + " " + id[i:]
}

// resolveStyle follows basedOn (bounded) for the heading level and numbering.
func resolveStyle(styles map[string]styleInfo, id string) styleInfo {
	var out styleInfo
	for depth := 0; id != "" && depth < 16; depth++ {
		s, ok := styles[id]
		if !ok {
			if out.heading == 0 { // undefined built-in id such as "Heading2" (no styles.xml entry)
				out.heading = headingFromName(splitCamel(id))
			}
			break
		}
		if out.heading == 0 {
			out.heading = s.heading
		}
		if out.numID == "" {
			out.numID = s.numID
		}
		if out.ilvl == "" {
			out.ilvl = s.ilvl
		}
		id = s.basedOn
	}
	return out
}

type numbering struct {
	abstract map[string]map[string]string // abstractNumId → ilvl → numFmt
	nums     map[string]string            // numId → abstractNumId
}

type numXML struct {
	ID       string   `xml:"numId,attr"`
	Abstract *valAttr `xml:"abstractNumId"`
}

const maxNumbering = 20_000

func (p *pkgFiles) loadNumbering(ctx context.Context, name string) numbering {
	out := numbering{abstract: map[string]map[string]string{}, nums: map[string]string{}}
	d, done, ok := p.openStructural(name)
	if !ok {
		return out
	}
	defer done()
	for n := 0; len(out.abstract)+len(out.nums) < maxNumbering; n++ {
		if n%4096 == 0 && ctx.Err() != nil {
			return out
		}
		tok, err := d.Token()
		if err != nil {
			return out
		}
		se, ok := tok.(xml.StartElement)
		if !ok {
			continue
		}
		switch se.Name.Local {
		case "abstractNum":
			id, _ := attr(se, "abstractNumId")
			lv, err := readAbstractNum(d)
			if err != nil {
				return out
			}
			out.abstract[id] = lv
		case "num":
			var nx numXML
			if err := d.DecodeElement(&nx, &se); err != nil {
				return out
			}
			if nx.Abstract != nil {
				out.nums[nx.ID] = nx.Abstract.Val
			}
		}
	}
	return out
}

// maxLevels is the number of list levels per abstract numbering (w:ilvl 0–8).
const maxLevels = 9

// readAbstractNum streams one w:abstractNum (start already read): the
// numFmt of at most maxLevels w:lvl children (ilvl → numFmt).
func readAbstractNum(d *tokenReader) (map[string]string, error) {
	lv := map[string]string{}
	ilvl := ""
	for depth := 1; depth > 0; {
		tok, err := d.Token()
		if err != nil {
			return nil, err
		}
		switch e := tok.(type) {
		case xml.StartElement:
			depth++
			switch {
			case depth == 2 && e.Name.Local == "lvl":
				ilvl, _ = attr(e, "ilvl")
			case depth == 3 && e.Name.Local == "numFmt":
				if _, seen := lv[ilvl]; seen || len(lv) < maxLevels {
					lv[ilvl], _ = attr(e, "val")
				}
			}
		case xml.EndElement:
			depth--
		}
	}
	return lv, nil
}

func (n numbering) ordered(numID, ilvl string) bool {
	f := n.abstract[n.nums[numID]][ilvl]
	return f != "" && f != "bullet" && f != "none"
}

// ---- extraction ------------------------------------------------------------

// extract builds the search text and reading view from the main part.
func (p *pkgFiles) extract(ctx context.Context) Result {
	p.budget = maxExtractBytes // the scan's reads are not charged twice
	main, media := p.mainPart(ctx)
	res := Result{MediaType: media}
	f, ok := p.files[strings.ToLower(main)]
	if !ok {
		res.Status, res.Err = StatusFailed, fmt.Errorf("docx: main part %q missing", main)
		return res
	}
	dir := path.Dir(main)
	if dir == "." {
		dir = ""
	}
	hyperlinks := map[string]string{}
	stylesName, numberingName := path.Join(dir, "styles.xml"), path.Join(dir, "numbering.xml")
	mainRels := p.readRels(ctx, relsName(main))
	for _, r := range mainRels {
		switch {
		case relTypeIs(r.Type, "hyperlink") && strings.EqualFold(r.TargetMode, "External"):
			if h, ok := safeHref(r.Target); ok {
				hyperlinks[r.ID] = h
			}
		case relTypeIs(r.Type, "styles"):
			stylesName = resolveTarget(dir, r.Target)
		case relTypeIs(r.Type, "numbering"):
			numberingName = resolveTarget(dir, r.Target)
		}
	}
	x := &extractor{
		ctx: ctx, links: hyperlinks, pkg: p, imgRels: imageRels(mainRels, dir), imgOK: map[string]bool{},
		styles: p.loadStyles(ctx, stylesName), num: p.loadNumbering(ctx, numberingName),
		reading: &Reading{Blocks: []Block{}},
	}
	rc, err := p.open(f)
	if err != nil {
		res.Status, res.Err = StatusFailed, err
		return res
	}
	defer rc.Close()
	err = x.run(newTokenReader(rc))
	switch {
	case errors.Is(err, errTooManyTokens), errors.Is(err, errTooDeep):
		x.partial = true
	case err != nil:
		res.Status, res.Err = StatusFailed, err
		return res
	}
	res.Text = strings.TrimSpace(x.text.String())
	res.Reading = x.reading
	res.Status = StatusOK
	if x.partial || x.reading.Truncated {
		res.Status = StatusPartial
	}
	return res
}

// safeHref keeps absolute http/https URLs only (≤ MaxHrefBytes).
func safeHref(raw string) (string, bool) {
	raw = strings.TrimSpace(raw)
	if raw == "" || len(raw) > MaxHrefBytes || strings.ContainsFunc(raw, unicode.IsControl) {
		return "", false
	}
	u, err := url.Parse(raw)
	if err != nil || u.Host == "" || u.User != nil {
		return "", false
	}
	switch strings.ToLower(u.Scheme) {
	case "http", "https":
	default:
		return "", false
	}
	s := u.String()
	if len(s) > MaxHrefBytes {
		return "", false
	}
	return s, true
}

type field struct {
	instr  strings.Builder
	pushed bool
	result bool
}

type extractor struct {
	ctx    context.Context
	links  map[string]string
	styles map[string]styleInfo
	num    numbering

	text     strings.Builder
	textFull bool
	partial  bool

	reading      *Reading
	readingBytes int
	readingFull  bool // block or byte budget exhausted: no more blocks

	tokens int

	// paragraph state (outermost paragraph outside tables)
	pDepth  int
	pPr     *pPrXML
	inlines []Inline
	pRunes  int // runes of the current inline being merged

	// table state (outermost table)
	tblDepth int
	rows     [][]string
	row      []string
	cell     strings.Builder
	cellLen  int

	// pictures: image relationships of the main part (id → file name),
	// the checked file names (pictureOK) and the drawing being read.
	pkg      *pkgFiles
	imgRels  map[string]string
	imgOK    map[string]bool
	drawing  int // open w:drawing elements
	img      pendingImage
	pending  []Image // pictures of the current outermost paragraph
	imgCount int

	linkStack []string // "" = no link; bounded by maxDepth + maxFields
	fields    []*field
	// fieldOverflow counts unclosed field begins beyond maxFields (ignored).
	fieldOverflow int
}

// pendingImage is the picture data of the w:drawing being read.
type pendingImage struct {
	rid, descr, title, cx, cy string
}

// maxParagraphImages bounds the pictures kept for one paragraph.
const maxParagraphImages = 100

// maxFields bounds the stack of open complex fields (fldChar begin … end);
// begins without an end are otherwise unbounded.
const maxFields = 64

func (x *extractor) run(d *tokenReader) error {
	for {
		tok, err := d.Token()
		if errors.Is(err, io.EOF) {
			return nil
		}
		if err != nil {
			return err
		}
		x.tokens++
		if x.tokens%4096 == 0 {
			if err := x.ctx.Err(); err != nil {
				return err
			}
		}
		if x.tokens > maxTokens {
			return errTooManyTokens
		}
		switch t := tok.(type) {
		case xml.Directive:
			return ErrUnsafe
		case xml.StartElement:
			if err := x.start(d, t); err != nil {
				return err
			}
		case xml.EndElement:
			x.end(t)
		}
	}
}

func attr(se xml.StartElement, local string) (string, bool) {
	for _, a := range se.Attr {
		if a.Name.Local == local {
			return a.Value, true
		}
	}
	return "", false
}

func relAttr(se xml.StartElement, local string) (string, bool) {
	for _, a := range se.Attr {
		if a.Name.Local == local && strings.Contains(a.Name.Space, "relationships") {
			return a.Value, true
		}
	}
	return "", false
}

// charData reads the character data of the current element up to its end.
func charData(d *tokenReader) (string, error) {
	var b strings.Builder
	depth := 0
	for {
		tok, err := d.Token()
		if err != nil {
			return "", err
		}
		switch t := tok.(type) {
		case xml.CharData:
			if b.Len() < 1<<20 {
				b.Write(t)
			}
		case xml.StartElement:
			depth++
		case xml.EndElement:
			if depth == 0 {
				return b.String(), nil
			}
			depth--
		case xml.Directive:
			return "", ErrUnsafe
		}
	}
}

func (x *extractor) start(d *tokenReader, se xml.StartElement) error {
	switch se.Name.Local {
	case "Fallback":
		if se.Name.Space == nsMarkupCompat {
			return d.Skip() // mc:Choice already holds the same content
		}
	case "tbl":
		x.tblDepth++
		if x.tblDepth == 1 && x.pDepth == 0 {
			x.rows = [][]string{}
		}
	case "tr":
		if x.tblDepth == 1 && x.pDepth == 0 {
			x.row = []string{}
		}
	case "tc":
		if x.tblDepth == 1 && x.pDepth == 0 {
			x.cell.Reset()
			x.cellLen = 0
		}
	case "p":
		x.pDepth++
		if x.pDepth == 1 && x.tblDepth == 0 {
			x.pPr, x.inlines, x.pRunes = nil, nil, 0
		}
	case "pPr":
		if x.pDepth == 1 && x.tblDepth == 0 {
			var pp pPrXML
			if err := d.DecodeElement(&pp, &se); err != nil {
				return err
			}
			x.pPr = &pp
			return nil
		}
		return d.Skip()
	case "drawing":
		x.drawing++
		if x.drawing == 1 {
			x.img = pendingImage{}
		}
	case "extent":
		if x.drawing > 0 && x.img.cx == "" {
			x.img.cx, _ = attr(se, "cx")
			x.img.cy, _ = attr(se, "cy")
		}
	case "docPr":
		if x.drawing > 0 && x.img.descr == "" && x.img.title == "" {
			x.img.descr, _ = attr(se, "descr")
			x.img.title, _ = attr(se, "title")
		}
	case "blip":
		if x.drawing > 0 && x.img.rid == "" {
			x.img.rid, _ = relAttr(se, "embed") // r:link (external) is never served
		}
	case "rPr", "sectPr", "tblPr", "trPr", "tcPr", "tblGrid", "delText", "del", "moveFrom":
		return d.Skip()
	case "hyperlink":
		href := ""
		if id, ok := relAttr(se, "id"); ok {
			href = x.links[id]
		}
		x.linkStack = append(x.linkStack, href)
	case "fldSimple":
		instr, _ := attr(se, "instr")
		x.linkStack = append(x.linkStack, fieldHref(instr))
	case "fldChar":
		typ, _ := attr(se, "fldCharType")
		x.fieldChar(typ)
	case "instrText":
		s, err := charData(d)
		if err != nil {
			return err
		}
		if n := len(x.fields); n > 0 && !x.fields[n-1].result && x.fields[n-1].instr.Len() < 4096 {
			x.fields[n-1].instr.WriteString(s)
		}
	case "t":
		s, err := charData(d)
		if err != nil {
			return err
		}
		x.add(s)
	case "tab", "ptab":
		if x.pDepth > 0 {
			x.add("\t")
		}
	case "br", "cr":
		if x.pDepth > 0 {
			x.add("\n")
		}
	case "noBreakHyphen":
		x.add("-")
	}
	return nil
}

func (x *extractor) fieldChar(typ string) {
	switch typ {
	case "begin":
		if len(x.fields) >= maxFields {
			x.fieldOverflow++
			x.partial = true
			return
		}
		x.fields = append(x.fields, &field{})
	case "separate":
		if n := len(x.fields); n > 0 && !x.fields[n-1].result {
			f := x.fields[n-1]
			f.result = true
			if h := fieldHref(f.instr.String()); h != "" {
				x.linkStack = append(x.linkStack, h)
				f.pushed = true
			}
		}
	case "end":
		if x.fieldOverflow > 0 {
			x.fieldOverflow--
			return
		}
		if n := len(x.fields); n > 0 {
			if x.fields[n-1].pushed && len(x.linkStack) > 0 {
				x.linkStack = x.linkStack[:len(x.linkStack)-1]
			}
			x.fields = x.fields[:n-1]
		}
	}
}

// fieldHref parses a HYPERLINK field instruction (`HYPERLINK "url" \o "tip"`);
// local anchors (\l) and other schemes give "".
func fieldHref(instr string) string {
	fs := strings.Fields(instr)
	if len(fs) < 2 || !strings.EqualFold(fs[0], "HYPERLINK") {
		return ""
	}
	for _, f := range fs[1:] {
		if strings.EqualFold(f, `\l`) {
			return ""
		}
	}
	rest := strings.TrimSpace(instr[strings.Index(instr, fs[0])+len(fs[0]):])
	var target string
	if strings.HasPrefix(rest, `"`) {
		if end := strings.Index(rest[1:], `"`); end >= 0 {
			target = rest[1 : 1+end]
		}
	} else {
		target = strings.Fields(rest)[0]
	}
	h, _ := safeHref(target)
	return h
}

// drawingDone keeps the picture of a finished outermost w:drawing when it is
// in a paragraph outside tables and is a servable picture.
func (x *extractor) drawingDone() {
	img := x.img
	x.img = pendingImage{}
	if x.pDepth == 0 || x.tblDepth > 0 || img.rid == "" || len(x.pending) >= maxParagraphImages {
		return
	}
	name, ok := x.imgRels[img.rid]
	if !ok {
		return
	}
	good, seen := x.imgOK[name]
	if !seen {
		if x.imgCount >= maxImages {
			x.reading.Truncated = true
			return
		}
		x.imgCount++
		good = x.pkg.pictureOK(name)
		x.imgOK[name] = good
	}
	if !good {
		return
	}
	alt := altText(img.descr)
	if alt == nil {
		alt = altText(img.title)
	}
	x.pending = append(x.pending, Image{Name: name, Alt: alt, Width: emuToPixels(img.cx), Height: emuToPixels(img.cy)})
}

func (x *extractor) end(ee xml.EndElement) {
	switch ee.Name.Local {
	case "drawing":
		if x.drawing > 0 {
			x.drawing--
			if x.drawing == 0 {
				x.drawingDone()
			}
		}
	case "p":
		if x.pDepth == 0 {
			return
		}
		x.pDepth--
		if x.pDepth > 0 {
			x.add(" ") // nested paragraph (text box): keep words apart
			return
		}
		x.addSearch("\n")
		if x.tblDepth > 0 {
			if x.cellLen > 0 {
				x.cellAppend("\n")
			}
			return
		}
		x.paragraphDone()
	case "tc":
		if x.tblDepth == 1 && x.pDepth == 0 {
			if len(x.row) < MaxCells {
				x.row = append(x.row, strings.TrimSpace(x.cell.String()))
			} else {
				x.reading.Truncated = true
			}
			x.addSearch("\t")
		}
	case "tr":
		if x.tblDepth == 1 && x.pDepth == 0 && x.row != nil {
			if len(x.rows) < MaxRows {
				x.rows = append(x.rows, x.row)
			} else {
				x.reading.Truncated = true
			}
			x.row = nil
		}
	case "tbl":
		if x.tblDepth == 0 {
			return
		}
		x.tblDepth--
		if x.tblDepth == 0 && x.pDepth == 0 {
			if len(x.rows) > 0 {
				cost := 32
				for _, r := range x.rows {
					cost += 4
					for _, c := range r {
						cost += len(c) + 4
					}
				}
				x.addBlock(Block{Type: BlockTable, Inlines: []Inline{}, Rows: x.rows}, cost)
			}
			x.rows = nil
		}
	case "hyperlink", "fldSimple":
		if len(x.linkStack) > 0 {
			x.linkStack = x.linkStack[:len(x.linkStack)-1]
		}
	}
}

func (x *extractor) currentHref() string {
	for i := len(x.linkStack) - 1; i >= 0; i-- {
		if x.linkStack[i] != "" {
			return x.linkStack[i]
		}
	}
	return ""
}

// add routes text to the search text and to the current block.
func (x *extractor) add(s string) {
	if s == "" {
		return
	}
	s = strings.ToValidUTF8(strings.ReplaceAll(s, "\x00", ""), "")
	x.addSearch(s)
	if x.tblDepth > 0 {
		x.cellAppend(s)
		return
	}
	if x.pDepth == 0 {
		return
	}
	href := x.currentHref()
	for s != "" {
		if n := len(x.inlines); n > 0 && x.pRunes < MaxInlineRunes && hrefEq(x.inlines[n-1].Href, href) {
			room := MaxInlineRunes - x.pRunes
			part, rest := splitRunes(s, room)
			x.inlines[n-1].Text += part
			x.pRunes += utf8.RuneCountInString(part)
			s = rest
			continue
		}
		if len(x.inlines) >= MaxInlines {
			x.reading.Truncated = true
			return
		}
		in := Inline{}
		if href != "" {
			h := href
			in.Href = &h
		}
		x.inlines = append(x.inlines, in)
		x.pRunes = 0
	}
}

func hrefEq(a *string, b string) bool {
	if a == nil {
		return b == ""
	}
	return *a == b
}

// splitRunes returns the first n runes of s and the rest.
func splitRunes(s string, n int) (string, string) {
	i := 0
	for j := range s {
		if i == n {
			return s[:j], s[j:]
		}
		i++
	}
	return s, ""
}

func (x *extractor) addSearch(s string) {
	if x.textFull {
		return
	}
	room := MaxTextBytes - x.text.Len()
	if len(s) > room {
		cut := room
		for cut > 0 && !utf8.RuneStart(s[cut]) {
			cut--
		}
		x.text.WriteString(s[:cut])
		x.textFull, x.partial = true, true
		return
	}
	x.text.WriteString(s)
}

func (x *extractor) cellAppend(s string) {
	if x.tblDepth == 0 {
		return
	}
	room := MaxCellRunes - x.cellLen
	if room <= 0 {
		x.reading.Truncated = true
		return
	}
	part, rest := splitRunes(s, room)
	x.cell.WriteString(part)
	x.cellLen += utf8.RuneCountInString(part)
	if rest != "" {
		x.reading.Truncated = true
	}
}

func (x *extractor) paragraphDone() {
	x.textBlock()
	pics := x.pending
	x.pending = nil
	for i := range pics {
		img := pics[i]
		cost := 96 + len(img.Name)
		if img.Alt != nil {
			cost += len(*img.Alt)
		}
		x.addBlock(Block{Type: BlockImage, Inlines: []Inline{}, Rows: [][]string{}, Image: &img}, cost)
	}
}

// textBlock emits the text block of the finished outermost paragraph.
func (x *extractor) textBlock() {
	inl := x.inlines
	x.inlines = nil
	empty := true
	cost := 32
	for _, in := range inl {
		if strings.TrimSpace(in.Text) != "" {
			empty = false
		}
		cost += len(in.Text) + 24
		if in.Href != nil {
			cost += len(*in.Href)
		}
	}
	if empty {
		return
	}
	b := Block{Type: BlockParagraph, Inlines: inl, Rows: [][]string{}}
	var st styleInfo
	numID, ilvl := "", ""
	if pp := x.pPr; pp != nil {
		if pp.PStyle != nil {
			st = resolveStyle(x.styles, pp.PStyle.Val)
		}
		if h := outlineLevel(pp.OutlineLvl); h > 0 {
			st.heading = h
		}
		if pp.NumPr != nil {
			if pp.NumPr.NumID != nil {
				numID = pp.NumPr.NumID.Val
			}
			if pp.NumPr.Ilvl != nil {
				ilvl = pp.NumPr.Ilvl.Val
			}
		}
	}
	if numID == "" {
		numID = st.numID
	}
	if ilvl == "" {
		ilvl = st.ilvl
	}
	switch {
	case st.heading > 0:
		b.Type, b.Level = BlockHeading, min(st.heading, 6)
	case numID != "" && numID != "0":
		if ilvl == "" {
			ilvl = "0"
		}
		lvl, err := strconv.Atoi(ilvl)
		if err != nil || lvl < 0 || lvl > 8 {
			lvl = 0
		}
		b.Type, b.Level, b.Ordered = BlockListItem, lvl, x.num.ordered(numID, ilvl)
	}
	x.addBlock(b, cost)
}

func (x *extractor) addBlock(b Block, cost int) {
	if x.readingFull || len(x.reading.Blocks) >= MaxBlocks || x.readingBytes+cost > maxReadingBytes {
		x.readingFull, x.reading.Truncated = true, true
		return
	}
	x.readingBytes += cost
	x.reading.Blocks = append(x.reading.Blocks, b)
}
