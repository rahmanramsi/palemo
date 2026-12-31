package richdoc_test

import (
	"fmt"
	"maps"
	"strconv"
	"strings"
	"testing"

	dt "github.com/palemo/palemo/api/internal/docx/docxtest"
	"github.com/palemo/palemo/api/internal/richdoc"
)

var shortNames = map[richdoc.NodeType]string{
	richdoc.TypeParagraph: "p", richdoc.TypeHeading: "h", richdoc.TypeBulletList: "ul", richdoc.TypeOrderedList: "ol", richdoc.TypeListItem: "li",
	richdoc.TypeBlockquote: "quote", richdoc.TypeCodeBlock: "pre", richdoc.TypeHorizontalRule: "hr", richdoc.TypeImage: "img", richdoc.TypeTable: "table",
	richdoc.TypeTableRow: "tr", richdoc.TypeTableCell: "td", richdoc.TypeTableHeader: "th", richdoc.TypeHardBreak: "br",
}

func shape(nodes []richdoc.Node) string {
	var out []string
	for i := range nodes {
		n := &nodes[i]
		if n.Type == richdoc.TypeText {
			text := strconv.Quote(n.Text)
			for _, m := range n.Marks {
				text += "+" + string(m.Type)
				if m.Value != "" {
					text += "=" + m.Value
				}
			}
			out = append(out, text)
			continue
		}
		name := shortNames[n.Type]
		if a := n.Attrs; a != nil {
			if a.Level > 0 {
				name += strconv.Itoa(a.Level)
			}
			if a.Start != nil {
				name += ":" + strconv.Itoa(*a.Start)
			}
			for _, word := range []string{a.Numbering, a.TextAlign, a.Background, a.Alt} {
				if word != "" {
					name += ":" + word
				}
			}
			if a.Width > 0 {
				name += fmt.Sprintf(":%dx%d", a.Width, a.Height)
			}
			if a.Colspan+a.Rowspan > 0 {
				name += fmt.Sprintf(":%d/%d", a.Colspan, a.Rowspan)
			}
			if a.Colwidth != nil {
				name += fmt.Sprint(a.Colwidth)
			}
		}
		if len(n.Content) > 0 {
			name += "(" + shape(n.Content) + ")"
		}
		out = append(out, name)
	}
	return strings.Join(out, " ")
}

const wordStyles = `<w:docDefaults><w:rPrDefault><w:rPr><w:sz w:val="22"/></w:rPr></w:rPrDefault></w:docDefaults>` +
	`<w:style w:type="paragraph" w:default="1" w:styleId="N"><w:name w:val="Normal"/></w:style>` +
	`<w:style w:type="paragraph" w:styleId="J1"><w:name w:val="heading 1"/><w:basedOn w:val="N"/><w:rPr><w:b/><w:color w:val="2E74B5"/></w:rPr></w:style>` +
	`<w:style w:type="paragraph" w:styleId="J3"><w:name w:val="heading 3"/><w:basedOn w:val="N"/></w:style>` +
	`<w:style w:type="paragraph" w:styleId="J8"><w:name w:val="heading 8"/><w:basedOn w:val="N"/></w:style>` +
	`<w:style w:type="paragraph" w:styleId="Bab"><w:name w:val="Bab Peraturan"/><w:basedOn w:val="J1"/></w:style>` +
	`<w:style w:type="paragraph" w:styleId="T"><w:name w:val="Title"/><w:basedOn w:val="N"/></w:style>` +
	`<w:style w:type="paragraph" w:styleId="S"><w:name w:val="Subtitle"/><w:basedOn w:val="N"/></w:style>` +
	`<w:style w:type="paragraph" w:styleId="Q"><w:name w:val="Intense Quote"/><w:basedOn w:val="N"/><w:rPr><w:i/></w:rPr></w:style>` +
	`<w:style w:type="paragraph" w:styleId="K"><w:name w:val="HTML Preformatted"/><w:basedOn w:val="N"/></w:style>` +
	`<w:style w:type="paragraph" w:styleId="L"><w:name w:val="List Number"/><w:basedOn w:val="N"/><w:pPr><w:numPr><w:numId w:val="1"/></w:numPr></w:pPr></w:style>` +
	`<w:style w:type="character" w:styleId="H"><w:name w:val="Hyperlink"/><w:rPr><w:color w:val="0563C1"/><w:u w:val="single"/></w:rPr></w:style>` +
	`<w:style w:type="character" w:styleId="C"><w:name w:val="HTML Code"/></w:style>` +
	`<w:style w:type="table" w:styleId="G"><w:name w:val="Grid Table"/><w:tblStylePr w:type="firstRow"><w:rPr><w:b/><w:color w:val="FFFFFF"/></w:rPr><w:tcPr><w:shd w:val="clear" w:fill="4472C4"/></w:tcPr></w:tblStylePr></w:style>`

