package richdoc_test

import (
	"bytes"
	"context"
	"encoding/json/v2"
	"errors"
	"image"
	"image/png"
	"maps"
	"os"
	"path/filepath"
	"reflect"
	"testing"

	"github.com/palemo/palemo/api/internal/doctext"
	dt "github.com/palemo/palemo/api/internal/docx/docxtest"
	"github.com/palemo/palemo/api/internal/richdoc"
)

func storedFixtures(t testing.TB, kind string) map[string][]byte {
	t.Helper()
	names, err := filepath.Glob("testdata/" + kind + "-*.json")
	if err != nil || len(names) == 0 {
		t.Fatalf("fixtures: %v", err)
	}
	out := map[string][]byte{}
	for _, name := range names {
		raw, err := os.ReadFile(name)
		if err != nil {
			t.Fatal(err)
		}
		out[filepath.Base(name)] = raw
	}
	return out
}

func TestSharedFixtures(t *testing.T) {
	t.Parallel()
	for name, raw := range storedFixtures(t, "valid") {
		checked, err := richdoc.Validate(raw)
		if err != nil {
			t.Errorf("%s: %v", name, err)
			continue
		}
		encoded, err := richdoc.Encode(checked.Document)
		if err != nil {
			t.Fatal(err)
		}
		var before, after any
		if err := errors.Join(json.Unmarshal(raw, &before), json.Unmarshal(encoded, &after)); err != nil {
			t.Fatal(err)
		}
		if !reflect.DeepEqual(before, after) {
			t.Errorf("%s: encoding changed the document\n%s", name, encoded)
		}
		again, err := richdoc.Validate(encoded)
		if err != nil || !reflect.DeepEqual(again, checked) {
			t.Errorf("%s: not stable: %v", name, err)
		}
	}
	for name, raw := range storedFixtures(t, "rejected") {
		if _, err := richdoc.Validate(raw); !errors.Is(err, richdoc.ErrRejected) {
			t.Errorf("%s: %v", name, err)
		} else {
			t.Logf("%s: %v", name, err)
		}
	}
	empty, err := richdoc.Encode(richdoc.Empty())
	if err != nil || !bytes.Equal(empty, []byte(`{"schema":1,"doc":{"type":"doc","content":[{"type":"paragraph"}]}}`)) {
		t.Errorf("empty document: %s, %v", empty, err)
	}
}

const wordNamespaces = `xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"`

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

func comment(id, para, author, text string) string {
	return `<w:comment w:id="` + id + `" w:author="` + author + `" w:date="2026-12-15T07:20:24Z"><w:p w14:paraId="` + para + `">` + run(text) + `</w:p></w:comment>`
}

func starts(id string) string { return `<w:commentRangeStart w:id="` + id + `"/>` }

func ends(id string) string {
	return `<w:commentRangeEnd w:id="` + id + `"/><w:r><w:commentReference w:id="` + id + `"/></w:r>`
}

func commented() fixture {
	return fixture{
		body: paragraph(run("awal ")+starts("0")+run("satu ")+starts("1")+run("dua")) +
			paragraph(run("tiga ")+ends("0")+run("empat")+ends("1")+run(" akhir")) +
			`<w:tbl><w:tblGrid><w:gridCol w:w="2000"/><w:gridCol w:w="2000"/></w:tblGrid><w:tr><w:tc>` + paragraph(starts("3")+run("sel A")) +
			`</w:tc><w:tc>` + paragraph(run("sel B")+ends("3")) + `</w:tc></w:tr></w:tbl>` + paragraph(run("tutup")),
		comments: comment("0", "10000001", "Rina", "Komentar") + comment("1", "10000002", "Budi", "Tumpang") +
			comment("2", "10000003", "Budi", "Balasan") + comment("3", "10000004", "Sari", "Sel") + comment("4", "10000005", "Sari", "Tanpa tempat"),
		extended: `<w15:commentEx w15:paraId="10000001" w15:done="0"/><w15:commentEx w15:paraId="10000002" w15:done="1"/>` +
			`<w15:commentEx w15:paraId="10000003" w15:paraIdParent="10000001" w15:done="0"/>`,
	}
}

