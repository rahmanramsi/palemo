package canvasdoc_test

import (
	"os"
	"regexp"
	"slices"
	"testing"

	"github.com/palemo/palemo/v2/api/internal/canvasdoc"
)

const bandedStyle = `<w:style w:type="table" w:styleId="Banded"><w:name w:val="Banded"/><w:tblPr><w:tblStyleRowBandSize w:val="1"/>` +
	`<w:tblBorders><w:top w:val="single" w:sz="4"/><w:left w:val="single" w:sz="4"/><w:bottom w:val="single" w:sz="4"/><w:right w:val="single" w:sz="4"/>` +
	`<w:insideH w:val="single" w:sz="4"/><w:insideV w:val="single" w:sz="4"/></w:tblBorders></w:tblPr>` +
	`<w:tblStylePr w:type="firstRow"><w:rPr><w:b/><w:color w:val="FFFFFF"/></w:rPr><w:tcPr><w:shd w:val="clear" w:fill="4472C4"/></w:tcPr></w:tblStylePr>` +
	`<w:tblStylePr w:type="firstCol"><w:rPr><w:b/></w:rPr></w:tblStylePr>` +
	`<w:tblStylePr w:type="band1Horz"><w:tcPr><w:shd w:val="clear" w:fill="D9E2F3"/></w:tcPr></w:tblStylePr></w:style>`

func TestTableStyleConditionsAreApplied(t *testing.T) {
	t.Parallel()
	row := func(a, b string) string {
		return `<w:tr><w:tc>` + paragraph(run(a)) + `</w:tc><w:tc>` + paragraph(run(b)) + `</w:tc></w:tr>`
	}
	imported := importDocument(t, fixture{styles: bandedStyle, body: `<w:tbl><w:tblPr><w:tblStyle w:val="Banded"/><w:tblLook w:firstRow="1" w:firstColumn="1" w:lastRow="0" w:lastColumn="0" w:noHBand="0" w:noVBand="1"/></w:tblPr>` +
		`<w:tblGrid><w:gridCol w:w="2000"/><w:gridCol w:w="2000"/></w:tblGrid>` + row("Kepala", "Nilai") + row("a", "1") + row("b", "2") + `</w:tbl>` + paragraph("")}.bytes())
	table := imported.Document.Data.Main[0]
	if table.Type != canvasdoc.TypeTable || table.BorderType != "all" {
		t.Fatalf("table = %+v", table)
	}
	if table.TranslateX >= 0 {
		t.Errorf("table not outdented by the cell margin: %v", table.TranslateX)
	}
	wantShade := []string{"#4472C4", "#D9E2F3", ""}
	for r, tr := range table.TrList {
		for c, td := range tr.TdList {
			text := td.Value[len(td.Value)-1]
			if td.BackgroundColor != wantShade[r] || (text.Bold != nil && *text.Bold) != (r == 0 || c == 0) || (text.Color == "#FFFFFF") != (r == 0) {
				t.Errorf("cell %d,%d: %q %+v", r, c, td.BackgroundColor, text)
			}
		}
	}
	mustRoundTrip(t, imported)
}

func TestParagraphBordersSurviveARoundTrip(t *testing.T) {
	t.Parallel()
	imported := importDocument(t, fixture{body: paragraph(run("a")) + `<w:p><w:pPr><w:pBdr><w:bottom w:val="double" w:sz="12" w:space="4" w:color="FF0000"/></w:pBdr></w:pPr>` + run("b") + `</w:p>`}.bytes())
	found := false
	for _, e := range everyElement(imported.Document) {
		if b := e.ParagraphBorder; b != nil && b.Bottom != nil {
			found = b.Bottom.Color == "#FF0000" && b.Bottom.Style == "double" && b.Bottom.Width == 2
		}
	}
	if !found {
		t.Fatalf("border lost: %+v", imported.Document.Data.Main)
	}
	mustRoundTrip(t, imported)
}

func TestFontNamesAreKept(t *testing.T) {
	t.Parallel()
	for _, font := range []string{"Calibri", "Arial", "Times New Roman", "Bookman Old Style"} {
		imported := importDocument(t, fixture{body: paragraph(`<w:r><w:rPr><w:rFonts w:ascii="` + font + `"/></w:rPr><w:t>x</w:t></w:r>`)}.bytes())
		if got := imported.Document.Data.Main[0].Font; got != font {
			t.Errorf("%s became %q", font, got)
		}
		mustRoundTrip(t, imported)
	}
}

func TestEveryLossIsListed(t *testing.T) {
	t.Parallel()
	source, err := os.ReadFile("losses.go")
	if err != nil {
		t.Fatal(err)
	}
	var names []string
	for _, k := range canvasdoc.LossKinds {
		if k.Effect != canvasdoc.Changed && k.Effect != canvasdoc.Lost || slices.Contains(names, k.Name) {
			t.Errorf("bad entry %+v", k)
		}
		names = append(names, k.Name)
	}
	declared := regexp.MustCompile(`(?m)^\tLoss\w+ += "(\w+)"$`).FindAllSubmatch(source, -1)
	if len(declared) != len(names) {
		t.Errorf("%d constants, %d listed", len(declared), len(names))
	}
	for _, m := range declared {
		if !slices.Contains(names, string(m[1])) {
			t.Errorf("%s is not listed", m[1])
		}
	}
}

func TestEmptyDocumentCanBeStored(t *testing.T) {
	t.Parallel()
	doc := canvasdoc.Empty()
	imported := canvasdoc.Imported{Document: doc}
	mustRoundTrip(t, imported)
	if o := doc.Options; o.Width != 794 || o.Height != 1123 || *o.Margins != [4]float64{96, 96, 96, 96} {
		t.Fatalf("options = %+v", o)
	}
}

func TestContextualSpacingKeepsItsStyle(t *testing.T) {
	t.Parallel()
	styled := func(id, text string) string {
		return `<w:p><w:pPr><w:pStyle w:val="` + id + `"/></w:pPr>` + run(text) + `</w:p>`
	}
	imported := importDocument(t, fixture{styles: `<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>` +
		`<w:style w:type="paragraph" w:styleId="Isi"><w:name w:val="Isi"/><w:pPr><w:spacing w:after="300"/><w:contextualSpacing/></w:pPr></w:style>`,
		body: styled("Isi", "satu") + styled("Isi", "dua") + styled("Normal", "tiga")}.bytes())
	var styles []string
	for _, e := range imported.Document.Data.Main {
		if e.Extension != nil {
			styles = append(styles, e.Extension.WordStyle)
		}
	}
	if !slices.Equal(styles, []string{"Isi", "Isi"}) {
		t.Fatalf("styles = %q", styles)
	}
	mustRoundTrip(t, imported)
}

func TestEmptyParagraphsKeepTheirContextualStyle(t *testing.T) {
	t.Parallel()
	body := `<w:p><w:pPr><w:pStyle w:val="Isi"/></w:pPr></w:p>`
	mustRoundTrip(t, importDocument(t, fixture{styles: `<w:style w:type="paragraph" w:styleId="Isi"><w:name w:val="Isi"/><w:pPr><w:contextualSpacing/></w:pPr></w:style>`,
		body: body + body}.bytes()))
}
