package richdoc

import (
	"bytes"
	"context"
	"encoding/json/v2"
	"encoding/xml"
	"errors"
	"fmt"
	"io"
	"maps"
	"slices"
	"strings"

	"github.com/palemo/palemo/api/internal/doctext"
	"github.com/palemo/palemo/api/internal/docx"
)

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
	ctx          context.Context
	pkg          *docx.Package
	styles       *stylesheet
	numbering    numbering
	out          *Imported
	pictureNames map[string]string
	pictureBytes int
	fields       []*field
	unopened     int
	notes        []*node
	noteNumbers  map[string]int
	noteUses     map[string]int64
	skippedNotes map[string]int64
	inMain       bool
	probing      bool
	comments     *commentRanges
	sections     []*node
	tableText    []*node
	nodes        int
	region       doctext.Region
	strange      int
}

func Import(ctx context.Context, data []byte) (Imported, error) {
	pkg, err := docx.OpenPackage(ctx, data)
	if err != nil {
		return Imported{}, err
	}
	comments, ranges := threadsOf(pkg.Comments(ctx))
	im := newImporter(ctx, pkg, ranges)
	im.out.Comments = comments
	if err := im.run(); err != nil {
		return Imported{}, err
	}
	return *im.out, nil
}

func newImporter(ctx context.Context, pkg *docx.Package, ranges *commentRanges) *importer {
	return &importer{ctx: ctx, pkg: pkg, comments: ranges, pictureNames: map[string]string{}, noteNumbers: map[string]int{}, noteUses: map[string]int64{}, skippedNotes: map[string]int64{},
		out: &Imported{Pictures: map[string]Picture{}, Losses: map[string]int{}, Omitted: Omitted{Text: &doctext.Tally{}}}}
}

func (im *importer) lose(what string) { im.out.Losses[what]++ }

func (im *importer) count(nodes int) { im.nodes += nodes }

func (im *importer) checkSize() error {
	if err := im.ctx.Err(); err != nil {
		return err
	}
	if im.nodes > MaxNodes {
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
		case "styles", "numbering":
			root, err := readPart(im.ctx, im.pkg, r.Target)
			if errors.Is(err, ErrTooComplex) || im.ctx.Err() != nil {
				return err
			}
			parts[r.Type] = root
		case "vbaProject":
			im.lose(LossMacros)
		}
	}
	im.styles = readStyles(parts["styles"])
	im.numbering = readNumbering(parts["numbering"], im.styles)

	body := newBuilder(im, rels, documentDepth)
	body.tables, im.inMain = true, true
	if err := im.readBody(main, body); err != nil {
		return err
	}
	blocks := body.finish()
	im.inMain, im.region = false, doctext.Notes
	notes, err := im.readNotes(rels)
	if err != nil {
		return err
	}
	im.out.Document = Document{Schema: SchemaVersion, Doc: Node{Type: TypeDoc, Content: append(blocks, notes...)}}
	if err := im.readBands(rels); err != nil {
		return err
	}
	return im.conclude()
}

type sizeCounter struct{ left int }

func (c *sizeCounter) Write(p []byte) (int, error) {
	if c.left -= len(p); c.left < 0 {
		return 0, ErrTooComplex
	}
	return len(p), nil
}

func (im *importer) conclude() error {
	doc := &im.out.Document
	found := &anchorReader{text: map[string]*anchorText{}}
	found.read(&doc.Doc)
	covered := 0
	for i := range doc.Doc.Content {
		if n := &doc.Doc.Content[i]; n.Type == TypeTable {
			hidden, err := checkGrid(n.Content)
			if err != nil {
				return fmt.Errorf("%w: %w", ErrTooComplex, err)
			}
			covered += hidden
		}
	}
	if found.nodes > MaxNodes || found.runes > MaxTextRunes || covered > maxCoveredCells {
		return ErrTooComplex
	}
	if missing := found.describe(im.out.Comments); missing > 0 {
		im.out.Losses[LossCommentPosition] = missing
	}
	if err := json.MarshalWrite(&sizeCounter{MaxJSONBytes}, doc); err != nil {
		return fmt.Errorf("%w: %w", ErrTooComplex, err)
	}
	return im.ctx.Err()
}

