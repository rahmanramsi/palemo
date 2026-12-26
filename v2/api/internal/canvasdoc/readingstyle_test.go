package canvasdoc_test

import (
	"encoding/json/v2"
	"fmt"
	"slices"
	"strings"
	"testing"

	"github.com/palemo/palemo/v2/api/internal/canvasdoc"
)

func readingOf(t *testing.T, elements string) (canvasdoc.Reading, string) {
	t.Helper()
	checked, err := canvasdoc.Validate(mainOnly(elements))
	if err != nil {
		t.Fatalf("Validate: %v", err)
	}
	return canvasdoc.ReadingOf(checked.Document)
}

func written(inlines []canvasdoc.Inline) string {
	var out strings.Builder
	for _, in := range inlines {
		text := in.Text
		if in.Italic {
			text = "_" + text + "_"
		}
		if in.Bold {
			text = "*" + text + "*"
		}
		if in.Href != nil {
			text = "[" + text + "](" + *in.Href + ")"
		}
		out.WriteString("|" + text)
	}
	return out.String()
}

func numbersOf(r canvasdoc.Reading) []string {
	var out []string
	for _, b := range r.Blocks {
		if b.Type != canvasdoc.BlockListItem {
			out = append(out, b.Type)
			continue
		}
		s := fmt.Sprintf("%d %d %s", b.Level, b.Number, b.NumberStyle)
		if b.Marker != "" {
			s += " " + b.Marker
		}
		if b.Continuation {
			s = "continuation"
		}
		out = append(out, s)
	}
	return out
}

func TestReadingKeepsMarksAndLinks(t *testing.T) {
	t.Parallel()
	link := `{"type":"hyperlink","value":"","url":"https://example.com/a","valueList":[{"value":"pan","bold":true},{"value":"duan","italic":true}]}`
	cell := func(value string) string { return `{"colspan":1,"rowspan":1,"value":[` + value + `]}` }
	r, text := readingOf(t, `{"value":"te","bold":true},{"value":"bal","bold":true,"color":"#FF0000"},{"value":" "},{"value":"miring","bold":true,"italic":true},{"value":" biasa"},`+
		link+`,{"type":"title","value":"","level":"first","valueList":[{"value":"\nJudul "},{"value":"tebal","bold":true}]},`+
		`{"type":"title","value":"","level":"first","valueList":[{"value":"\nSebagian ","bold":false},{"value":"tebal"}]},`+
		`{"type":"table","value":"","trList":[{"height":1,"tdList":[`+cell(`{"value":" a","bold":true},{"value":"\nb"}`)+`,`+cell(link+`,{"value":"\n"}`)+`,`+cell(`{"value":""}`)+`]}]}`)
	want := []string{"|*tebal *|*_miring_*| biasa|[*pan*](https://example.com/a)|[_duan_](https://example.com/a)", "|Judul tebal", "|Sebagian |*tebal*", ""}
	for i, b := range r.Blocks {
		if got := written(b.Inlines); got != want[i] {
			t.Errorf("block %d: %s, want %s", i, got, want[i])
		}
	}
	row := r.Blocks[3].Rows[0]
	if got := []string{written(row[0]), written(row[1]), written(row[2])}; !slices.Equal(got, []string{"|*a\n*|b", "|[*pan*](https://example.com/a)|[_duan_](https://example.com/a)", ""}) {
		t.Errorf("cells: %q", got)
	}
	if text != "tebal miring biasapanduan\nJudul tebal\nSebagian tebal\na\nb\npanduan" {
		t.Errorf("search text: %q", text)
	}
}

func TestReadingOfAnImportedDocument(t *testing.T) {
	t.Parallel()
	link := func(id, text string) string { return `<w:hyperlink r:id="` + id + `">` + run(text) + `</w:hyperlink>` }
	external := func(id, target string) string {
		return `<Relationship Id="` + id + `" Type="` + officeRelation + `hyperlink" Target="` + target + `" TargetMode="External"/>`
	}
	bold := `<w:r><w:rPr><w:b/></w:rPr><w:t>tebal</w:t></w:r>`
	r, _ := canvasdoc.ReadingOf(importDocument(t, fixture{numbering: twoLists,
		relations: external("rGood", "https://example.com/a") + external("rBad", "javascript:alert(1)") + external("rFile", "file:///etc/passwd"),
		body: numbered("1", "0", "satu") + numbered("1", "1", "dua") + numbered("1", "1", "tiga") + numbered("1", "2", "empat") + paragraph(bold) +
			numbered("1", "0", "lima") + numbered("2", "0", "enam") + table(paragraph(link("rGood", "baik")+bold+link("rBad", " jahat")+link("rFile", " berkas"))) + paragraph("")}.bytes()).Document)
	want := []string{"0 1 decimal", "1 1 lower_alpha a)", "1 2 lower_alpha b)", "2 1 lower_roman", "paragraph", "0 2 decimal", "0 0 ", "table"}
	if got := numbersOf(r); !slices.Equal(got, want) {
		t.Errorf("numbers: %q", got)
	}
	if got := written(r.Blocks[7].Rows[0][0]); got != "|[baik](https://example.com/a)|*tebal*| jahat berkas" {
		t.Errorf("cell: %s", got)
	}
	if got := written(r.Blocks[4].Inlines); got != "|*tebal*" {
		t.Errorf("paragraph: %s", got)
	}
}

