package canvasdoc

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/binary"
	"encoding/hex"
	"encoding/xml"
	"errors"
	"fmt"
	"image"
	_ "image/gif"
	_ "image/jpeg"
	_ "image/png"
	"io"
	"maps"
	"slices"
	"strconv"
	"strings"

	"github.com/palemo/palemo/v2/api/internal/doctext"
	"github.com/palemo/palemo/v2/api/internal/docx"
)

const (
	EditorVersion = "1.3.6"

	maxPictures  = 1000
	maxTabStops  = 50
	maxFieldNest = 64

	maxPicturePixels = 100_000_000

	MaxImportedPictureBytes = 128 << 20
	minPageContent          = 48
	minPageSide             = 96
)

type Picture struct {
	MediaType string
	Bytes     []byte
}

type Imported struct {
	Document Document
	Pictures map[string]Picture
	Comments []Comment
	Losses   map[string]int
	Omitted  Omitted
}

type Omitted struct {
	Text  *doctext.Tally
	Parts []string
}

type importer struct {
	pictureBytes int
	ctx          context.Context
	pkg          *docx.Package
	styles       *stylesheet
	numbering    numbering
	out          *Imported
	hashes       map[string]string
	fields       []*field
	notes        map[string][]string
	noteCount    int
	inMain       bool
	comments     *commentRanges
	sections     []section
	innerPx      float64
	wordMode     int
	oddEven      bool
	tableText    []*node
	elements     int
	region       doctext.Region
	strange      int
	unopened     int
	skippedNotes map[string]int64
	loneSections []*node
}

type field struct {
	instruction strings.Builder
	inResult    bool
	emitted     bool
	href        string
	held        []heldText
}

type section struct {
	props      *node
	breakIndex int
}

type partContext struct {
	rels map[string]docx.Relationship
}

func Import(ctx context.Context, data []byte) (Imported, error) {
	pkg, err := docx.OpenPackage(ctx, data)
	if err != nil {
		return Imported{}, err
	}
	comments, ranges := threadsOf(pkg.Comments(ctx))
	im := &importer{ctx: ctx, pkg: pkg, hashes: map[string]string{}, notes: map[string][]string{}, comments: ranges, wordMode: assumedWordMode, skippedNotes: map[string]int64{},
		out: &Imported{Pictures: map[string]Picture{}, Losses: map[string]int{}, Comments: comments, Omitted: Omitted{Text: &doctext.Tally{}}}}
	if err := im.run(); err != nil {
		return Imported{}, err
	}
	return conform(ctx, *im.out)
}

func (im *importer) lose(what string) { im.out.Losses[what]++ }

func (im *importer) count(elements int) { im.elements += elements }

func (im *importer) checkSize() error {
	if err := im.ctx.Err(); err != nil {
		return err
	}
	if im.elements > MaxElements {
		return ErrTooComplex
	}
	return nil
}

func (im *importer) startPart() {
	im.fields, im.unopened = nil, 0
	im.comments.closeAll()
}

