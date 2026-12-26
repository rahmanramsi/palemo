package canvasdoc_test

import (
	"bytes"
	"context"
	"encoding/json/v2"
	"errors"
	"strings"
	"testing"

	"github.com/palemo/palemo/v2/api/internal/canvasdoc"
	"github.com/palemo/palemo/v2/api/internal/docx"
	dt "github.com/palemo/palemo/v2/api/internal/docx/docxtest"
)

const wordNamespaces = `xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"`

func packageOf(body, relationships string) []byte {
	return dt.Zip(dt.ContentTypes(false), dt.RootRels(),
		dt.Part{Name: "word/document.xml", Data: []byte(`<w:document ` + wordNamespaces + `><w:body>` + body + `</w:body></w:document>`)},
		dt.Part{Name: "word/_rels/document.xml.rels", Data: []byte(
			`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` + relationships + `</Relationships>`)})
}

func importDocument(t *testing.T, data []byte) canvasdoc.Imported {
	t.Helper()
	imported, err := canvasdoc.Import(context.Background(), data)
	if err != nil {
		t.Fatalf("Import: %v", err)
	}
	return imported
}

func encode(t *testing.T, doc canvasdoc.Document) []byte {
	t.Helper()
	raw, err := json.Marshal(doc)
	if err != nil {
		t.Fatal(err)
	}
	return raw
}

func TestImportedDocumentIsAcceptedAndSurvivesARoundTrip(t *testing.T) {
	t.Parallel()
	body := `<w:p><w:pPr><w:jc w:val="both"/></w:pPr><w:r><w:rPr><w:b/></w:rPr><w:t>Tebal</w:t></w:r><w:r><w:t xml:space="preserve"> biasa</w:t></w:r></w:p>` +
		`<w:p><w:hyperlink r:id="rSafe"><w:r><w:t>panduan</w:t></w:r></w:hyperlink></w:p>` +
		`<w:tbl><w:tblGrid><w:gridCol w:w="3000"/><w:gridCol w:w="3000"/></w:tblGrid>` +
		`<w:tr><w:tc><w:tcPr><w:gridSpan w:val="2"/></w:tcPr><w:p><w:r><w:t>Gabungan</w:t></w:r></w:p></w:tc></w:tr>` +
		`<w:tr><w:tc><w:p><w:r><w:t>A</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>B</w:t></w:r></w:p></w:tc></w:tr></w:tbl><w:p/>`
	links := `<Relationship Id="rSafe" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="https://example.com/a" TargetMode="External"/>`
	first := importDocument(t, packageOf(body, links))
	checked, err := canvasdoc.Validate(encode(t, first.Document))
	if err != nil {
		t.Fatalf("imported document rejected: %v", err)
	}
	exported, err := canvasdoc.Export(context.Background(), checked.Document, first.Pictures, first.Comments)
	if err != nil {
		t.Fatal(err)
	}
	second := importDocument(t, exported)
	_, before := canvasdoc.ReadingOf(first.Document)
	_, after := canvasdoc.ReadingOf(second.Document)
	if before != after {
		t.Fatalf("text changed:\n%q\n%q", before, after)
	}
	raw := string(encode(t, second.Document))
	for _, kept := range []string{`"rowFlex":"alignment"`, `"bold":true`, `"url":"https://example.com/a"`, `"colspan":2`} {
		if !strings.Contains(raw, kept) {
			t.Errorf("round trip lost %s", kept)
		}
	}
}

func TestImportNeverKeepsAnUnsafeLink(t *testing.T) {
	t.Parallel()
	for _, target := range []string{"javascript:alert(1)", "data:text/html,x", "file:///etc/passwd", "vbscript:x"} {
		body := `<w:p><w:hyperlink r:id="rBad"><w:r><w:t>teks</w:t></w:r></w:hyperlink></w:p>`
		rel := `<Relationship Id="rBad" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="` + target + `" TargetMode="External"/>`
		imported := importDocument(t, packageOf(body, rel))
		if raw := string(encode(t, imported.Document)); strings.Contains(raw, `"url"`) || !strings.Contains(raw, "teks") {
			t.Errorf("%s: %s", target, raw)
		}
		if imported.Losses[canvasdoc.LossUnsafeLink] != 1 {
			t.Errorf("%s: loss not reported", target)
		}
	}
}

func TestImportRefusesHostilePackages(t *testing.T) {
	t.Parallel()
	entity := dt.Zip(dt.ContentTypes(false), dt.RootRels(), dt.Part{Name: "word/document.xml", Data: []byte(
		`<!DOCTYPE d [<!ENTITY x SYSTEM "file:///etc/passwd">]><w:document ` + wordNamespaces + `><w:body><w:p><w:r><w:t>&x;</w:t></w:r></w:p></w:body></w:document>`)})
	if _, err := canvasdoc.Import(context.Background(), entity); !errors.Is(err, docx.ErrUnsafe) {
		t.Fatalf("external entity: %v", err)
	}
	if _, err := canvasdoc.Import(context.Background(), []byte("bukan zip")); !errors.Is(err, docx.ErrInvalid) {
		t.Fatalf("not a zip: %v", err)
	}
	deep := packageOf(strings.Repeat("<w:sdt><w:sdtContent>", 20_000)+strings.Repeat("</w:sdtContent></w:sdt>", 20_000), "")
	if _, err := canvasdoc.Import(context.Background(), deep); err == nil {
		t.Log("deep nesting accepted without a crash")
	}
}