const wordNumbers = twoLists +
	`<w:abstractNum w:abstractNumId="5"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1"/></w:lvl><w:lvl w:ilvl="1"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1.%2"/></w:lvl></w:abstractNum>` +
	`<w:abstractNum w:abstractNumId="6"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="upperRoman"/><w:lvlText w:val="Pasal %1"/></w:lvl></w:abstractNum>` +
	`<w:abstractNum w:abstractNumId="7"><w:lvl w:ilvl="0"><w:numFmt w:val="none"/><w:lvlText w:val="%1"/></w:lvl></w:abstractNum><w:num w:numId="8"><w:abstractNumId w:val="7"/></w:num>` +
	`<w:num w:numId="5"><w:abstractNumId w:val="5"/></w:num><w:num w:numId="6"><w:abstractNumId w:val="6"/></w:num>` +
	`<w:num w:numId="7"><w:abstractNumId w:val="0"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="4"/></w:lvlOverride></w:num>`

func styled(properties, content string) string {
	return `<w:p><w:pPr>` + properties + `</w:pPr>` + content + `</w:p>`
}

func pStyle(id string) string { return `<w:pStyle w:val="` + id + `"/>` }

func numPr(id, level string) string {
	return `<w:numPr><w:ilvl w:val="` + level + `"/><w:numId w:val="` + id + `"/></w:numPr>`
}

func formatted(properties, text string) string {
	return `<w:r><w:rPr>` + properties + `</w:rPr><w:t xml:space="preserve">` + text + `</w:t></w:r>`
}

func tableOf(properties string, columns []int, rows ...string) string {
	out := `<w:tbl><w:tblPr>` + properties + `</w:tblPr><w:tblGrid>`
	for _, c := range columns {
		out += fmt.Sprintf(`<w:gridCol w:w="%d"/>`, c)
	}
	return out + `</w:tblGrid>` + strings.Join(rows, "") + `</w:tbl>`
}

func tableRow(properties string, cells ...string) string {
	return `<w:tr><w:trPr>` + properties + `</w:trPr>` + strings.Join(cells, "") + `</w:tr>`
}

func tableCell(properties, text string) string {
	return `<w:tc><w:tcPr>` + properties + `</w:tcPr>` + paragraph(run(text)) + `</w:tc>`
}

