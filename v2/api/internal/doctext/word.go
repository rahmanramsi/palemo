package doctext

import (
	"archive/zip"
	"bytes"
	"context"
	"encoding/xml"
	"errors"
	"io"
	"path"
	"regexp"
	"slices"
	"strconv"
	"strings"
)

const (
	maxPartBytes        = 128 << 20
	maxNesting          = 512
	maxOpenFields       = 64
	maxInstruction      = 4096
	maxPageNumberLength = 24
)

var (
	pageNumber = regexp.MustCompile(`(?i)^\P{L}*(?:m{0,4}(?:cm|cd|d?c{0,3})(?:xc|xl|l?x{0,3})(?:ix|iv|v?i{0,3}))?\P{L}*$`)
	errWord    = errors.New("doctext: not a readable Word document")

	notShown = map[string]bool{"rPr": true, "pPr": true, "sectPr": true, "tblPr": true, "tblPrEx": true, "tblGrid": true, "trPr": true, "tcPr": true,
		"sdtPr": true, "sdtEndPr": true, "smartTagPr": true, "customXmlPr": true, "fldChar": true, "fldData": true, "ffData": true,
		"instrText": true, "delText": true, "delInstrText": true, "OLEObject": true, "ClientData": true,
		"positionH": true, "positionV": true, "sizeRelH": true, "sizeRelV": true}
)

type Word struct {
	Text     *Tally
	Complete bool
}

type wordReader struct {
	ctx      context.Context
	files    map[string]*zip.File
	out      Word
	refs     map[string]int64
	bandRefs []string
}

type relation struct {
	id, kind, target string
	external         bool
}

func ReadWord(ctx context.Context, data []byte, omittedParts []string) (Word, error) {
	archive, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil && !errors.Is(err, zip.ErrInsecurePath) {
		return Word{}, errWord
	}
	r := &wordReader{ctx: ctx, files: map[string]*zip.File{}, refs: map[string]int64{}, out: Word{Text: &Tally{}, Complete: true}}
	for _, f := range archive.File {
		if name := partKey(f.Name); r.files[name] == nil {
			r.files[name] = f
		}
	}
	main := "word/document.xml"
	for _, rel := range r.relations("") {
		if rel.kind == "officeDocument" && !rel.external {
			main = rel.target
			break
		}
	}
	if err := r.part(main, &walker{r: r, at: Main, times: 1, body: true}); err != nil {
		return Word{}, err
	}
	rels := r.relations(main)
	byID := map[string]relation{}
	for _, rel := range rels {
		byID[rel.id] = rel
	}
	seen := map[string]bool{}
	for _, name := range omittedParts {
		seen[partKey(name)] = true
	}
	for _, id := range r.bandRefs {
		if rel, known := byID[id]; known && !rel.external && !seen[partKey(rel.target)] {
			seen[partKey(rel.target)] = true
			r.optional(rel.target, &walker{r: r, at: Bands, times: 1})
		}
	}
	for _, rel := range rels {
		if len(r.refs) > 0 && !rel.external && (rel.kind == "footnotes" || rel.kind == "endnotes") {
			r.optional(rel.target, &walker{r: r, at: Notes, note: strings.TrimSuffix(rel.kind, "s")})
		}
	}
	return r.out, ctx.Err()
}

func partKey(name string) string { return strings.ToLower(strings.TrimPrefix(name, "/")) }

func (r *wordReader) optional(name string, w *walker) {
	if r.files[partKey(name)] != nil && r.part(name, w) != nil {
		r.out.Complete = false
	}
}

func (r *wordReader) open(name string) (*xml.Decoder, func(), error) {
	f := r.files[partKey(name)]
	if f == nil || f.UncompressedSize64 > maxPartBytes {
		return nil, nil, errWord
	}
	body, err := f.Open()
	if err != nil {
		return nil, nil, errWord
	}
	return xml.NewDecoder(io.LimitReader(body, maxPartBytes)), func() { _ = body.Close() }, nil
}

func (r *wordReader) relations(part string) []relation {
	var out []relation
	dec, done, err := r.open(path.Join(path.Dir(part), "_rels", path.Base("/"+part)+".rels"))
	if part == "" {
		dec, done, err = r.open("_rels/.rels")
	}
	if err != nil {
		return out
	}
	defer done()
	for {
		tok, err := dec.RawToken()
		if err != nil {
			return out
		}
		start, ok := tok.(xml.StartElement)
		if !ok || start.Name.Local != "Relationship" {
			continue
		}
		rel := relation{id: attribute(start, "Id"), kind: path.Base(attribute(start, "Type")), target: attribute(start, "Target"), external: strings.EqualFold(attribute(start, "TargetMode"), "External")}
		if !strings.HasPrefix(rel.target, "/") {
			rel.target = path.Join("/", path.Dir(part), rel.target)
		}
		out = append(out, rel)
	}
}

func attribute(start xml.StartElement, name string) string {
	for _, a := range start.Attr {
		if a.Name.Local == name {
			return a.Value
		}
	}
	return ""
}

type frame struct {
	name      string
	hidden    bool
	deleted   bool
	skipped   bool
	alternate bool
	found     bool
	before    int64
}

type openField struct {
	instruction strings.Builder
	inResult    bool
	page        bool
	direct      strings.Builder
	nested      strings.Builder
	number      strings.Builder
}

type walker struct {
	r          *wordReader
	at         Region
	times      int64
	body       bool
	note       string
	noteDepth  int
	stack      []frame
	fields     []*openField
	unopened   int
	paragraphs int
	written    int64
}