func (im *importer) run() error {
	main := im.pkg.MainPart()
	rels := im.pkg.Relationships(im.ctx, main)
	parts := map[string]*node{}
	for _, id := range slices.Sorted(maps.Keys(rels)) {
		r := rels[id]
		if r.External {
			continue
		}
		switch r.Type {
		case "styles", "numbering", "theme", "settings":
			root, err := readPart(im.ctx, im.pkg, r.Target)
			if errors.Is(err, ErrTooComplex) || im.ctx.Err() != nil {
				return err
			}
			parts[r.Type] = root
		case "vbaProject":
			im.lose(LossMacros)
		}
	}
	im.styles = readStyles(parts["styles"], parts["theme"])
	im.numbering = readNumbering(parts["numbering"])
	im.readSettings(parts["settings"])

	im.innerPx = im.firstInnerWidth(main)
	body := newBuilder(im, partContext{rels: rels})
	body.topLevel, im.inMain = true, true
	last, err := im.readBody(main, body)
	if err != nil {
		return err
	}
	if n := len(body.list); n > 0 && body.list[n-1].Type == TypeTable {
		body.paragraph(&node{name: "p"})
	}
	im.inMain = false
	im.out.Document = Document{Version: EditorVersion}
	doc := &im.out.Document
	doc.Data.Main = body.finish()
	im.applySections(doc, last)
	im.region = doctext.Notes
	if err := im.readNotes(doc, rels); err != nil {
		return err
	}
	im.comments.describe(im.out.Comments)
	if missing := im.comments.unplaced(im.out.Comments); missing > 0 {
		im.out.Losses[LossCommentPosition] = missing
	}
	im.comments.ignored = true
	im.region = doctext.Bands
	if err := im.readBands(doc, last, rels); err != nil {
		return err
	}
	var base runProps
	im.styles.applyRun(&base, im.styles.defaultRun)
	for _, st := range im.styles.chain(im.styles.defaultParagraph) {
		im.styles.applyRun(&base, st.run)
	}
	doc.Options.DefaultFont = base.font
	doc.Options.DefaultSize = cmpOr(base.size, round(10*pixelsPerPoint))
	return nil
}

func (im *importer) readSettings(root *node) {
	even := root.flag("evenAndOddHeaders")
	im.oddEven = even != nil && *even
	for _, c := range root.child("compat").childrenOrNone() {
		if v, ok := c.number("val"); ok && c.name == "compatSetting" && c.attr("name") == "compatibilityMode" {
			im.wordMode = int(v)
		}
	}
}

func cmpOr[T comparable](v, fallback T) T {
	var zero T
	if v == zero {
		return fallback
	}
	return v
}

func (im *importer) firstInnerWidth(main string) float64 {
	const a4InnerWidth = 602
	tokens, err := im.pkg.Tokens(main)
	if err != nil {
		return a4InnerWidth
	}
	defer tokens.Close()
	reader := &treeReader{ctx: im.ctx, tokens: tokens}
	for n := 0; ; n++ {
		tok, err := tokens.Token()
		if err != nil || n%4096 == 0 && im.ctx.Err() != nil {
			return a4InnerWidth
		}
		start, ok := tok.(xml.StartElement)
		if !ok || start.Name.Local != "sectPr" {
			continue
		}
		sect, err := reader.read(start)
		if err != nil {
			return a4InnerWidth
		}
		page := readPage(sect)
		return page.width - page.margins[1] - page.margins[3]
	}
}

func (im *importer) readBody(main string, b *builder) (*node, error) {
	tokens, err := im.pkg.Tokens(main)
	if err != nil {
		return nil, readFailure(err)
	}
	defer tokens.Close()
	reader := &treeReader{ctx: im.ctx, tokens: tokens}
	started, inBody := false, false
	var last *node
	for {
		if err := im.checkSize(); err != nil {
			return nil, err
		}
		tok, err := tokens.Token()
		if errors.Is(err, io.EOF) {
			return last, nil
		}
		if err != nil {
			return im.brokenTail(last, err)
		}
		var block *node
		switch t := tok.(type) {
		case xml.CharData:
			if started && len(bytes.TrimSpace(t)) > 0 {
				block = &node{name: strayText, text: string(t)}
			}
		case xml.StartElement:
			if !started || !inBody && t.Name.Local == "body" {
				started, inBody = true, inBody || t.Name.Local == "body"
				continue
			}
			if block, err = reader.read(t); err != nil {
				return im.brokenTail(last, err)
			}
		}
		if block == nil {
			continue
		}
		if block.name != "sectPr" {
			b.blockAndRest(block)
			continue
		}
		if last != nil {
			im.loneSections = append(im.loneSections, last)
			im.lose(LossSectionLayout)
		}
		last = block
	}
}

func (im *importer) brokenTail(last *node, err error) (*node, error) {
	err = readFailure(err)
	if last == nil || !errors.Is(err, docx.ErrInvalid) {
		return nil, err
	}
	im.lose(LossUnreadPart)
	return last, nil
}

type page struct {
	width, height  float64
	landscape      bool
	margins        [4]float64
	header, footer float64
}

