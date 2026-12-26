package canvasdoc_test

import (
	"context"
	"errors"
	"flag"
	"slices"
	"testing"
	"time"

	"github.com/palemo/palemo/v2/api/internal/canvasdoc"
	"github.com/palemo/palemo/v2/api/internal/doctext"
	dt "github.com/palemo/palemo/v2/api/internal/docx/docxtest"
)

const fuzzLimit = 10 * time.Second

func within(t *testing.T, work func()) {
	t.Helper()
	start := time.Now()
	work()
	if spent := time.Since(start); spent > fuzzLimit && flag.Lookup("test.fuzz").Value.String() != "" {
		t.Fatalf("took %v", spent)
	}
}

func canvasText(t *testing.T, doc canvasdoc.Document) *doctext.Tally {
	t.Helper()
	raw, err := canvasdoc.Encode(doc)
	if err != nil {
		t.Fatal(err)
	}
	shown, err := doctext.Canvas(raw)
	if err != nil {
		t.Fatal(err)
	}
	return shown
}

func missingAfterImport(t *testing.T, data []byte, imported canvasdoc.Imported) int64 {
	t.Helper()
	source, err := doctext.ReadWord(context.Background(), data, imported.Omitted.Parts)
	if err != nil {
		t.Fatal(err)
	}
	return doctext.Missing(source.Text, canvasText(t, imported.Document), imported.Omitted.Text)
}

func missingAfterExport(t *testing.T, doc canvasdoc.Document, exported []byte) int64 {
	t.Helper()
	result, err := doctext.ReadWord(context.Background(), exported, nil)
	if err != nil || !result.Complete {
		t.Fatalf("ReadWord: %v, complete %v", err, result.Complete)
	}
	return doctext.Missing(canvasText(t, doc), result.Text, nil)
}

func hasContainerText(doc canvasdoc.Document) bool {
	d := doc.Data
	d.Main = slices.Concat(d.Main, d.Header, d.HeaderFirst, d.HeaderEven, d.Footer, d.FooterFirst, d.FooterEven)
	return slices.ContainsFunc(everyElement(canvasdoc.Document{Data: d}), func(e canvasdoc.Element) bool {
		return e.Value != "" && (e.Type == canvasdoc.TypeTitle || e.Type == canvasdoc.TypeList || e.Type == canvasdoc.TypeHyperlink || e.Type == canvasdoc.TypeTable)
	})
}

func checkImport(t *testing.T, data []byte) {
	within(t, func() {
		imported, err := canvasdoc.Import(context.Background(), data)
		if err != nil {
			return
		}
		checked := mustStore(t, imported)
		if n := missingAfterImport(t, data, imported); n > 0 {
			t.Fatalf("%d characters missing, losses %v", n, imported.Losses)
		}
		canvasdoc.ReadingOf(checked.Document)
		exported, err := canvasdoc.Export(context.Background(), checked.Document, imported.Pictures, imported.Comments)
		if err != nil {
			t.Fatalf("Export: %v", err)
		}
		if n := missingAfterExport(t, checked.Document, exported); n > 0 {
			t.Fatalf("%d characters missing in the Word file", n)
		}
		again, err := canvasdoc.Import(context.Background(), exported)
		if err != nil && !errors.Is(err, canvasdoc.ErrTooComplex) {
			t.Fatalf("second Import: %v", err)
		}
		if err == nil {
			mustStore(t, again)
		}
	})
}

func FuzzImport(f *testing.F) {
	f.Add(commented().bytes())
	f.Add(picture("media/a.png").with("word/media/a.png", pngBytes(f)).bytes())
	f.Add(dt.WithPictures())
	f.Fuzz(checkImport)
}