func (im *importer) readBody(main string, b *builder) error {
	tokens, err := im.pkg.Tokens(main)
	if err != nil {
		return readFailure(err)
	}
	defer tokens.Close()
	reader := &treeReader{ctx: im.ctx, tokens: tokens}
	started, inBody, complete := false, false, false
	for {
		if err := im.checkSize(); err != nil {
			return err
		}
		tok, err := tokens.Token()
		if errors.Is(err, io.EOF) {
			return nil
		}
		var block *node
		if err == nil {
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
				block, err = reader.read(t)
			}
		}
		if err != nil {
			if err = readFailure(err); complete && errors.Is(err, docx.ErrInvalid) {
				im.lose(LossUnreadPart)
				return nil
			}
			return err
		}
		if block == nil {
			continue
		}
		im.collectSections(block)
		if block.name == "sectPr" {
			complete = true
			continue
		}
		b.blockAndRest(block)
	}
}

func (im *importer) collectSections(n *node) {
	if n.name == "sectPr" {
		im.sections = append(im.sections, n)
		return
	}
	if n.name != "p" {
		for _, c := range n.children {
			im.collectSections(c)
		}
		return
	}
	if sect := n.child("pPr").child("sectPr"); sect != nil {
		im.sections = append(im.sections, sect)
	}
}

var pageWords = namesOf("halaman", "hal", "page", "pg", "p", "of", "dari", "")

func (im *importer) readBands(rels map[string]docx.Relationship) error {
	seen := map[string]bool{}
	for _, sect := range im.sections {
		for _, ref := range sect.children {
			if ref.name != "headerReference" && ref.name != "footerReference" {
				continue
			}
			rel, ok := rels[ref.attr("id")]
			if !ok || rel.External {
				im.lose(LossUnreadPart)
				continue
			}
			if seen[rel.Target] {
				continue
			}
			seen[rel.Target] = true
			im.out.Omitted.Parts = append(im.out.Omitted.Parts, rel.Target)
			shows, err := im.bandShows(rel.Target)
			if err != nil {
				return err
			}
			if shows {
				im.lose(LossHeaderFooter)
			}
		}
	}
	return nil
}

func (im *importer) bandShows(part string) (bool, error) {
	root, err := readPart(im.ctx, im.pkg, part)
	if im.ctx.Err() != nil {
		return false, im.ctx.Err()
	}
	if err != nil || root == nil {
		return err != nil, nil
	}
	probe := newImporter(im.ctx, im.pkg, &commentRanges{})
	probe.styles, probe.numbering, probe.probing = im.styles, numbering{}, true
	b := newBuilder(probe, im.pkg.Relationships(im.ctx, part), documentDepth)
	for _, n := range root.children {
		b.blockAndRest(n)
		if probe.nodes > MaxNodes {
			return true, nil
		}
	}
	shown := Document{Doc: Node{Type: TypeDoc, Content: b.finish()}}
	if len(probe.out.Pictures) > 0 || probe.out.Losses[LossRemoteImage]+probe.out.Losses[LossImageFormat]+probe.out.Losses[LossDrawing] > 0 {
		return true, nil
	}
	for word := range strings.FieldsSeq(Text(shown)) {
		if !pageWords[strings.ToLower(strings.Trim(word, ".,:;|/-–—()[]"))] {
			return true, nil
		}
	}
	return false, nil
}

func (im *importer) picture(part string) (string, bool) {
	if name, ok := im.pictureNames[part]; ok {
		return name, name != ""
	}
	im.pictureNames[part] = ""
	data, _, err := im.pkg.Picture(im.ctx, part)
	if err != nil {
		return "", false
	}
	name, picture, err := NewPicture(data)
	if err != nil {
		return "", false
	}
	if _, known := im.out.Pictures[name]; !known {
		if len(im.out.Pictures) >= maxPictures || im.pictureBytes+len(data) > MaxImportedPictureBytes {
			return "", false
		}
		im.pictureBytes += len(data)
		im.out.Pictures[name] = picture
	}
	im.pictureNames[part] = name
	return name, true
}