func readPage(sect *node) page {
	p := page{width: 794, height: 1123, margins: [4]float64{96, 96, 96, 96}, header: 47, footer: 47}
	size := sect.child("pgSz")
	if w, ok := size.number("w"); ok {
		p.width = twips(w)
	}
	if h, ok := size.number("h"); ok {
		p.height = twips(h)
	}
	p.width, p.height = min(p.width, maxPixels), min(p.height, maxPixels)
	if p.width < minPageSide || p.height < minPageSide {
		p.width, p.height = a4Width, a4Height
	}
	p.landscape = p.width > p.height
	margin := sect.child("pgMar")
	for i, name := range []string{"top", "right", "bottom", "left"} {
		if v, ok := margin.number(name); ok {
			p.margins[i] = twips(max(v, -v))
		}
	}
	if p.width-p.margins[1]-p.margins[3] < minPageContent {
		p.margins[1], p.margins[3] = p.width/8, p.width/8
	}
	if p.height-p.margins[0]-p.margins[2] < minPageContent {
		p.margins[0], p.margins[2] = p.height/8, p.height/8
	}
	if v, ok := margin.number("header"); ok {
		p.header = min(max(twips(v), 0), p.height/2)
	}
	if v, ok := margin.number("footer"); ok {
		p.footer = min(max(twips(v), 0), p.height/2)
	}
	return p
}

var sectionTypes = map[string]string{"continuous": "continuous", "evenPage": "evenPage", "oddPage": "oddPage"}

func directionOf(p page) string {
	if p.landscape {
		return landscapeDirection
	}
	return portraitDirection
}

func (im *importer) applySections(doc *Document, last *node) {
	final := readPage(last)
	mixed := false
	for _, s := range im.sections {
		p := readPage(s.props)
		mixed = mixed || p.landscape != final.landscape
		if p.landscape == final.landscape && (p.margins != final.margins || p.width != final.width || p.height != final.height) {
			im.lose(LossSectionLayout)
		}
	}
	for i, s := range im.sections {
		next := last
		if i+1 < len(im.sections) {
			next = im.sections[i+1].props
		}
		el := &doc.Data.Main[s.breakIndex]
		el.SectionBreakType = cmpOr(sectionTypes[next.childVal("type")], "nextPage")
		if mixed {
			el.PaperDirection = directionOf(readPage(s.props))
		}
	}
	for _, s := range append(im.sections, section{props: last}) {
		if n, ok := s.props.child("cols").number("num"); ok && n > 1 {
			im.lose(LossColumns)
		}
	}
	margins := final.margins
	width, height := final.width, final.height
	if final.landscape {
		width, height = height, width
		margins = [4]float64{margins[3], margins[0], margins[1], margins[2]}
	}
	doc.Options = Options{Width: width, Height: height, PaperDirection: directionOf(final), Margins: &margins,
		Header: &Band{Top: final.header}, Footer: &Band{Bottom: final.footer}}
}

