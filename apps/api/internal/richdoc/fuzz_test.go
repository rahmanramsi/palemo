package richdoc_test

import (
	"bytes"
	"context"
	"errors"
	"flag"
	"reflect"
	"testing"
	"time"

	dt "github.com/palemo/palemo/api/internal/docx/docxtest"
	"github.com/palemo/palemo/api/internal/richdoc"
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

func checkImport(t *testing.T, data []byte) {
	within(t, func() {
		imported, err := richdoc.Import(context.Background(), data)
		if err != nil {
			return
		}
		checked := mustStore(t, imported)
		if n := missingAfterImport(t, data, imported); n > 0 {
			t.Fatalf("%d characters missing, losses %v", n, imported.Losses)
		}
		mustSurviveExport(t, checked.Document, imported.Pictures, imported.Comments)
	})
}

func mustSurviveExport(t *testing.T, doc richdoc.Document, pictures map[string]richdoc.Picture, comments []richdoc.Comment) {
	t.Helper()
	exported, err := richdoc.Export(context.Background(), doc, pictures, comments)
	if err != nil {
		t.Fatalf("Export: %v", err)
	}
	checkWordFile(t, exported)
	if n := missingAfterExport(t, doc, exported); n > 0 {
		t.Fatalf("%d characters missing in the Word file", n)
	}
	once, err := richdoc.Import(context.Background(), exported)
	if errors.Is(err, richdoc.ErrTooComplex) {
		return
	}
	if err != nil {
		t.Fatalf("second Import: %v", err)
	}
	mustStore(t, once)
	exported, err = richdoc.Export(context.Background(), once.Document, once.Pictures, once.Comments)
	if err != nil {
		t.Fatalf("second Export: %v", err)
	}
	twice := importDocument(t, exported)
	if before, after := encode(t, once.Document), encode(t, twice.Document); !bytes.Equal(before, after) {
		t.Fatalf("not stable\n%s\n%s", before, after)
	}
	if before, after := threads(once.Comments), threads(twice.Comments); !reflect.DeepEqual(before, after) {
		t.Fatalf("comments are not stable\n%+v\n%+v", before, after)
	}
}

func FuzzImport(f *testing.F) {
	f.Add(commented().bytes())
	f.Add(picture("media/a.png").with("word/media/a.png", pngBytes(f)).bytes())
	f.Add(dt.WithPictures())
	f.Fuzz(checkImport)
}

func FuzzImportParts(f *testing.F) {
	c := commented()
	f.Add(c.body, c.comments, wordStyles, wordNumbers)
	f.Add(tableOf(`<w:tblStyle w:val="G"/>`, []int{1500, 1500}, tableRow("<w:tblHeader/>", tableCell(`<w:gridSpan w:val="2"/><w:vMerge w:val="restart"/>`, "a")), tableRow("", tableCell(`<w:vMerge/>`, "b"))), "", wordStyles, wordNumbers)
	f.Add(numbered("1", "0", "a")+numbered("1", "2", "b")+styled(pStyle("Q")+`<w:ind w:left="720"/>`, run("c"))+numbered("2", "0", "c")+numbered("6", "0", "d"), "", cyclicStyles()+wordStyles, wordNumbers)
	f.Add(styled(pStyle("K"), run("a\tb"))+styled(pStyle("K"), "")+styled(pStyle("J1")+numPr("5", "0"), run("c"))+styled(`<w:pBdr><w:top w:val="single" w:sz="4"/></w:pBdr>`, ""), "", wordStyles, wordNumbers)
	f.Add(paragraph(fieldMark("begin")+fieldCode(`HYPERLINK "https://x.id"`)+fieldMark("separate")+run("a")+fieldMark("end"))+
		paragraph(`<w:r><w:br w:type="page"/><w:tab/><w:br/></w:r>`)+styled(`<w:rPr><w:del/></w:rPr>`, run("a"))+`<w:bookmarkStart w:id="1" w:name="_palemo_q0_1"/>`+paragraph(run("q"))+`<w:bookmarkEnd w:id="1"/>`, "", "", "")
	f.Fuzz(func(t *testing.T, body, comments, styles, numbering string) {
		checkImport(t, fixture{body: body, comments: comments, styles: styles, numbering: numbering}.bytes())
	})
}

func seedJSON(f *testing.F) {
	f.Helper()
	for _, kind := range []string{"valid", "rejected"} {
		for _, raw := range storedFixtures(f, kind) {
			f.Add(raw)
		}
	}
}

func FuzzValidate(f *testing.F) {
	seedJSON(f)
	f.Fuzz(func(t *testing.T, raw []byte) {
		within(t, func() {
			checked, err := richdoc.Validate(raw)
			if err != nil {
				return
			}
			again, err := richdoc.Validate(encode(t, checked.Document))
			if err != nil || !reflect.DeepEqual(again, checked) {
				t.Fatalf("not stable: %v", err)
			}
			richdoc.Text(checked.Document)
		})
	})
}

func FuzzExport(f *testing.F) {
	seedJSON(f)
	f.Fuzz(func(t *testing.T, raw []byte) {
		checked, err := richdoc.Validate(raw)
		if err != nil {
			return
		}
		within(t, func() {
			mustSurviveExport(t, checked.Document, nil, []richdoc.Comment{{Group: "a"}, {Group: "c1"}})
		})
	})
}