func (r *wordReader) part(name string, w *walker) error {
	dec, done, err := r.open(name)
	if err != nil {
		return err
	}
	defer done()
	for n := 0; ; n++ {
		if n%4096 == 0 && r.ctx.Err() != nil {
			return r.ctx.Err()
		}
		tok, err := dec.RawToken()
		if errors.Is(err, io.EOF) {
			w.dropFields()
			return nil
		}
		if err != nil {
			return errWord
		}
		switch t := tok.(type) {
		case xml.StartElement:
			if len(w.stack) == maxNesting {
				return errWord
			}
			w.start(t)
		case xml.EndElement:
			if len(w.stack) == 0 {
				return errWord
			}
			w.end()
		case xml.CharData:
			w.characters(t)
		}
	}
}

func (w *walker) start(t xml.StartElement) {
	f := frame{name: t.Name.Local, before: w.written}
	if n := len(w.stack); n > 0 {
		parent := &w.stack[n-1]
		f.hidden, f.deleted, f.skipped = parent.hidden, parent.deleted, parent.skipped || parent.alternate && parent.found
	}
	f.hidden = f.name != "p" && f.name != "r" && f.name != "t" && (f.hidden || notShown[f.name])
	f.deleted = f.deleted || f.name == "del" || f.name == "moveFrom"
	f.alternate = f.name == "AlternateContent"
	w.stack = append(w.stack, f)
	if f.deleted || f.skipped {
		return
	}
	switch f.name {
	case "p":
		w.paragraphs++
	case "sym":
		w.symbol(attribute(t, "char"))
	case "noBreakHyphen":
		w.write("\u2011")
	case "footnoteReference", "endnoteReference":
		if w.body {
			w.r.refs[strings.TrimSuffix(f.name, "Reference")+attribute(t, "id")]++
			w.written++
		}
	case "headerReference", "footerReference":
		if w.body {
			w.r.bandRefs = append(w.r.bandRefs, attribute(t, "id"))
		}
	case "fldSimple":
		field := &openField{}
		field.instruction.WriteString(attribute(t, "instr"))
		field.showResult()
		w.fields = append(w.fields, field)
	case "fldChar":
		w.fieldMark(attribute(t, "fldCharType"))
	case w.note:
		if w.noteDepth == 0 {
			w.times, w.noteDepth = w.r.refs[w.note+attribute(t, "id")], len(w.stack)
		}
	}
}

func (w *walker) end() {
	last := len(w.stack) - 1
	f := w.stack[last]
	w.stack = w.stack[:last]
	if last > 0 && w.stack[last-1].alternate && w.written > f.before {
		w.stack[last-1].found = true
	}
	if w.noteDepth > last {
		w.noteDepth, w.times = 0, 0
	}
	if f.deleted || f.skipped {
		return
	}
	switch f.name {
	case "fldSimple":
		w.closeField()
	case "p":
		if w.paragraphs--; w.paragraphs == 0 {
			w.dropFields()
		}
	}
}

func (w *walker) characters(text []byte) {
	if len(w.stack) == 0 {
		return
	}
	f := &w.stack[len(w.stack)-1]
	if f.deleted || f.skipped {
		return
	}
	if f.name == "instrText" {
		if n := len(w.fields); n > 0 && w.unopened == 0 && !w.fields[n-1].inResult {
			if at := &w.fields[n-1].instruction; at.Len() < maxInstruction {
				at.Write(text[:min(len(text), maxInstruction)])
			}
		}
		return
	}
	if f.name == "t" || !f.hidden {
		w.write(string(text))
	}
}

func (w *walker) symbol(char string) {
	code, err := strconv.ParseUint(char, 16, 21)
	if err == nil {
		if _, shown := bucketOf(rune(code)); !shown { //nolint:gosec
			return
		}
	}
	w.write(string(unknownSymbol))
}

func (w *walker) write(text string) {
	if visibleRunes(text) == 0 {
		return
	}
	w.written++
	for i, f := range w.fields {
		switch {
		case f.inResult && !f.page:
			continue
		case f.inResult:
			f.number.WriteString(text)
		case i == len(w.fields)-1:
			f.direct.WriteString(text)
		default:
			f.nested.WriteString(text)
		}
		return
	}
	w.r.out.Text.Add(w.at, text, w.times)
}

func (f *openField) showResult() {
	f.inResult = true
	words := strings.Fields(f.instruction.String())
	f.page = len(words) > 0 && slices.Contains([]string{"PAGE", "NUMPAGES", "SECTIONPAGES"}, strings.ToUpper(words[0]))
}

func (w *walker) fieldMark(kind string) {
	n := len(w.fields)
	switch kind {
	case "begin":
		if n == maxOpenFields {
			w.unopened++
			return
		}
		w.fields = append(w.fields, &openField{})
	case "separate":
		if n > 0 && w.unopened == 0 && !w.fields[n-1].inResult {
			w.fields[n-1].showResult()
		}
	case "end":
		if w.unopened > 0 {
			w.unopened--
			return
		}
		w.closeField()
	}
}

func (w *walker) closeField() {
	last := len(w.fields) - 1
	if last < 0 {
		return
	}
	f := w.fields[last]
	w.fields = w.fields[:last]
	w.write(f.direct.String())
	if number := f.number.String(); visibleRunes(number) > maxPageNumberLength || !pageNumber.MatchString(number) {
		w.write(f.number.String())
	}
}

func (w *walker) dropFields() {
	w.unopened = 0
	open := w.fields
	w.fields = nil
	var texts []string
	for _, f := range open {
		texts = append(texts, f.direct.String())
		if f.inResult && !f.page {
			f.direct.Reset()
			w.fields = append(w.fields, f)
			continue
		}
		texts = append(texts, f.nested.String(), f.number.String())
	}
	for _, text := range texts {
		w.write(text)
	}
}
