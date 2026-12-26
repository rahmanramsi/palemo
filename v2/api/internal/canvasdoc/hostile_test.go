package canvasdoc_test

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"math"
	"runtime"
	"strings"
	"sync/atomic"
	"testing"

	"github.com/palemo/palemo/v2/api/internal/canvasdoc"
	"github.com/palemo/palemo/v2/api/internal/docx"
	dt "github.com/palemo/palemo/v2/api/internal/docx/docxtest"
)

func nest(open, inner, closing string, times int) string {
	return strings.Repeat(open, times) + inner + strings.Repeat(closing, times)
}

func table(content string) string {
	return `<w:tbl><w:tblGrid><w:gridCol w:w="2000"/></w:tblGrid><w:tr><w:tc>` + content + `</w:tc></w:tr></w:tbl>`
}

func picture(target string) fixture {
	return fixture{body: paragraph(dt.Drawing("rPic", "gambar", 952500, 952500, true)),
		relations: `<Relationship Id="rPic" Type="` + officeRelation + `image" Target="` + target + `"/>`}
}

func (f fixture) with(name string, data []byte) fixture {
	f.parts = append(f.parts, dt.Part{Name: name, Data: data})
	return f
}

func cyclicStyles() string {
	return `<w:style w:type="paragraph" w:styleId="A"><w:name w:val="A"/><w:basedOn w:val="B"/></w:style>` +
		`<w:style w:type="paragraph" w:styleId="B"><w:name w:val="B"/><w:basedOn w:val="A"/></w:style>` +
		`<w:style w:type="table" w:styleId="T"><w:name w:val="T"/><w:basedOn w:val="T"/></w:style>`
}