func importDocument(t testing.TB, data []byte) richdoc.Imported {
	t.Helper()
	imported, err := richdoc.Import(context.Background(), data)
	if err != nil {
		t.Fatalf("Import: %v", err)
	}
	return imported
}

func encode(t testing.TB, doc richdoc.Document) []byte {
	t.Helper()
	raw, err := richdoc.Encode(doc)
	if err != nil {
		t.Fatalf("Encode: %v", err)
	}
	return raw
}

func mustStore(t testing.TB, imported richdoc.Imported) richdoc.Checked {
	t.Helper()
	raw := encode(t, imported.Document)
	checked, err := richdoc.Validate(raw)
	if err != nil {
		t.Fatalf("Validate: %v\n%.2000s", err, raw)
	}
	for _, name := range checked.Pictures {
		if _, ok := imported.Pictures[name]; !ok {
			t.Fatalf("picture %s has no bytes", name)
		}
	}
	return checked
}

type threadLine struct {
	author, text, date, group, anchor, parent string
	resolved                                  bool
}

func threads(list []richdoc.Comment) []threadLine {
	texts := map[string]string{}
	for _, c := range list {
		texts[c.ID] = c.Text
	}
	var out []threadLine
	for _, c := range list {
		line := threadLine{author: c.Author, text: c.Text, group: c.Group, resolved: c.Resolved}
		if c.Date != nil {
			line.date = c.Date.String()
		}
		if c.Anchor != nil {
			line.anchor = *c.Anchor
		}
		if c.ParentID != nil {
			line.parent = texts[*c.ParentID]
		}
		out = append(out, line)
	}
	return out
}

func mustRoundTrip(t testing.TB, imported richdoc.Imported) richdoc.Imported {
	t.Helper()
	first := mustStore(t, imported)
	data, losses, err := richdoc.ExportWithLosses(context.Background(), first.Document, imported.Pictures, imported.Comments)
	if err != nil {
		t.Fatalf("Export: %v", err)
	}
	checkWordFile(t, data)
	if n := missingAfterExport(t, first.Document, data); n != 0 {
		t.Fatalf("%d characters missing in the Word file", n)
	}
	again := importDocument(t, data)
	if before, after := encode(t, imported.Document), encode(t, again.Document); !bytes.Equal(before, after) {
		t.Fatalf("round trip changed the document\n%s\n%s", before, after)
	}
	if before, after := threads(imported.Comments), threads(again.Comments); !reflect.DeepEqual(before, after) {
		t.Fatalf("round trip changed the comments\n%+v\n%+v", before, after)
	}
	if imported.Losses[richdoc.LossCommentPosition] != losses[richdoc.LossCommentPosition] {
		t.Fatalf("comments without a place: %v, %v", imported.Losses, losses)
	}
	if !maps.EqualFunc(imported.Pictures, again.Pictures, func(a, b richdoc.Picture) bool { return bytes.Equal(a.Bytes, b.Bytes) }) {
		t.Fatal("round trip changed the pictures")
	}
	return again
}

func richText(t testing.TB, doc richdoc.Document) *doctext.Tally {
	t.Helper()
	shown, err := doctext.Rich(encode(t, doc))
	if err != nil {
		t.Fatal(err)
	}
	return shown
}

func missingAfterImport(t testing.TB, data []byte, imported richdoc.Imported) int64 {
	t.Helper()
	source, err := doctext.ReadWord(context.Background(), data, imported.Omitted.Parts)
	if err != nil {
		t.Fatal(err)
	}
	return doctext.Missing(source.Text, richText(t, imported.Document), imported.Omitted.Text)
}

func missingAfterExport(t testing.TB, doc richdoc.Document, exported []byte) int64 {
	t.Helper()
	result, err := doctext.ReadWord(context.Background(), exported, nil)
	if err != nil || !result.Complete {
		t.Fatalf("ReadWord: %v, complete %v", err, result.Complete)
	}
	return doctext.Missing(richText(t, doc), result.Text, nil)
}
