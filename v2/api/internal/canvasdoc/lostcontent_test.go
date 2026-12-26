package canvasdoc_test

import (
	"maps"
	"strings"
	"testing"

	"github.com/palemo/palemo/v2/api/internal/canvasdoc"
	dt "github.com/palemo/palemo/v2/api/internal/docx/docxtest"
)

func shownWords(d canvasdoc.Document) string {
	_, text := canvasdoc.ReadingOf(d)
	for _, band := range [][]canvasdoc.Element{d.Data.Header, d.Data.HeaderFirst, d.Data.Footer} {
		_, more := canvasdoc.ReadingOf(canvasdoc.Document{Data: canvasdoc.Data{Main: band}})
		text += " " + more
	}
	return strings.Join(strings.Fields(text), " ")
}

func fieldMark(kind string) string { return `<w:r><w:fldChar w:fldCharType="` + kind + `"/></w:r>` }

func fieldCode(code string) string { return `<w:r><w:instrText>` + code + `</w:instrText></w:r>` }

func TestImportNeverLosesTextSilently(t *testing.T) {
	t.Parallel()
	cell := func(content string) string { return `<w:tc>` + content + `</w:tc>` }
	row := func(cells string) string { return `<w:tr>` + cells + `</w:tr>` }
	box := func(text string) string {
		return `<v:textbox><w:txbxContent>` + paragraph(run(text)) + `</w:txbxContent></v:textbox>`
	}
	strange, hidden, unread := map[string]int{canvasdoc.LossUnknownMarkup: 1}, map[string]int{canvasdoc.LossHiddenText: 1}, map[string]int{canvasdoc.LossUnreadPart: 1}
	cases := map[string]struct {
		body   string
		extra  fixture
		shows  string
		losses map[string]int
	}{
		"element inside t":           {body: paragraph(run(`a <script>alert(1)</script> b`)), shows: "a alert(1) b", losses: strange},
		"comment inside t":           {body: paragraph(run(`a<!-- x -->b`)), shows: "ab"},
		"text directly in a run":     {body: paragraph(`<w:r>lepas</w:r>`), shows: "lepas", losses: strange},
		"text directly in p":         {body: paragraph(`lepas`), shows: "lepas", losses: strange},
		"text directly in body":      {body: `lepas` + paragraph(run("a")), shows: "lepas a", losses: strange},
		"t outside a run":            {body: paragraph(`<w:t>x</w:t>`), shows: "x", losses: strange},
		"unknown around a run":       {body: paragraph(`<w:a><w:b>` + run("x") + `</w:b></w:a>`), shows: "x", losses: strange},
		"unknown around a paragraph": {body: `<w:a>` + paragraph(run("x")) + paragraph(run("y")) + `</w:a>`, shows: "x y", losses: strange},
		"unknown without text":       {body: paragraph(`<w:a><w:b/></w:a>` + run("x")), shows: "x"},
		"run in the body":            {body: run("x"), shows: "x", losses: strange},
		"run in properties":          {body: `<w:p><w:pPr>` + run("x") + `</w:pPr>` + run("y") + `</w:p>`, shows: "y x", losses: strange},
		"paragraph in a run":         {body: paragraph(`<w:r>` + paragraph(run("x")) + `</w:r>`), shows: "x", losses: strange},
		"table in a paragraph":       {body: paragraph(`<w:tbl>` + row(cell(paragraph(run("x")))+cell(paragraph(run("y")))) + `</w:tbl>`), shows: "x y", losses: strange},
		"unknown around a row":       {body: `<w:tbl><w:a>` + row(cell(paragraph(run("x")))) + `</w:a></w:tbl>`, shows: "x", losses: strange},
		"unknown around a cell":      {body: `<w:tbl>` + row(cell(paragraph(run("x")))+`<w:a>`+cell(paragraph(run("y")))+`</w:a>`) + `</w:tbl>`, shows: "x y", losses: strange},
		"paragraph in a row":         {body: `<w:tbl>` + row(cell(paragraph(run("x")))+paragraph(run("y"))) + `</w:tbl>`, shows: "x y", losses: strange},
		"paragraph in a table":       {body: `<w:tbl>` + row(cell(paragraph(run("x")))) + paragraph(run("y")) + `</w:tbl>`, shows: "x y", losses: strange},
		"control without content":    {body: paragraph(run("x") + `<w:sdt>` + run("y") + `</w:sdt>`), shows: "xy", losses: strange},
		"choice without fallback":    {body: `<mc:AlternateContent><mc:Choice>` + paragraph(run("x")) + `</mc:Choice></mc:AlternateContent>`, shows: "x"},
		"inline choice":              {body: paragraph(`<mc:AlternateContent><mc:Choice>` + run("x") + `</mc:Choice><mc:Fallback>` + run("x") + `</mc:Fallback></mc:AlternateContent>`), shows: "x"},
		"fallback with other text":   {body: paragraph(`<mc:AlternateContent><mc:Choice>` + run("x") + `</mc:Choice><mc:Fallback>` + run("lama") + `</mc:Fallback></mc:AlternateContent>`), shows: "x"},
		"fallback alone has text":    {body: paragraph(`<mc:AlternateContent><mc:Choice><w:r/></mc:Choice><mc:Fallback>` + run("x") + `</mc:Fallback></mc:AlternateContent>`), shows: "x"},
		"two text boxes":             {body: paragraph(`<w:r><w:pict>` + box("x") + box("y") + `</w:pict></w:r>`), shows: "x y", losses: map[string]int{canvasdoc.LossTextBox: 2}},
		"text in a drawing":          {body: paragraph(`<w:r><w:drawing><wp:inline><a:p><a:r><a:t>x</a:t></a:r></a:p></wp:inline></w:drawing></w:r>`), shows: "x", losses: map[string]int{canvasdoc.LossDrawing: 1, canvasdoc.LossUnknownMarkup: 1}},
		"drawing position":           {body: paragraph(`<w:r><w:drawing><wp:anchor><wp:positionH><wp:posOffset>123</wp:posOffset></wp:positionH></wp:anchor></w:drawing></w:r>` + run("x")), shows: "x", losses: map[string]int{canvasdoc.LossDrawing: 1}},
		"ruby":                       {body: paragraph(`<w:r><w:ruby><w:rubyPr/><w:rt>` + run("kana") + `</w:rt><w:rubyBase>` + run("kanji") + `</w:rubyBase></w:ruby></w:r>`), shows: "kanji (kana)", losses: strange},
		"bad symbol":                 {body: paragraph(`<w:r><w:sym w:char="zz"/></w:r>`), shows: "□", losses: strange},
		"hidden run":                 {body: paragraph(`<w:r><w:rPr><w:vanish/></w:rPr><w:t>rahasia</w:t></w:r>` + run("x")), shows: "x", losses: hidden},
		"text in a covered cell": {body: `<w:tbl>` + row(cell(`<w:tcPr><w:vMerge w:val="restart"/></w:tcPr>`+paragraph(run("x")))) + row(cell(`<w:tcPr><w:vMerge/></w:tcPr>`+paragraph(run("tertutup")))) + `</w:tbl>`,
			shows: "x", losses: hidden},
		"deleted paragraph":     {body: `<w:del>` + paragraph(run("lama")) + `</w:del>` + paragraph(run("x")), shows: "x", losses: map[string]int{canvasdoc.LossTrackedChanges: 1}},
		"text after sectPr":     {body: paragraph(run("x")) + `<w:sectPr/>` + paragraph(run("y")), shows: "x y"},
		"field never separated": {body: paragraph(run("a") + fieldMark("begin") + run("x")), shows: "ax", losses: strange},
		"text in a field code":  {body: paragraph(fieldMark("begin") + fieldCode("DATE") + run("x") + fieldMark("separate") + run("y") + fieldMark("end")), shows: "yx", losses: map[string]int{canvasdoc.LossUnknownMarkup: 1, canvasdoc.LossField: 1}},
		"field in a field code": {body: paragraph(fieldMark("begin") + fieldCode("IF ") + fieldMark("begin") + fieldCode("DATE") + fieldMark("separate") + run("2026") + fieldMark("end") + fieldMark("separate") + run("x") + fieldMark("end")),
			shows: "x", losses: map[string]int{canvasdoc.LossField: 2}},
		"page number never closed": {body: paragraph(fieldMark("begin")+fieldCode("PAGE")+fieldMark("separate")+run("1")+run(" dari")) + paragraph(run("x")), shows: "11 dari x", losses: strange},
		"unreadable note":          {body: paragraph(run("x") + `<w:r><w:footnoteReference w:id="9"/></w:r>`), extra: fixture{footnotes: `<w:footnote w:id="1">` + paragraph(run("z")) + `</w:footnote>`}, shows: "x", losses: unread},
		"unknown in a note": {body: paragraph(run("x") + `<w:r><w:footnoteReference w:id="1"/></w:r>`), extra: fixture{footnotes: `<w:footnote w:id="1"><w:a>` + paragraph(run("z")) + `</w:a></w:footnote>`},
			shows: "x z", losses: strange},
		"note in properties": {body: `<w:p><w:pPr><w:footnoteReference w:id="1"/></w:pPr>` + run("x") + `</w:p>`, extra: fixture{footnotes: `<w:footnote w:id="1">` + paragraph(run("z")) + `</w:footnote>`},
			shows: "x"},
		"missing header": {body: paragraph(run("x")) + `<w:sectPr><w:headerReference w:type="default" r:id="nope"/></w:sectPr>`, shows: "x", losses: unread},
		"header of another section": {body: `<w:p><w:pPr><w:sectPr><w:headerReference r:id="h1"/></w:sectPr></w:pPr></w:p>` + paragraph(run("x")) + `<w:sectPr><w:headerReference r:id="h2"/></w:sectPr>`,
			extra: fixture{relations: relation("h1", "header", "h1.xml") + relation("h2", "header", "h2.xml"), parts: []dt.Part{
				{Name: "word/h1.xml", Data: []byte(`<w:hdr>` + paragraph(run("satu")) + `</w:hdr>`)}, {Name: "word/h2.xml", Data: []byte(`<w:hdr><w:a>` + paragraph(run("dua")) + `</w:a></w:hdr>`)}}},
			shows: "x dua", losses: map[string]int{canvasdoc.LossSectionLayout: 1, canvasdoc.LossUnknownMarkup: 1}},
	}
	for name, c := range cases {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			f := c.extra
			f.body = c.body
			data := f.bytes()
			imported := importDocument(t, data)
			mustStore(t, imported)
			if got := shownWords(imported.Document); got != c.shows {
				t.Errorf("shows %q, want %q", got, c.shows)
			}
			if c.losses != nil && !maps.Equal(imported.Losses, c.losses) || c.losses == nil && imported.Losses[canvasdoc.LossUnknownMarkup] > 0 {
				t.Errorf("losses %v, want %v", imported.Losses, c.losses)
			}
			if n := missingAfterImport(t, data, imported); n != 0 {
				t.Errorf("the text check misses %d characters", n)
			}
		})
	}
}