func TestImportHandlesHostileContent(t *testing.T) {
	t.Parallel()
	image := pngBytes(t)
	external := func(kind, target string) string {
		return `<Relationship Id="rPic" Type="` + officeRelation + kind + `" Target="` + target + `" TargetMode="External"/>`
	}
	manyCells := strings.Repeat(`<w:tc>`+paragraph("")+`</w:tc>`, 300)
	cases := map[string]struct {
		data    []byte
		refused []error
		losses  []string
	}{
		"compression bomb": {data: dt.Zip(dt.ContentTypes(false), dt.RootRels(), dt.Part{Name: "word/document.xml",
			Data: append([]byte(`<w:document `+wordNamespaces+`><w:body>`), bytes.Repeat([]byte("<w:p/>"), 12<<20/6)...)}),
			refused: []error{docx.ErrUnsafe, canvasdoc.ErrTooComplex, docx.ErrInvalid}},
		"too many paragraphs": {data: fixture{body: strings.Repeat("<w:p/>", 300_000)}.bytes(), refused: []error{canvasdoc.ErrTooComplex}},
		"too many cells": {data: fixture{body: `<w:tbl>` + strings.Repeat(`<w:tr><w:tc><w:p/></w:tc></w:tr>`, 150_000) + `</w:tbl>`}.bytes(),
			refused: []error{canvasdoc.ErrTooComplex}},
		"deep content controls": {data: fixture{body: nest("<w:sdt><w:sdtContent>", paragraph(run("x")), "</w:sdtContent></w:sdt>", 5000)}.bytes(),
			refused: []error{docx.ErrTooDeep, canvasdoc.ErrTooComplex}},
		"deep tables": {data: fixture{body: nest(`<w:tbl><w:tr><w:tc>`, paragraph(run("x")), `</w:tc></w:tr></w:tbl>`, 5000)}.bytes(),
			refused: []error{docx.ErrTooDeep, canvasdoc.ErrTooComplex}},
		"nested tables": {data: fixture{body: table(table(table(paragraph(run("dalam")))))}.bytes(), losses: []string{canvasdoc.LossNestedTable}},
		"wide row":      {data: fixture{body: `<w:tbl><w:tr>` + manyCells + `</w:tr></w:tbl>`}.bytes(), losses: []string{canvasdoc.LossTableSize}},
		"huge spans": {data: fixture{body: `<w:tbl><w:tr><w:tc><w:tcPr><w:gridSpan w:val="2000000000"/></w:tcPr>` + paragraph(run("x")) +
			`</w:tc><w:tc><w:tcPr><w:gridSpan w:val="-5"/><w:vMerge w:val="restart"/></w:tcPr>` + paragraph("") + `</w:tc></w:tr><w:tr><w:trPr><w:gridBefore w:val="999999999"/></w:trPr><w:tc><w:tcPr><w:vMerge/></w:tcPr>` + paragraph("") + `</w:tc></w:tr></w:tbl>`}.bytes()},
		"huge numbers": {data: fixture{body: `<w:p><w:pPr><w:ind w:left="99999999999" w:right="-1e308" w:hanging="1e300"/><w:spacing w:before="NaN" w:after="Inf" w:line="999999999"/></w:pPr>` +
			`<w:r><w:rPr><w:sz w:val="99999999"/></w:rPr><w:t>x</w:t></w:r></w:p><w:sectPr><w:pgSz w:w="99999999" w:h="1"/><w:pgMar w:left="99999999" w:right="-5" w:top="1e99"/></w:sectPr>`}.bytes()},
		"cyclic styles": {data: fixture{styles: cyclicStyles(), body: `<w:p><w:pPr><w:pStyle w:val="A"/></w:pPr>` + run("x") + `</w:p><w:tbl><w:tblPr><w:tblStyle w:val="T"/></w:tblPr><w:tr><w:tc><w:p/></w:tc></w:tr></w:tbl>`}.bytes()},
		"cyclic numbering": {data: fixture{numbering: `<w:abstractNum w:abstractNumId="0"><w:numStyleLink w:val="L"/></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num><w:num w:numId="1"><w:abstractNumId w:val="1"/></w:num>`,
			styles: `<w:style w:type="numbering" w:styleId="L"><w:pPr><w:numPr><w:numId w:val="1"/></w:numPr></w:pPr></w:style>`, body: numbered("1", "99", "x") + numbered("1", "-1", "y")}.bytes()},
		"picture outside the package": {data: picture("../../../../etc/passwd").bytes()},
		"remote picture": {data: fixture{body: paragraph(dt.Drawing("rPic", "x", 952500, 952500, false)), relations: external("image", "https://evil.example/p.png")}.bytes(),
			losses: []string{canvasdoc.LossRemoteImage}},
		"remote styles":  {data: fixture{body: paragraph(run("x")), relations: external("styles", "https://evil.example/styles.xml")}.bytes()},
		"broken picture": {data: picture("media/a.png").with("word/media/a.png", image[:20]).bytes(), losses: []string{canvasdoc.LossImageFormat}},
		"disguised picture": {data: picture("media/a.png").with("word/media/a.png", []byte(`<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>`)).bytes(),
			losses: []string{canvasdoc.LossImageFormat}},
		"document type": {data: dt.Zip(dt.ContentTypes(false), dt.RootRels(), dt.Part{Name: "word/document.xml", Data: []byte(
			`<!DOCTYPE d [<!ENTITY a "aaaa"><!ENTITY b "&a;&a;&a;">]><w:document ` + wordNamespaces + `><w:body>` + paragraph(run("&b;")) + `</w:body></w:document>`)}), refused: []error{docx.ErrUnsafe}},
		"entity in styles": {data: fixture{body: paragraph(run("x")), relations: relation("s", "styles", "bad.xml")}.with("word/bad.xml",
			[]byte(`<!DOCTYPE d [<!ENTITY x SYSTEM "file:///etc/passwd">]><w:styles>&x;</w:styles>`)).bytes(), refused: []error{docx.ErrUnsafe, nil}},
		"same part twice": {data: fixture{body: paragraph(run("satu"))}.with("word/document.xml", []byte(`<w:document `+wordNamespaces+`><w:body>`+paragraph(run("dua"))+`</w:body></w:document>`)).bytes(),
			refused: []error{docx.ErrInvalid, docx.ErrUnsafe, nil}},
		"many attributes": {data: fixture{body: `<w:p ` + manyAttributes(5000) + `/>`}.bytes(), refused: []error{canvasdoc.ErrTooComplex, docx.ErrInvalid, nil}},
	}
	for name, c := range cases {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			imported, err := canvasdoc.Import(context.Background(), c.data)
			if err != nil {
				for _, allowed := range c.refused {
					if allowed != nil && errors.Is(err, allowed) {
						return
					}
				}
				t.Fatalf("refused: %v", err)
			}
			if len(c.refused) > 0 && c.refused[len(c.refused)-1] != nil {
				t.Fatal("accepted")
			}
			mustStore(t, imported)
			for _, loss := range c.losses {
				if imported.Losses[loss] == 0 {
					t.Errorf("%s not counted: %v", loss, imported.Losses)
				}
			}
			if raw, _ := canvasdoc.Encode(imported.Document); bytes.Contains(raw, []byte("evil.example")) || bytes.Contains(raw, []byte("passwd")) {
				t.Error("outside address kept")
			}
			if _, err := canvasdoc.Export(context.Background(), imported.Document, imported.Pictures, imported.Comments); err != nil {
				t.Errorf("Export: %v", err)
			}
		})
	}
}