func TestReadingNumbersAsTheEditorShowsThem(t *testing.T) {
	t.Parallel()
	list := func(attributes, items string) string {
		return `{"type":"list","value":"","listId":"a","listType":"ol",` + attributes + `"valueList":[` + items + `]}`
	}
	for name, tc := range map[string]struct {
		elements string
		want     []string
	}{
		"attributes of the list": {list(`"listStyle":"upperRoman",`, `{"value":"a\nb"},{"value":"\nc","bold":true}`),
			[]string{"0 1 upper_roman", "0 2 upper_roman", "0 3 upper_roman"}},
		"start and continuation": {list(`"listNumberStyle":"upperAlpha",`, `{"value":"\na","listStartValue":3}`) + `,{"value":"\nx"},` + list(`"listNumberStyle":"upperAlpha",`, `{"value":"\nb","listStartValue":9}`),
			[]string{"0 3 upper_alpha", "paragraph", "0 4 upper_alpha"}},
		"levels without a style": {list(``, `{"value":"\na"},{"value":"\nb","listLevel":2},{"value":"\nc","listLevel":3},{"value":"\nd","listLevel":4},{"value":"\ne","listLevel":2}`),
			[]string{"0 1 decimal", "1 1 lower_alpha", "2 1 lower_roman", "3 1 decimal", "1 2 lower_alpha"}},
		"several levels in a number": {list(`"listStyle":"legal",`, `{"value":"\na"},{"value":"\nb","listLevel":2},{"value":"\nc","listLevel":2,"listFormat":"Pasal %1-%2"}`),
			[]string{"0 1 decimal", "1 1 decimal 1.1.", "1 2 decimal Pasal 1-2"}},
		"an empty item counts": {list(``, `{"value":"\na\n\nc"}`), []string{"0 1 decimal", "0 3 decimal"}},
		"a further paragraph":  {list(``, `{"value":"\na"},{"value":"\nb","listWrap":true},{"value":"\nc"}`), []string{"0 1 decimal", "continuation", "0 2 decimal"}},
		"a numbered heading counts": {`{"type":"title","value":"","level":"first","valueList":[{"value":"\nx","listId":"a","listType":"ol"}]},` + list(``, `{"value":"\na"}`),
			[]string{"heading", "0 2 decimal"}},
		"a list in a cell counts by itself": {list(``, `{"value":"\na"}`) + `,{"type":"table","value":"","trList":[{"height":1,"tdList":[{"colspan":1,"rowspan":1,"value":[` + list(``, `{"value":"\nx"}`) + `]}]}]},` + list(``, `{"value":"\nb"}`),
			[]string{"0 1 decimal", "table", "0 2 decimal"}},
		"beyond the letters":     {list(`"listNumberStyle":"lowerAlpha",`, `{"value":"\na","listStartValue":28,"listFormat":"%1)"}`), []string{"0 28 lower_alpha ab)"}},
		"beyond a browser roman": {list(`"listNumberStyle":"lowerRoman",`, `{"value":"\na","listStartValue":4000}`), []string{"0 4000 lower_roman mmmm."}},
	} {
		if r, _ := readingOf(t, tc.elements); !slices.Equal(numbersOf(r), tc.want) {
			t.Errorf("%s: %q, want %q", name, numbersOf(r), tc.want)
		}
	}
}

func TestReadingStylesNeverCostText(t *testing.T) {
	t.Parallel()
	alternating := func(text string, n int) string {
		return listOf(`{"value":"`+text+`","bold":true},{"value":"`+text+`","italic":true}`, n)
	}
	r, _ := readingOf(t, alternating("x", 200))
	if in := r.Blocks[0].Inlines; len(in) != 400 || r.Truncated {
		t.Fatalf("%d runs, truncated %v", len(in), r.Truncated)
	}
	r, _ = readingOf(t, alternating("x", 400))
	if in := r.Blocks[0].Inlines; len(in) != 1 || len(in[0].Text) != 800 || r.Truncated {
		t.Fatalf("too many runs: %d, truncated %v", len(in), r.Truncated)
	}
	r, _ = readingOf(t, listOf(`{"value":"x"}`, 50_000))
	if in := r.Blocks[0].Inlines; len(in) != 5 || r.Truncated {
		t.Fatalf("same marks: %d runs", len(in))
	}

	cell := `{"height":1,"tdList":[{"colspan":1,"rowspan":1,"value":[` + listOf(`{"type":"hyperlink","value":"","url":"https://example.com/a","valueList":[{"value":"x"}]},{"value":"y"}`, 400) + `]}]}`
	checked, err := canvasdoc.Validate(tableOf(cell))
	if err != nil {
		t.Fatal(err)
	}
	r, _ = canvasdoc.ReadingOf(checked.Document)
	if in := r.Blocks[0].Rows[0][0]; len(in) != 1 || len(in[0].Text) != 800 || r.Truncated {
		t.Fatalf("too many links in a cell: %d runs, truncated %v", len(in), r.Truncated)
	}

	r, text := readingOf(t, listOf(`{"value":"\n"},`+alternating("ab", 24), 3800))
	size, err := json.Marshal(r)
	if err != nil {
		t.Fatal(err)
	}
	styled := slices.IndexFunc(r.Blocks, func(b canvasdoc.Block) bool { return len(b.Inlines) == 1 })
	if len(r.Blocks) != 3800 || styled <= 0 || len(size) > 2<<20 || len(text) != canvasdoc.MaxTextBytes-1 && !r.Truncated {
		t.Fatalf("%d blocks, plain from %d, %d bytes", len(r.Blocks), styled, len(size))
	}
	for i, b := range r.Blocks {
		length := 0
		for _, in := range b.Inlines {
			length += len(in.Text)
		}
		if length != 96 {
			t.Fatalf("block %d has %d characters", i, length)
		}
	}
}
