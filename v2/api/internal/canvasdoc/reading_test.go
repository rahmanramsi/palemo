package canvasdoc_test

import (
	"strings"
	"testing"

	"github.com/palemo/palemo/v2/api/internal/canvasdoc"
	dt "github.com/palemo/palemo/v2/api/internal/docx/docxtest"
)

type shownBlock struct {
	kind    string
	level   int
	ordered bool
	text    string
}

func shownBlocks(t *testing.T, reading canvasdoc.Reading, want []shownBlock) {
	t.Helper()
	if len(reading.Blocks) != len(want) {
		t.Fatalf("%d blocks, want %d: %+v", len(reading.Blocks), len(want), reading.Blocks)
	}
	for i, b := range reading.Blocks {
		var text strings.Builder
		for _, in := range b.Inlines {
			text.WriteString(in.Text)
		}
		if got := (shownBlock{b.Type, b.Level, b.Ordered, text.String()}); got != want[i] {
			t.Errorf("block %d = %+v, want %+v", i, got, want[i])
		}
		if b.Inlines == nil || b.Rows == nil {
			t.Errorf("block %d: nil inlines or rows", i)
		}
	}
}

func TestReadingListLevels(t *testing.T) {
	t.Parallel()
	data := fixture{numbering: twoLists, body: paragraph(run("pembuka")) + numbered("1", "0", "satu") + numbered("1", "1", "dua") +
		numbered("1", "2", "tiga") + numbered("1", "0", "empat") + numbered("2", "0", "lima")}.bytes()
	reading, _ := canvasdoc.ReadingOf(importDocument(t, data).Document)
	shownBlocks(t, reading, []shownBlock{
		{canvasdoc.BlockParagraph, 0, false, "pembuka"},
		{canvasdoc.BlockListItem, 0, true, "satu"},
		{canvasdoc.BlockListItem, 1, true, "dua"},
		{canvasdoc.BlockListItem, 2, true, "tiga"},
		{canvasdoc.BlockListItem, 0, true, "empat"},
		{canvasdoc.BlockListItem, 0, false, "lima"},
	})
}

const headingStyles = `<w:style w:type="paragraph" w:styleId="Kop1"><w:name w:val="heading 1"/></w:style>` +
	`<w:style w:type="paragraph" w:styleId="Kop2"><w:name w:val="heading 2"/><w:basedOn w:val="Kop1"/></w:style>` +
	`<w:style w:type="paragraph" w:styleId="Sub"><w:name w:val="My sub"/><w:basedOn w:val="Kop2"/></w:style>` +
	`<w:style w:type="paragraph" w:styleId="Bullets"><w:name w:val="Bullets"/><w:pPr><w:numPr><w:numId w:val="2"/></w:numPr></w:pPr></w:style>`

const readingBody = `<w:p><w:pPr><w:pStyle w:val="Kop1"/></w:pPr><w:r><w:t>Intro</w:t></w:r></w:p>` +
	`<w:p><w:pPr><w:pStyle w:val="Sub"/></w:pPr><w:r><w:t>Deeper</w:t></w:r></w:p>` +
	`<w:p><w:r><w:t xml:space="preserve">See </w:t></w:r><w:hyperlink r:id="rIdL"><w:r><w:t>site</w:t></w:r></w:hyperlink>` +
	`<w:hyperlink r:id="rIdJS"><w:r><w:t> bad</w:t></w:r></w:hyperlink><w:r><w:delText>gone</w:delText></w:r></w:p>` +
	`<w:p><w:pPr><w:pStyle w:val="Bullets"/></w:pPr><w:r><w:t>bullet</w:t></w:r></w:p>` +
	`<w:p><w:pPr><w:numPr><w:ilvl w:val="1"/><w:numId w:val="1"/></w:numPr></w:pPr><w:r><w:t>sub item</w:t></w:r></w:p>` +
	`<w:tbl><w:tr><w:tc><w:p><w:r><w:t>a1</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>b1</w:t></w:r></w:p><w:p><w:r><w:t>b1-2</w:t></w:r></w:p></w:tc></w:tr>` +
	`<w:tr><w:tc><w:p><w:r><w:t>a2</w:t></w:r></w:p></w:tc><w:tc><w:p/></w:tc></w:tr></w:tbl>` +
	`<w:p><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText> HYPERLINK "https://field.example/x" </w:instrText></w:r>` +
	`<w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>field link</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r>` +
	`<w:r><w:t xml:space="preserve"> &amp; after</w:t></w:r></w:p>`