func manyAttributes(n int) string {
	var out strings.Builder
	for i := range n {
		fmt.Fprintf(&out, `w:a%d="1" `, i)
	}
	return out.String()
}

type endingContext struct {
	context.Context
	after int64
	asked atomic.Int64
}

func (c *endingContext) Err() error {
	if c.asked.Add(1) > c.after {
		return context.Canceled
	}
	return nil
}

func TestWorkStopsWhenTheContextEnds(t *testing.T) {
	t.Parallel()
	data := fixture{body: strings.Repeat(paragraph(run("isi")), 60_000)}.bytes()
	imported := importDocument(t, data)
	for name, work := range map[string]func(context.Context) error{
		"import": func(ctx context.Context) error { _, err := canvasdoc.Import(ctx, data); return err },
		"export": func(ctx context.Context) error {
			_, err := canvasdoc.Export(ctx, imported.Document, nil, nil)
			return err
		},
	} {
		whole := &endingContext{Context: context.Background(), after: math.MaxInt64}
		if err := work(whole); err != nil {
			t.Fatalf("%s: %v", name, err)
		}
		ending := &endingContext{Context: context.Background(), after: whole.asked.Load() / 2}
		if err := work(ending); !errors.Is(err, context.Canceled) {
			t.Errorf("%s: %v", name, err)
		}
		if extra := ending.asked.Load() - ending.after; extra > 8 {
			t.Errorf("%s: went on for %d more checks", name, extra)
		}
	}
}

func TestValidateCountsElementsBeforeDecoding(t *testing.T) {
	many := func(n int) string { return strings.TrimSuffix(strings.Repeat(`{"value":""},`, n), ",") }
	cell := func(n int) string { return `{"colspan":1,"rowspan":1,"value":[` + many(n) + `]}` }
	row := `{"tdList":[` + cell(1) + `]}`
	for name, tc := range map[string]struct {
		data string
		ok   bool
	}{
		"allowed":        {`"main":[` + many(canvasdoc.MaxElements) + `]`, true},
		"main":           {`"main":[` + many(canvasdoc.MaxElements+1) + `]`, false},
		"header":         {`"header":[` + many(500_000) + `],"main":[]`, false},
		"note":           {`"main":[],"footnotes":{"trList":[` + many(500_000) + `]}`, false},
		"cells":          {`"main":[{"type":"table","value":"","trList":[{"tdList":[` + cell(400_000) + `]}]}]`, false},
		"rows of a page": {`"main":[{"type":"table","value":"","trList":[` + strings.TrimSuffix(strings.Repeat(row+",", 4000), ",") + `]}]`, true},
	} {
		raw := []byte(`{"version":"1","data":{` + tc.data + `},"options":{}}`)
		var before, after runtime.MemStats
		runtime.ReadMemStats(&before)
		_, err := canvasdoc.Validate(raw)
		runtime.ReadMemStats(&after)
		if (err == nil) != tc.ok {
			t.Errorf("%s: %v", name, err)
		}
		if spent := after.TotalAlloc - before.TotalAlloc; !tc.ok && spent > 32<<20 {
			t.Errorf("%s: refused after allocating %d MiB", name, spent>>20)
		}
	}
}