func (im *importer) readBands(doc *Document, last *node, rels map[string]docx.Relationship) error {
	sect := last
	for _, s := range im.sections {
		if !hasBands(last) && hasBands(s.props) {
			sect = s.props
		}
	}
	if sect == nil {
		return nil
	}
	im.otherBands(sect, last, rels)
	first := last.flag("titlePg")
	if sect != last {
		first = sect.flag("titlePg")
	}
	targets := map[string]*[]Element{
		"headerReference:default": &doc.Data.Header, "headerReference:first": &doc.Data.HeaderFirst, "headerReference:even": &doc.Data.HeaderEven,
		"footerReference:default": &doc.Data.Footer, "footerReference:first": &doc.Data.FooterFirst, "footerReference:even": &doc.Data.FooterEven,
	}
	for _, ref := range sect.children {
		if !isBandReference(ref) {
			continue
		}
		target := targets[ref.name+":"+cmpOr(ref.attr("type"), "default")]
		rel, ok := rels[ref.attr("id")]
		if target == nil || !ok || rel.External {
			im.lose(LossUnreadPart)
			im.out.Omitted.Parts = append(im.out.Omitted.Parts, rel.Target)
			continue
		}
		root, err := readPart(im.ctx, im.pkg, rel.Target)
		if errors.Is(err, ErrTooComplex) || im.ctx.Err() != nil {
			return err
		}
		if err != nil || root == nil {
			im.lose(LossUnreadPart)
			im.out.Omitted.Parts = append(im.out.Omitted.Parts, rel.Target)
			continue
		}
		im.startPart()
		b := newBuilder(im, partContext{rels: im.pkg.Relationships(im.ctx, rel.Target)})
		for _, n := range root.children {
			b.blockAndRest(n)
		}
		*target = append(*target, b.finish()...)
		if err := im.checkSize(); err != nil {
			return err
		}
	}
	if first != nil && *first {
		doc.Options.Header.FirstPageEnabled = true
		doc.Options.Footer.FirstPageEnabled = true
	}
	if doc.Data.HeaderEven != nil || doc.Data.FooterEven != nil {
		doc.Options.Header.OddEvenEnabled = im.oddEven
		doc.Options.Footer.OddEvenEnabled = im.oddEven
	}
	return nil
}

func hasBands(sect *node) bool {
	return sect.child("headerReference") != nil || sect.child("footerReference") != nil
}

func isBandReference(n *node) bool { return n.name == "headerReference" || n.name == "footerReference" }

func (im *importer) otherBands(shown, last *node, rels map[string]docx.Relationship) {
	used := map[string]bool{}
	for _, ref := range shown.children {
		if isBandReference(ref) {
			used[rels[ref.attr("id")].Target] = true
		}
	}
	others := slices.Clone(im.loneSections)
	for _, s := range append(im.sections, section{props: last}) {
		others = append(others, s.props)
	}
	for _, sect := range others {
		if sect == shown || !hasBands(sect) {
			continue
		}
		im.lose(LossSectionLayout)
		for _, ref := range sect.children {
			if target := rels[ref.attr("id")].Target; isBandReference(ref) && !used[target] {
				im.out.Omitted.Parts = append(im.out.Omitted.Parts, target)
			}
		}
	}
}

func (im *importer) noteReference(kind, id string) (string, bool) {
	if !im.inMain {
		return "", false
	}
	if im.noteCount >= maxNotes {
		im.skippedNotes[noteID(kind, id)]++
		return "", false
	}
	im.noteCount++
	key := noteID(kind, id)
	name := key
	if n := len(im.notes[key]); n > 0 {
		name = key + "-" + strconv.Itoa(n+1)
		im.lose(LossNote)
	}
	im.notes[key] = append(im.notes[key], name)
	return name, true
}

func (im *importer) readNotes(doc *Document, rels map[string]docx.Relationship) error {
	for _, kind := range []string{"footnote", "endnote"} {
		notes := map[string][]Element{}
		for key, names := range im.notes {
			if strings.HasPrefix(key, notePrefix(kind)) {
				for _, name := range names {
					notes[name] = []Element{{Value: ""}}
				}
			}
		}
		if len(notes) == 0 && len(im.skippedNotes) == 0 {
			continue
		}
		found := map[string]bool{}
		for _, r := range rels {
			if r.Type != kind+"s" || r.External {
				continue
			}
			if err := im.readNotePart(kind, r.Target, notes, found); err != nil {
				return err
			}
		}
		for key := range im.notes {
			if strings.HasPrefix(key, notePrefix(kind)) && !found[key] {
				im.lose(LossUnreadPart)
			}
		}
		if len(notes) == 0 {
			continue
		}
		if kind == "footnote" {
			doc.Data.Footnotes = notes
		} else {
			doc.Data.Endnotes = notes
		}
	}
	return im.ctx.Err()
}

