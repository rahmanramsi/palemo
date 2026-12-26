package canvasdoc_test

import (
	"bytes"
	"context"
	"image"
	"image/png"
	"strings"
	"testing"

	"github.com/palemo/palemo/v2/api/internal/canvasdoc"
	dt "github.com/palemo/palemo/v2/api/internal/docx/docxtest"
)

const officeRelation = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/"

type fixture struct {
	body, styles, numbering, comments, extended, footnotes, relations string
	parts                                                             []dt.Part
}

func relation(id, kind, target string) string {
	return `<Relationship Id="` + id + `" Type="` + officeRelation + kind + `" Target="` + target + `"/>`
}

func (f fixture) bytes() []byte {
	relations := f.relations
	parts := append([]dt.Part{dt.ContentTypes(false), dt.RootRels()}, f.parts...)
	add := func(kind, root, content string) {
		if content == "" {
			return
		}
		relations += relation("fix"+kind, kind, kind+".xml")
		parts = append(parts, dt.Part{Name: "word/" + kind + ".xml", Data: []byte(`<w:` + root + ` ` + wordNamespaces +
			` xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml">` + content + `</w:` + root + `>`)})
	}
	add("styles", "styles", f.styles)
	add("numbering", "numbering", f.numbering)
	add("comments", "comments", f.comments)
	add("footnotes", "footnotes", f.footnotes)
	if f.extended != "" {
		relations += `<Relationship Id="fixX" Type="http://schemas.microsoft.com/office/2011/relationships/commentsExtended" Target="commentsExtended.xml"/>`
		parts = append(parts, dt.Part{Name: "word/commentsExtended.xml", Data: []byte(
			`<w15:commentsEx xmlns:w15="http://schemas.microsoft.com/office/word/2012/wordml">` + f.extended + `</w15:commentsEx>`)})
	}
	parts = append(parts,
		dt.Part{Name: "word/document.xml", Data: []byte(`<w:document ` + wordNamespaces +
			` xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><w:body>` + f.body + `</w:body></w:document>`)},
		dt.Part{Name: "word/_rels/document.xml.rels", Data: []byte(
			`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` + relations + `</Relationships>`)})
	return dt.Zip(parts...)
}

func run(text string) string {
	return `<w:r><w:t xml:space="preserve">` + text + `</w:t></w:r>`
}

func paragraph(content string) string { return `<w:p>` + content + `</w:p>` }

func numbered(id, level, text string) string {
	return `<w:p><w:pPr><w:numPr><w:ilvl w:val="` + level + `"/><w:numId w:val="` + id + `"/></w:numPr></w:pPr>` + run(text) + `</w:p>`
}

const twoLists = `<w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/></w:lvl>` +
	`<w:lvl w:ilvl="1"><w:start w:val="1"/><w:numFmt w:val="lowerLetter"/><w:lvlText w:val="%2)"/></w:lvl>` +
	`<w:lvl w:ilvl="2"><w:start w:val="1"/><w:numFmt w:val="lowerRoman"/><w:lvlText w:val="%3."/></w:lvl></w:abstractNum>` +
	`<w:abstractNum w:abstractNumId="1"><w:lvl w:ilvl="0"><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/></w:lvl></w:abstractNum>` +
	`<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num><w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num>`

func pngBytes(t testing.TB) []byte {
	t.Helper()
	var out bytes.Buffer
	if err := png.Encode(&out, image.NewRGBA(image.Rect(0, 0, 4, 4))); err != nil {
		t.Fatal(err)
	}
	return out.Bytes()
}

func everyElement(d canvasdoc.Document) []canvasdoc.Element {
	var out []canvasdoc.Element
	var walk func([]canvasdoc.Element)
	walk = func(list []canvasdoc.Element) {
		for _, e := range list {
			out = append(out, e)
			walk(e.ValueList)
			for _, tr := range e.TrList {
				for _, td := range tr.TdList {
					walk(td.Value)
				}
			}
		}
	}
	walk(d.Data.Main)
	for _, notes := range []map[string][]canvasdoc.Element{d.Data.Footnotes, d.Data.Endnotes} {
		for _, list := range notes {
			walk(list)
		}
	}
	return out
}

func markedText(d canvasdoc.Document, group string) string {
	var out strings.Builder
	for _, e := range everyElement(d) {
		for _, g := range e.GroupIDs {
			if g == group {
				out.WriteString(e.Value)
			}
		}
	}
	return out.String()
}

func mustStore(t testing.TB, imported canvasdoc.Imported) canvasdoc.Checked {
	t.Helper()
	raw, err := canvasdoc.Encode(imported.Document)
	if err != nil {
		t.Fatalf("Encode: %v", err)
	}
	checked, err := canvasdoc.Validate(raw)
	if err != nil {
		t.Fatalf("Validate: %v", err)
	}
	for _, name := range checked.Pictures {
		if _, ok := imported.Pictures[name]; !ok {
			t.Fatalf("picture %s has no bytes", name)
		}
	}
	return checked
}

func mustRoundTrip(t testing.TB, imported canvasdoc.Imported) canvasdoc.Imported {
	t.Helper()
	first := mustStore(t, imported)
	data, err := canvasdoc.Export(context.Background(), first.Document, imported.Pictures, imported.Comments)
	if err != nil {
		t.Fatalf("Export: %v", err)
	}
	again, err := canvasdoc.Import(context.Background(), data)
	if err != nil {
		t.Fatalf("second Import: %v", err)
	}
	before, _ := canvasdoc.Encode(imported.Document)
	after, _ := canvasdoc.Encode(again.Document)
	if !bytes.Equal(before, after) {
		t.Fatalf("round trip changed the document\n%s\n%s", before, after)
	}
	return again
}