func TestValidateAllowsOnlyListedContent(t *testing.T) {
	t.Parallel()
	wrap := func(element string) string {
		return `{"version":"1.3.6","data":{"main":[` + element + `]},"options":{}}`
	}
	picture := strings.Repeat("a", 32) + ".png"
	accepted := map[string]string{
		"text":    `{"value":"halo"}`,
		"picture": `{"type":"image","value":"` + picture + `","width":10,"height":10}`,
		"link":    `{"type":"hyperlink","value":"","url":"https://example.com","valueList":[{"value":"x"}]}`,
	}
	for name, element := range accepted {
		if _, err := canvasdoc.Validate([]byte(wrap(element))); err != nil {
			t.Errorf("%s rejected: %v", name, err)
		}
	}
	nested := `{"value":"x"}`
	for range 12 {
		nested = `{"type":"title","value":"","valueList":[` + nested + `]}`
	}
	rejected := map[string]string{
		"iframe":              `{"type":"block","value":"","block":{"type":"iframe","iframeBlock":{"srcdoc":"<script>1</script>"}}}`,
		"block type":          `{"type":"block","value":""}`,
		"latex":               `{"type":"latex","value":"x^2"}`,
		"control":             `{"type":"control","value":""}`,
		"unknown property":    `{"value":"x","laTexSVG":"data:image/svg+xml,x"}`,
		"remote picture":      `{"type":"image","value":"https://evil.example/p.png"}`,
		"data picture":        `{"type":"image","value":"data:image/png;base64,AAAA"}`,
		"script link":         `{"type":"hyperlink","value":"","url":"javascript:alert(1)","valueList":[{"value":"x"}]}`,
		"address on text":     `{"value":"x","url":"https://example.com"}`,
		"css in colour":       `{"value":"x","color":"red;background:url(//evil.example)"}`,
		"css in font":         `{"value":"x","font":"Arial;}</style>"}`,
		"nested table":        `{"type":"table","value":"","trList":[{"height":1,"tdList":[{"colspan":1,"rowspan":1,"value":[{"type":"table","value":"","trList":[{"height":1,"tdList":[]}]}]}]}]}`,
		"too deep":            nested,
		"negative size":       `{"value":"x","size":-4}`,
		"free-form extension": `{"value":"x","extension":{"html":"<b>"}}`,
	}
	for name, element := range rejected {
		if _, err := canvasdoc.Validate([]byte(wrap(element))); !errors.Is(err, canvasdoc.ErrRejected) {
			t.Errorf("%s accepted: %v", name, err)
		}
	}
	for name, raw := range map[string]string{
		"background picture": `{"version":"1","data":{"main":[]},"options":{"background":{"image":"https://evil.example/x"}}}`,
		"graffiti":           `{"version":"1","data":{"main":[],"graffiti":[]},"options":{}}`,
	} {
		if _, err := canvasdoc.Validate([]byte(raw)); !errors.Is(err, canvasdoc.ErrRejected) {
			t.Errorf("%s accepted: %v", name, err)
		}
	}
}

func TestExportEscapesTextAndSkipsMissingPictures(t *testing.T) {
	t.Parallel()
	doc := canvasdoc.Document{Version: "1", Data: canvasdoc.Data{Main: []canvasdoc.Element{
		{Value: `</w:t><w:evil attr="1">&`}, {Type: canvasdoc.TypeImage, Value: strings.Repeat("b", 32) + ".png", Width: 10, Height: 10}}}}
	data, err := canvasdoc.Export(context.Background(), doc, nil, nil)
	if err != nil {
		t.Fatal(err)
	}
	_, text := canvasdoc.ReadingOf(importDocument(t, data).Document)
	if !strings.Contains(text, `</w:t><w:evil attr="1">&`) {
		t.Fatalf("text = %q", text)
	}
}

func TestSameDocumentGivesTheSameBytes(t *testing.T) {
	t.Parallel()
	f := commented()
	for _, id := range []string{"2", "3", "4", "5"} {
		f.body += paragraph(run("catatan "+id) + `<w:r><w:footnoteReference w:id="` + id + `"/></w:r>`)
		f.footnotes += `<w:footnote w:id="` + id + `">` + paragraph(run("isi "+id)) + `</w:footnote>`
	}
	file := f.bytes()
	first := importDocument(t, file)
	if len(first.Document.Data.Footnotes) != 4 || len(first.Comments) != 5 {
		t.Fatalf("%d footnotes, %d comments", len(first.Document.Data.Footnotes), len(first.Comments))
	}
	raw, err := canvasdoc.Encode(first.Document)
	if err != nil {
		t.Fatal(err)
	}
	word, err := canvasdoc.Export(t.Context(), first.Document, first.Pictures, first.Comments)
	if err != nil {
		t.Fatal(err)
	}
	for range 20 {
		again := importDocument(t, file)
		if other, err := canvasdoc.Encode(again.Document); err != nil || !bytes.Equal(raw, other) {
			t.Fatalf("JSON differs: %v", err)
		}
		if other, err := canvasdoc.Export(t.Context(), again.Document, again.Pictures, again.Comments); err != nil || !bytes.Equal(word, other) {
			t.Fatalf("DOCX differs: %v", err)
		}
	}
}