func (im *importer) readNotePart(kind, part string, notes map[string][]Element, found map[string]bool) error {
	root, err := readPart(im.ctx, im.pkg, part)
	if errors.Is(err, ErrTooComplex) || im.ctx.Err() != nil {
		return err
	}
	rels := im.pkg.Relationships(im.ctx, part)
	for _, n := range root.outermost(kind) {
		key := noteID(kind, n.attr("id"))
		if times := im.skippedNotes[key]; times > 0 {
			im.lose(LossUnreadPart)
			im.out.Omitted.Text.Add(im.region, n.spoken(), times)
		}
		names := im.notes[key]
		if len(names) == 0 {
			continue
		}
		im.startPart()
		b := newBuilder(im, partContext{rels: rels})
		for _, c := range n.children {
			b.blockAndRest(c)
		}
		if err := im.checkSize(); err != nil {
			return err
		}
		content := trimNoteStart(b.finish())
		for _, name := range names {
			if found[key] {
				notes[name] = append(slices.Clone(notes[name]), content...)
				continue
			}
			notes[name] = content
		}
		found[key] = true
	}
	return nil
}

func trimNoteStart(list []Element) []Element {
	for i := range list {
		if list[i].Type != "" {
			return list
		}
		list[i].Value = strings.TrimLeft(list[i].Value, " \t")
		if list[i].Value != "" {
			return list[i:]
		}
	}
	return []Element{{Value: ""}}
}

func notePrefix(kind string) string { return kind[:1] + "n" }

func noteID(kind, id string) string { return numberedID(notePrefix(kind), id) }

func (im *importer) picture(part string) (string, bool) {
	if name, ok := im.hashes[part]; ok {
		return name, name != ""
	}
	im.hashes[part] = ""
	if len(im.out.Pictures) >= maxPictures {
		return "", false
	}
	data, _, err := im.pkg.Picture(im.ctx, part)
	if err != nil {
		return "", false
	}
	name, picture, err := NewPicture(data)
	if err != nil {
		return "", false
	}
	if _, known := im.out.Pictures[name]; !known {
		if im.pictureBytes += len(data); im.pictureBytes > MaxImportedPictureBytes {
			im.pictureBytes -= len(data)
			return "", false
		}
	}
	im.out.Pictures[name] = picture
	im.hashes[part] = name
	return name, true
}

func webpSize(data []byte) (width, height int) {
	const header = 30
	if len(data) < header || string(data[:4]) != "RIFF" || string(data[8:12]) != "WEBP" {
		return 0, 0
	}
	switch b := data[20:]; string(data[12:16]) {
	case "VP8X":
		return 1 + (int(b[4]) | int(b[5])<<8 | int(b[6])<<16), 1 + (int(b[7]) | int(b[8])<<8 | int(b[9])<<16)
	case "VP8L":
		bits := binary.LittleEndian.Uint32(b[1:])
		if b[0] == 0x2f {
			return 1 + int(bits&0x3fff), 1 + int(bits>>14&0x3fff)
		}
	case "VP8 ":
		if b[3] == 0x9d && b[4] == 0x01 && b[5] == 0x2a {
			return int(binary.LittleEndian.Uint16(b[6:]) & 0x3fff), int(binary.LittleEndian.Uint16(b[8:]) & 0x3fff)
		}
	}
	return 0, 0
}

func pictureFile(data []byte, mediaType string) string {
	sum := sha256.Sum256(data)
	return hex.EncodeToString(sum[:16]) + "." + pictureExtensions[mediaType]
}

func NewPicture(data []byte) (string, Picture, error) {
	kind := docx.SniffImage(data[:min(len(data), 512)])
	if kind == "" {
		return "", Picture{}, fmt.Errorf("%w: image type", ErrRejected)
	}
	width, height := webpSize(data)
	if kind != "image/webp" {
		size, _, err := image.DecodeConfig(bytes.NewReader(data))
		if err != nil {
			return "", Picture{}, fmt.Errorf("%w: image content", ErrRejected)
		}
		width, height = size.Width, size.Height
	}
	if width < 1 || height < 1 || width > maxPicturePixels/height {
		return "", Picture{}, fmt.Errorf("%w: image size", ErrRejected)
	}
	return pictureFile(data, kind), Picture{MediaType: kind, Bytes: data}, nil
}

var pictureExtensions = map[string]string{"image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/webp": "webp"}