func TestImportKeepsStructure(t *testing.T) {
	t.Parallel()
	drawing := dt.Drawing("rPic", "Bagan", 952500, 476250, true)
	anchored := strings.NewReplacer("<wp:inline", "<wp:anchor", "</wp:inline>", "</wp:anchor>").Replace(drawing)
	noteText := `<w:footnote w:id="1">` + paragraph(`<w:r><w:footnoteRef/></w:r>`+run(" catatan satu")) + `</w:footnote><w:footnote w:id="2">` + paragraph(run("catatan dua")) + `</w:footnote>`
	note := func(id string) string { return `<w:r><w:footnoteReference w:id="` + id + `"/></w:r>` }
	headerPart := func(content string) fixture {
		return fixture{relations: relation("h", "header", "h.xml"), parts: []dt.Part{{Name: "word/h.xml", Data: []byte(`<w:hdr ` + wordNamespaces + `>` + content + `</w:hdr>`)}}}
	}
	link := `<Relationship Id="web" Type="` + officeRelation + `hyperlink" Target="https://contoh.id/a?b=1" TargetMode="External"/>` +
		`<Relationship Id="bad" Type="` + officeRelation + `hyperlink" Target="javascript:alert(1)" TargetMode="External"/>`
	box := `<w:r><w:pict><v:textbox xmlns:v="urn:schemas-microsoft-com:vml"><w:txbxContent>` + paragraph(run("dalam kotak")) + `</w:txbxContent></v:textbox></w:pict></w:r>`
	cases := map[string]struct {
		body   string
		extra  fixture
		shape  string
		losses map[string]int
	}{
		"headings": {body: styled(pStyle("T"), run("Judul")) + styled(pStyle("S"), run("Anak")) + styled(pStyle("J1"), run("satu")) + styled(pStyle("J3"), formatted("<w:i/>", "tiga")) +
			styled(pStyle("J8"), run("delapan")) + styled(pStyle("Bab"), run("turunan")) + styled(`<w:outlineLvl w:val="1"/>`, run("garis besar")),
			shape: `h1("Judul") h2("Anak") h1("satu") h3("tiga"+italic) h6("delapan") h1("turunan") h2("garis besar")`},
		"heading numbers": {body: styled(pStyle("J1")+numPr("5", "0"), run("Satu")) + styled(pStyle("J3")+numPr("5", "1"), run("Anak")) + styled(pStyle("J3")+numPr("5", "1"), run("Anak lagi")) + styled(pStyle("J1")+numPr("5", "0"), run("Dua")),
			shape: `h1("1 Satu") h3("1.1 Anak") h3("1.2 Anak lagi") h1("2 Dua")`},
		"labels with words": {body: styled(numPr("6", "0"), run("Isi")) + styled(numPr("6", "0"), run("Lagi")), shape: `p("Pasal I Isi") p("Pasal II Lagi")`},
		"unnumbered level":  {body: numbered("1", "0", "a") + numbered("8", "0", "b") + numbered("1", "0", "c"), shape: `ol(li(p("a") p("b")) li(p("c")))`},
		"nested lists": {body: numbered("1", "0", "a") + numbered("1", "1", "b") + numbered("1", "2", "c") + numbered("1", "0", "d") + numbered("2", "0", "e"),
			shape: `ol(li(p("a") ol:lower-alpha(li(p("b") ol:lower-roman(li(p("c")))))) li(p("d"))) ul(li(p("e")))`},
		"list goes on after text":   {body: numbered("1", "0", "a") + paragraph(run("sela")) + numbered("1", "0", "b"), shape: `ol(li(p("a"))) p("sela") ol:2(li(p("b")))`},
		"list with its own start":   {body: numbered("7", "0", "a") + numbered("7", "0", "b"), shape: `ol:4(li(p("a")) li(p("b")))`},
		"list from the style":       {body: styled(pStyle("L"), run("a")) + styled(pStyle("L"), run("b")), shape: `ol(li(p("a")) li(p("b")))`},
		"quotes":                    {body: styled(pStyle("Q"), run("a")) + styled(pStyle("Q"), run("b")) + paragraph(run("c")), shape: `quote(p("a") p("b")) p("c")`},
		"code":                      {body: styled(pStyle("K"), run("if x {")) + styled(pStyle("K"), run("\t")+run("}")) + paragraph(formatted(`<w:rStyle w:val="C"/>`, "kode")), shape: `pre("if x {\n\t}") p("kode"+code)`},
		"rule":                      {body: paragraph(run("a")) + styled(`<w:pBdr><w:bottom w:val="single" w:sz="6"/></w:pBdr>`, "") + paragraph(run("b")), shape: `p("a") hr p("b")`},
		"alignment":                 {body: styled(`<w:jc w:val="both"/>`, run("a")) + styled(`<w:jc w:val="end"/>`, run("b")) + styled(`<w:jc w:val="center"/>`, run("c")) + styled(`<w:jc w:val="left"/>`, run("d")), shape: `p:justify("a") p:right("b") p:center("c") p("d")`},
		"marks":                     {body: paragraph(formatted("<w:b/>", "a") + formatted("<w:i/>", "b") + formatted(`<w:u w:val="double"/>`, "c") + formatted("<w:strike/>", "d") + formatted(`<w:vertAlign w:val="superscript"/>`, "e") + formatted(`<w:vertAlign w:val="subscript"/>`, "f") + formatted(`<w:b w:val="0"/>`, "g")), shape: `p("a"+bold "b"+italic "c"+underline "d"+strike "e"+superscript "f"+subscript "g")`},
		"colors":                    {body: paragraph(formatted(`<w:color w:val="C00000"/>`, "a") + formatted(`<w:color w:val="auto"/>`, "b") + formatted(`<w:color w:val="000000"/>`, "c") + formatted(`<w:color w:val="262626"/><w:shd w:val="clear" w:fill="FFFFFF"/>`, "d") + formatted(`<w:highlight w:val="yellow"/>`, "e") + formatted(`<w:shd w:val="clear" w:fill="FFE699"/>`, "f")), shape: `p("a"+textColor=#c00000 "bcd" "e"+highlight=#ffff00 "f"+highlight=#ffe699)`},
		"links":                     {body: paragraph(`<w:hyperlink r:id="web">` + formatted(`<w:rStyle w:val="H"/>`, "web") + `</w:hyperlink>` + `<w:hyperlink r:id="bad">` + run("jahat") + `</w:hyperlink><w:hyperlink w:anchor="x">` + run("dalam") + `</w:hyperlink>`), extra: fixture{relations: link}, shape: `p("web"+link=https://contoh.id/a?b=1 "jahatdalam")`, losses: map[string]int{richdoc.LossUnsafeLink: 1, richdoc.LossInternalLink: 1}},
		"line and page breaks":      {body: paragraph(run("a") + `<w:r><w:br/></w:r>` + run("b") + `<w:r><w:br w:type="page"/></w:r>` + run("c")), shape: `p("a" br "b") p("c")`},
		"table header row":          {body: tableOf("", []int{1500, 3000}, tableRow("<w:tblHeader/>", tableCell("", "a"), tableCell("", "b")), tableRow("", tableCell("", "c"), tableCell(`<w:shd w:val="clear" w:fill="FFE699"/>`, "d"))), shape: `table(tr(th[100](p("a")) th[200](p("b"))) tr(td[100](p("c")) td:#ffe699[200](p("d"))))`},
		"table header by style":     {body: tableOf(`<w:tblStyle w:val="G"/><w:tblLook w:firstRow="1"/>`, []int{1500}, tableRow("", tableCell("", "a")), tableRow("", tableCell("", "b"))), shape: `table(tr(th:#4472c4[100](p("a"+textColor=#ffffff))) tr(td[100](p("b"))))`},
		"merged cells":              {body: tableOf("", []int{1500, 1500, 1500}, tableRow("", tableCell(`<w:gridSpan w:val="2"/>`, "a"), tableCell(`<w:vMerge w:val="restart"/>`, "b")), tableRow("", tableCell("", "c"), tableCell("", "d"), `<w:tc><w:tcPr><w:vMerge/></w:tcPr><w:p/></w:tc>`)), shape: `table(tr(td:2/0[100 100](p("a")) td:0/2[100](p("b"))) tr(td[100](p("c")) td[100](p("d"))))`},
		"skipped columns":           {body: tableOf("", []int{1500, 1500}, tableRow("", tableCell("", "a"), tableCell("", "b")), tableRow(`<w:gridBefore w:val="1"/>`, tableCell("", "c"))), shape: `table(tr(td[100](p("a")) td[100](p("b"))) tr(td[100](p) td[100](p("c"))))`},
		"nested table":              {body: tableOf("", []int{3000}, tableRow("", `<w:tc>`+paragraph(run("luar"))+tableOf("", []int{900, 900}, tableRow("", tableCell("", "x"), tableCell("", "y")))+paragraph(run("akhir"))+`</w:tc>`)), shape: `table(tr(td[200](p("luar") p("x") p("y") p("akhir"))))`, losses: map[string]int{richdoc.LossNestedTable: 1}},
		"picture splits text":       {body: paragraph(run("a") + drawing + run("b")), extra: picture("media/a.png").with("word/media/a.png", pngBytes(t)), shape: `p("a") img:Bagan:100x50 p("b")`},
		"picture in a list":         {body: styled(numPr("1", "0"), run("a")+drawing), extra: picture("media/a.png").with("word/media/a.png", pngBytes(t)), shape: `ol(li(p("a") img:Bagan:100x50))`},
		"floating picture":          {body: paragraph(run("a")+anchored) + paragraph(run("b")), extra: picture("media/a.png").with("word/media/a.png", pngBytes(t)), shape: `p("a") img:Bagan:100x50 p("b")`},
		"notes":                     {body: paragraph(run("a")+note("1")+run(" b")+note("2")) + paragraph(run("c")), extra: fixture{footnotes: noteText}, shape: `p("a" "1"+superscript " b" "2"+superscript) p("c") hr ol(li(p("catatan satu")) li(p("catatan dua")))`, losses: map[string]int{richdoc.LossNote: 2}},
		"text box":                  {body: paragraph(run("a")+box) + paragraph(run("b")), shape: `p("a") p("dalam kotak") p("b")`, losses: map[string]int{richdoc.LossTextBox: 1}},
		"header with text":          {body: paragraph(run("a")) + `<w:sectPr><w:headerReference w:type="default" r:id="h"/></w:sectPr>`, extra: headerPart(paragraph(run("PT Contoh"))), shape: `p("a")`, losses: map[string]int{richdoc.LossHeaderFooter: 1}},
		"header with a page number": {body: paragraph(run("a")) + `<w:sectPr><w:headerReference w:type="default" r:id="h"/></w:sectPr>`, extra: headerPart(paragraph(run("Halaman ") + `<w:fldSimple w:instr="PAGE">` + run("1") + `</w:fldSimple>`)), shape: `p("a")`},
		"tracked text":              {body: paragraph(run("a") + `<w:ins w:id="1" w:author="B">` + run("baru") + `</w:ins><w:del w:id="2" w:author="B"><w:r><w:delText>lama</w:delText></w:r></w:del>`), shape: `p("abaru")`, losses: map[string]int{richdoc.LossTrackedChanges: 2}},
		"tracked paragraph mark":    {body: styled(`<w:rPr><w:del w:id="1" w:author="B"/></w:rPr>`, run("a ")) + paragraph(run("b")), shape: `p("a b")`, losses: map[string]int{richdoc.LossTrackedChanges: 1}},
		"tracked row":               {body: tableOf("", []int{1500}, tableRow("", tableCell("", "a")), tableRow(`<w:del w:id="1" w:author="B"/>`, `<w:tc><w:p><w:del w:id="3"><w:r><w:delText>b</w:delText></w:r></w:del></w:p></w:tc>`)), shape: `table(tr(td[100](p("a"))))`, losses: map[string]int{richdoc.LossTrackedChanges: 1}},
		"fonts and spacing":         {body: styled(`<w:spacing w:line="480"/><w:ind w:firstLine="720"/>`, formatted(`<w:rFonts w:ascii="Arial"/><w:sz w:val="40"/>`, "a")), shape: `p("a")`},
		"empty document":            {body: `<w:sectPr/>`, shape: `p`},
	}
	for name, c := range cases {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			f := c.extra
			f.body, f.styles, f.numbering = c.body, wordStyles, wordNumbers
			data := f.bytes()
			imported := importDocument(t, data)
			if got := shape(imported.Document.Doc.Content); got != c.shape {
				t.Errorf("got  %s\nwant %s", got, c.shape)
			}
			if !maps.Equal(imported.Losses, c.losses) {
				t.Errorf("losses %v, want %v", imported.Losses, c.losses)
			}
			if n := missingAfterImport(t, data, imported); n != 0 {
				t.Errorf("the text check misses %d characters", n)
			}
			mustRoundTrip(t, imported)
		})
	}
}