const readingRelations = `<Relationship Id="rIdL" Type="` + officeRelation + `hyperlink" Target="https://example.com/a?b=1" TargetMode="External"/>` +
	`<Relationship Id="rIdJS" Type="` + officeRelation + `hyperlink" Target="javascript:alert(1)" TargetMode="External"/>`

func TestReadingStructure(t *testing.T) {
	t.Parallel()
	data := fixture{styles: headingStyles, numbering: twoLists, body: readingBody, relations: readingRelations}.bytes()
	reading, text := canvasdoc.ReadingOf(importDocument(t, data).Document)
	if reading.Truncated {
		t.Fatal("truncated")
	}
	shownBlocks(t, reading, []shownBlock{
		{canvasdoc.BlockHeading, 1, false, "Intro"},
		{canvasdoc.BlockHeading, 2, false, "Deeper"},
		{canvasdoc.BlockParagraph, 0, false, "See site bad"},
		{canvasdoc.BlockListItem, 0, false, "bullet"},
		{canvasdoc.BlockListItem, 1, true, "sub item"},
		{canvasdoc.BlockTable, 0, false, ""},
		{canvasdoc.BlockParagraph, 0, false, "field link & after"},
	})
	var hrefs []string
	for _, i := range []int{2, 6} {
		for _, in := range reading.Blocks[i].Inlines {
			if in.Href != nil {
				hrefs = append(hrefs, in.Text+" "+*in.Href)
			}
		}
	}
	if got := strings.Join(hrefs, "|"); got != "site https://example.com/a?b=1|field link https://field.example/x" {
		t.Errorf("links: %q", got)
	}
	rows := reading.Blocks[5].Rows
	if len(rows) != 2 || rows[0][0][0].Text != "a1" || rows[0][1][0].Text != "b1\nb1-2" || rows[1][0][0].Text != "a2" || len(rows[1][1]) != 0 {
		t.Errorf("rows: %+v", rows)
	}
	for _, s := range []string{"Intro", "site", "a1", "b1-2", "field link"} {
		if !strings.Contains(text, s) {
			t.Errorf("search text lacks %q: %q", s, text)
		}
	}
	if strings.Contains(text, "gone") {
		t.Errorf("deleted text in search text: %q", text)
	}
}

func TestReadingPictures(t *testing.T) {
	t.Parallel()
	imported := importDocument(t, dt.WithPictures())
	reading, _ := canvasdoc.ReadingOf(imported.Document)
	var pictures []canvasdoc.Image
	for _, b := range reading.Blocks {
		if (b.Type == canvasdoc.BlockImage) != (b.Image != nil) {
			t.Fatalf("block shape: %+v", b)
		}
		if b.Image != nil {
			pictures = append(pictures, *b.Image)
		}
	}
	if len(pictures) != 1 || len(imported.Pictures) != 1 {
		t.Fatalf("%d pictures shown, %d stored", len(pictures), len(imported.Pictures))
	}
	im := pictures[0]
	if _, stored := imported.Pictures[im.Name]; !stored || !canvasdoc.ValidPictureName(im.Name) || im.Alt == nil || *im.Alt != "Chart" ||
		im.Width == nil || *im.Width != 1 || im.Height == nil || *im.Height != 2 {
		t.Fatalf("picture: %+v", im)
	}
	hash := strings.Repeat("a", 32)
	for name, valid := range map[string]bool{hash + ".png": true, hash + ".jpg": true, hash + ".svg": false, hash: false, "image1.png": false,
		"../" + hash + ".png": false, strings.ToUpper(hash) + ".png": false, hash + ".png/": false, "": false} {
		if canvasdoc.ValidPictureName(name) != valid {
			t.Errorf("ValidPictureName(%q) = %v", name, !valid)
		}
	}
}

func TestReadingIsBounded(t *testing.T) {
	t.Parallel()
	reading, text := canvasdoc.ReadingOf(importDocument(t, fixture{body: strings.Repeat(paragraph(run(strings.Repeat("word ", 12))), 6000)}.bytes()).Document)
	if !reading.Truncated || len(reading.Blocks) != canvasdoc.MaxBlocks || len(text) > canvasdoc.MaxTextBytes {
		t.Fatalf("truncated %v, %d blocks, %d bytes of text", reading.Truncated, len(reading.Blocks), len(text))
	}
	reading, _ = canvasdoc.ReadingOf(importDocument(t, fixture{body: paragraph(run(strings.Repeat("é", 25000)))}.bytes()).Document)
	if in := reading.Blocks[0].Inlines; len(in) != 3 || len([]rune(in[0].Text)) != 10000 {
		t.Fatalf("%d inlines", len(in))
	}
}
