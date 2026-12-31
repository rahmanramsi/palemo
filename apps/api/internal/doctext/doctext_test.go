package doctext_test

import (
	"context"
	"strings"
	"testing"

	"github.com/palemo/palemo/api/internal/doctext"
	dt "github.com/palemo/palemo/api/internal/docx/docxtest"
)

const relationBase = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/"

func word(body string) []byte {
	rels := `<Relationship Id="n" Type="` + relationBase + `footnotes" Target="footnotes.xml"/><Relationship Id="h" Type="` + relationBase + `header" Target="/word/h.xml"/>`
	return dt.Zip(dt.ContentTypes(false), dt.RootRels(),
		dt.Part{Name: "word/document.xml", Data: []byte(`<w:document><w:body>` + body + `</w:body></w:document>`)},
		dt.Part{Name: "word/_rels/document.xml.rels", Data: []byte(`<Relationships>` + rels + `</Relationships>`)},
		dt.Part{Name: "word/footnotes.xml", Data: []byte(`<w:footnotes><w:footnote w:id="1"><w:p><w:r><w:t>catatan</w:t></w:r></w:p></w:footnote><w:footnote w:id="2"><w:p><w:r><w:t>sisa</w:t></w:r></w:p></w:footnote></w:footnotes>`)},
		dt.Part{Name: "word/h.xml", Data: []byte(`<w:hdr><w:p><w:r><w:t>kepala</w:t></w:r></w:p></w:hdr>`)})
}

func text(s string) string { return `{"type":"text","text":"` + s + `"}` }

func rich(t *testing.T, content string) *doctext.Tally {
	t.Helper()
	out, err := doctext.Rich([]byte(`{"schema":1,"doc":{"type":"doc","content":[{"type":"paragraph","content":[` + content + `]}]}}`))
	if err != nil {
		t.Fatal(err)
	}
	return out
}

func TestMissingCountsTheTextThatIsNotInTheResult(t *testing.T) {
	t.Parallel()
	run := func(s string) string { return `<w:p><w:r><w:t>` + s + `</w:t></w:r></w:p>` }
	mark := func(kind string) string { return `<w:r><w:fldChar w:fldCharType="` + kind + `"/></w:r>` }
	pageField := `<w:p>` + mark("begin") + `<w:r><w:instrText> PAGE </w:instrText></w:r>` + mark("separate") + `<w:r><w:t>12</w:t></w:r>` + mark("end") + `</w:p>`
	cases := map[string]struct {
		body, content string
		missing       int64
	}{
		"same text":           {run("Satu dua"), text("satu") + "," + text(" DUA"), 0},
		"one word missing":    {run("satu dua"), text("satu"), 3},
		"text order":          {run("satu dua"), text("dua satu"), 0},
		"foreign element":     {run("a<x>bcd</x>"), text("a"), 3},
		"text in a table":     {run("xyz"), `{"type":"table","content":[{"type":"tableRow","content":[{"type":"tableCell","content":[` + text("xy") + `]}]}]}`, 1},
		"text with marks":     {run("xyz"), `{"type":"text","marks":[{"type":"link","attrs":{"href":"https://a.id"}}],"text":"xyz"}`, 0},
		"link address":        {run("abc"), `{"type":"text","marks":[{"type":"link","attrs":{"href":"abc"}}],"text":"x"}`, 3},
		"picture name":        {run("abc"), `{"type":"image","attrs":{"name":"abc","alt":"abc"}}`, 3},
		"attribute as a name": {run("text"), `{"type":"image","attrs":{"alt":"text","name":"x"}}`, 4},
		"page number":         {pageField, "", 0},
		"deleted text":        {`<w:p><w:del><w:r><w:delText>abc</w:delText></w:r></w:del><w:moveFrom><w:r><w:t>abc</w:t></w:r></w:moveFrom></w:p>`, "", 0},
		"known symbol":        {`<w:p><w:r><w:sym w:char="F0B7"/></w:r></w:p>`, text("•"), 0},
		"missing symbol":      {`<w:p><w:r><w:sym w:char="F0B7"/></w:r></w:p>`, "", 1},
		"note text":           {`<w:p><w:r><w:footnoteReference w:id="1"/></w:r></w:p>`, text("1") + "," + text("catatan"), 0},
		"missing note":        {`<w:p><w:r><w:footnoteReference w:id="1"/></w:r></w:p>`, text("1"), 7},
		"missing header":      {`<w:sectPr><w:headerReference r:id="h"/></w:sectPr>`, "", 6},
		"choice and fallback": {`<mc:AlternateContent><mc:Choice>` + run("ab") + `</mc:Choice><mc:Fallback>` + run("ab") + `</mc:Fallback></mc:AlternateContent>`, text("ab"), 0},
	}
	for name, c := range cases {
		source, err := doctext.ReadWord(context.Background(), word(c.body), nil)
		if err != nil || !source.Complete {
			t.Fatalf("%s: %v, complete %v", name, err, source.Complete)
		}
		if got := doctext.Missing(source.Text, rich(t, c.content), nil); got != c.missing {
			t.Errorf("%s: %d missing, want %d", name, got, c.missing)
		}
	}
}

func TestOmittedTextIsNotMissing(t *testing.T) {
	t.Parallel()
	data := word(`<w:p><w:r><w:t>satu dua</w:t></w:r></w:p><w:sectPr><w:headerReference r:id="h"/></w:sectPr>`)
	source, err := doctext.ReadWord(context.Background(), data, []string{"word/h.xml"})
	if err != nil {
		t.Fatal(err)
	}
	omitted := &doctext.Tally{}
	omitted.Add(doctext.Main, "dua", 1)
	if n := doctext.Missing(source.Text, rich(t, text("satu")), omitted); n != 0 {
		t.Fatalf("%d missing", n)
	}
	if n := doctext.Missing(source.Text, rich(t, ""), omitted); n != 4 {
		t.Fatalf("%d missing, want the word nobody recorded", n)
	}
	omitted.Add(doctext.Notes, "satu", 1)
	if n := doctext.Missing(source.Text, rich(t, ""), omitted); n != 0 {
		t.Fatalf("%d missing: the document has one flow, so notes explain gaps in the main text", n)
	}
}

func TestReadWordRefusesDeepNestingAndBadFiles(t *testing.T) {
	t.Parallel()
	for name, data := range map[string][]byte{"no zip": []byte("x"), "deep": word(strings.Repeat("<a>", 5000) + strings.Repeat("</a>", 5000)), "broken": word("<w:p")} {
		if _, err := doctext.ReadWord(context.Background(), data, nil); err == nil {
			t.Errorf("%s: read", name)
		}
	}
}

func TestRichRefusesWhatIsNotADocument(t *testing.T) {
	t.Parallel()
	for _, raw := range []string{"", "[]", `"text"`, `{"doc":`, `{"doc":{"text":"a"}`} {
		if _, err := doctext.Rich([]byte(raw)); err == nil {
			t.Errorf("%q: read", raw)
		}
	}
}