func FuzzImportParts(f *testing.F) {
	c := commented()
	f.Add(c.body, c.comments, bandedStyle, twoLists)
	f.Add(`<w:tbl><w:tblPr><w:tblStyle w:val="Banded"/></w:tblPr><w:tr><w:tc><w:tcPr><w:gridSpan w:val="2"/><w:vMerge w:val="restart"/></w:tcPr><w:p/></w:tc></w:tr></w:tbl><w:sectPr><w:pgSz w:w="1" w:h="2"/></w:sectPr>`, "", bandedStyle, twoLists)
	f.Add(numbered("1", "0", "a")+numbered("1", "2", "b")+numbered("2", "0", "c"), "", cyclicStyles(), twoLists)
	f.Add(paragraph(`<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText>HYPERLINK "https://x.id"</w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>`+run("a")+`<w:r><w:fldChar w:fldCharType="end"/></w:r>`)+
		paragraph(`<w:r><w:br w:type="page"/><w:tab/><w:br/></w:r>`)+`<w:p><w:pPr><w:pBdr><w:top w:val="single" w:sz="4"/></w:pBdr><w:sectPr/></w:pPr></w:p>`, "", "", "")
	f.Fuzz(func(t *testing.T, body, comments, styles, numbering string) {
		checkImport(t, fixture{body: body, comments: comments, styles: styles, numbering: numbering}.bytes())
	})
}

func seedJSON(f *testing.F) {
	f.Helper()
	add := func(d canvasdoc.Document) {
		raw, err := canvasdoc.Encode(d)
		if err != nil {
			f.Fatal(err)
		}
		f.Add(raw)
	}
	add(canvasdoc.Empty())
	for _, data := range [][]byte{commented().bytes(), dt.WithPictures(),
		fixture{styles: headingStyles, numbering: twoLists, body: readingBody, relations: readingRelations}.bytes(),
		fixture{footnotes: `<w:footnote w:id="1">` + paragraph(run("catatan")) + `</w:footnote>`, body: paragraph(run("a") + `<w:r><w:footnoteReference w:id="1"/></w:r>`)}.bytes()} {
		imported, err := canvasdoc.Import(context.Background(), data)
		if err != nil {
			f.Fatal(err)
		}
		add(imported.Document)
	}
	f.Add([]byte(`{"version":"1","data":{"main":[{"type":"table","value":"","trList":[{"height":1,"tdList":[{"colspan":9,"rowspan":9,"value":[]}]}]}]},"options":{}}`))
	f.Add([]byte(`{"version":"1","data":{"main":[{"value":"\u200b","paragraphBorder":{}},{"type":"title","value":"","level":"first"}]},"options":{"margins":[1,1,1,1]}}`))
}

func FuzzValidate(f *testing.F) {
	seedJSON(f)
	f.Fuzz(func(t *testing.T, raw []byte) {
		within(t, func() {
			checked, err := canvasdoc.Validate(raw)
			if err != nil {
				return
			}
			again, err := canvasdoc.Encode(checked.Document)
			if err != nil {
				t.Fatal(err)
			}
			if _, err := canvasdoc.Validate(again); err != nil {
				t.Fatalf("not stable: %v", err)
			}
			canvasdoc.ReadingOf(checked.Document)
		})
	})
}

func FuzzExport(f *testing.F) {
	seedJSON(f)
	comments := []canvasdoc.Comment{{Group: "a"}, {Group: "b"}}
	f.Fuzz(func(t *testing.T, raw []byte) {
		checked, err := canvasdoc.Validate(raw)
		if err != nil {
			return
		}
		within(t, func() {
			data, err := canvasdoc.Export(context.Background(), checked.Document, nil, comments)
			if err != nil {
				t.Fatal(err)
			}
			if n := missingAfterExport(t, checked.Document, data); n > 0 && !hasContainerText(checked.Document) {
				t.Fatalf("%d characters missing in the Word file", n)
			}
			imported, err := canvasdoc.Import(context.Background(), data)
			if err != nil && !errors.Is(err, canvasdoc.ErrTooComplex) {
				t.Fatalf("exported file cannot be read: %v", err)
			}
			if err == nil {
				mustStore(t, imported)
			}
		})
	})
}
