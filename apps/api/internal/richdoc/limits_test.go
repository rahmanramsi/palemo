package richdoc_test

import (
	"bytes"
	"context"
	"encoding/binary"
	"errors"
	"math"
	"runtime"
	"strconv"
	"strings"
	"testing"

	dt "github.com/palemo/palemo/api/internal/docx/docxtest"
	"github.com/palemo/palemo/api/internal/richdoc"
)

func listOf(item string, n int) string { return strings.TrimSuffix(strings.Repeat(item+",", n), ",") }

func stored(blocks string) []byte {
	return []byte(`{"schema":1,"doc":{"type":"doc","content":[` + blocks + `]}}`)
}

func textBlock(inline string) string { return `{"type":"paragraph","content":[` + inline + `]}` }

func allocated(work func()) uint64 {
	var before, after runtime.MemStats
	runtime.ReadMemStats(&before)
	work()
	runtime.ReadMemStats(&after)
	return after.TotalAlloc - before.TotalAlloc
}

func TestValidateRefusesBeforeSpendingMemory(t *testing.T) {
	row := func(cells string) string { return `{"type":"tableRow","content":[` + cells + `]}` }
	cell := func(attrs string) string { return `{"type":"tableCell",` + attrs + `"content":[{"type":"paragraph"}]}` }
	table := func(rows string) string { return `{"type":"table","content":[` + rows + `]}` }
	marks := func(n int) string {
		var out strings.Builder
		for i := range n {
			out.WriteString(`,{"type":"comment","attrs":{"id":"c` + strconv.Itoa(i) + `"}}`)
		}
		return textBlock(`{"type":"text","text":"a","marks":[` + out.String()[1:] + `]}`)
	}
	for name, tc := range map[string]struct {
		blocks string
		ok     bool
	}{
		"nulls":            {listOf("null", 1_000_000), false},
		"numbers":          {listOf("1", 1_000_000), false},
		"nested arrays":    {strings.Repeat("[", 9000) + strings.Repeat("]", 9000), false},
		"too many nodes":   {listOf(`{"type":"paragraph"}`, richdoc.MaxNodes+1000), false},
		"too deep":         {strings.Repeat(`{"type":"blockquote","content":[`, 5000), false},
		"too much text":    {textBlock(`{"type":"text","text":"` + strings.Repeat("a", richdoc.MaxTextRunes+1) + `"}`), false},
		"many comments":    {marks(2001), false},
		"allowed comments": {marks(2000), true},
		"many attributes":  {`{"type":"heading","attrs":{` + listOf(`"level":1`, 100_000) + `}}`, false},
		"many widths":      {table(row(cell(`"attrs":{"colspan":2,"colwidth":[` + listOf("10", 100_000) + `]},`))), false},
		"too many columns": {table(row(listOf(cell(""), 64))), false},
		"widest row":       {table(row(listOf(cell(""), 63))), true},
		"too many rows":    {table(listOf(row(cell("")), 5001)), false},
		"huge cells":       {table(listOf(row(listOf(cell(`"attrs":{"rowspan":5000},`), 63)), 300)), false},
	} {
		var err error
		raw := stored(tc.blocks)
		spent := allocated(func() { _, err = richdoc.Validate(raw) })
		if (err == nil) != tc.ok || err != nil && !errors.Is(err, richdoc.ErrRejected) && !errors.Is(err, richdoc.ErrTooComplex) {
			t.Errorf("%s: %v", name, err)
		}
		limit := uint64(32 << 20)
		if name == "too many nodes" {
			limit = 160 << 20
		}
		if spent > limit {
			t.Errorf("%s: allocated %d MiB for %d KiB", name, spent>>20, len(raw)>>10)
		}
	}
	if _, err := richdoc.Validate(make([]byte, richdoc.MaxJSONBytes+1)); err == nil {
		t.Error("too many bytes: accepted")
	}
}

func TestExportStopsAtTheOutputLimit(t *testing.T) {
	text := richdoc.Node{Type: richdoc.TypeParagraph, Content: []richdoc.Node{{Type: richdoc.TypeText, Text: strings.Repeat("&", 200_000)}}}
	doc := richdoc.Empty()
	for range 1000 {
		doc.Doc.Content = append(doc.Doc.Content, text)
	}
	if _, err := richdoc.Export(context.Background(), doc, nil, nil); !errors.Is(err, richdoc.ErrExportTooLarge) {
		t.Fatal(err)
	}
}

func TestExportOfATableStopsWhenTheContextEnds(t *testing.T) {
	t.Parallel()
	row := richdoc.Node{Type: richdoc.TypeTableRow}
	for range 40 {
		row.Content = append(row.Content, richdoc.Node{Type: richdoc.TypeTableCell, Content: []richdoc.Node{{Type: richdoc.TypeParagraph}}})
	}
	table := richdoc.Node{Type: richdoc.TypeTable}
	for range 2000 {
		table.Content = append(table.Content, row)
	}
	doc := richdoc.Document{Schema: 1, Doc: richdoc.Node{Type: richdoc.TypeDoc, Content: []richdoc.Node{table}}}
	whole := &endingContext{Context: context.Background(), after: math.MaxInt64}
	if _, err := richdoc.Export(whole, doc, nil, nil); err != nil {
		t.Fatal(err)
	}
	ending := &endingContext{Context: context.Background(), after: whole.asked.Load() / 2}
	if _, err := richdoc.Export(ending, doc, nil, nil); !errors.Is(err, context.Canceled) {
		t.Errorf("a cancelled export went on: %v", err)
	}
}

func webp(kind string, width, height int) []byte {
	b := make([]byte, 64)
	copy(b, "RIFF")
	binary.LittleEndian.PutUint32(b[4:], uint32(len(b)-8))
	copy(b[8:], "WEBP"+kind)
	body := b[20:]
	switch kind {
	case "VP8X":
		w, h := width-1, height-1
		copy(body[4:], []byte{byte(w), byte(w >> 8), byte(w >> 16), byte(h), byte(h >> 8), byte(h >> 16)})
	case "VP8L":
		body[0] = 0x2f
		binary.LittleEndian.PutUint32(body[1:], uint32(width-1)|uint32(height-1)<<14)
	case "VP8 ":
		copy(body[3:], []byte{0x9d, 0x01, 0x2a})
		binary.LittleEndian.PutUint16(body[6:], uint16(width))
		binary.LittleEndian.PutUint16(body[8:], uint16(height))
	}
	return b
}

func TestPictureSizeOfWebPIsLimited(t *testing.T) {
	t.Parallel()
	for _, kind := range []string{"VP8X", "VP8L", "VP8 "} {
		if _, _, err := richdoc.NewPicture(webp(kind, 640, 480)); err != nil {
			t.Errorf("%s: %v", kind, err)
		}
		if _, _, err := richdoc.NewPicture(webp(kind, 16_000, 16_000)); !errors.Is(err, richdoc.ErrRejected) {
			t.Errorf("%s of 16000 x 16000: %v", kind, err)
		}
	}
}

func TestImportLimitsTheTotalSizeOfPictures(t *testing.T) {
	t.Parallel()
	const each = 19 << 20
	f := fixture{}
	for i := range richdoc.MaxImportedPictureBytes/each + 1 {
		id := strconv.Itoa(i)
		padded := append(pngBytes(t), bytes.Repeat(append([]byte("padding of picture "+id), 0, 1, 2, 3, 4, 5, 6, 7), each/28)...)
		f.body += paragraph(dt.Drawing("r"+id, "", 9525, 9525, true))
		f.relations += dt.ImageRel("r"+id, "media/"+id+".png")
		f = f.with("word/media/"+id+".png", padded)
	}
	imported := importDocument(t, f.bytes())
	total := 0
	for _, p := range imported.Pictures {
		total += len(p.Bytes)
	}
	if total > richdoc.MaxImportedPictureBytes || len(imported.Pictures) == 0 || imported.Losses[richdoc.LossImageFormat] == 0 {
		t.Fatalf("%d pictures of %d MiB, losses %v", len(imported.Pictures), total>>20, imported.Losses)
	}
}

func TestTextIsBoundedAndReadable(t *testing.T) {
	t.Parallel()
	checked, err := richdoc.Validate(stored(`{"type":"heading","attrs":{"level":1},"content":[{"type":"text","text":"Ju"},{"type":"text","text":"dul","marks":[{"type":"bold"}]}]},` +
		textBlock(`{"type":"text","text":"satu"},{"type":"hardBreak"},{"type":"text","text":"dua"}`) + `,{"type":"image","attrs":{"name":"0123456789abcdef0123456789abcdef.png","alt":"bagan"}}`))
	if err != nil {
		t.Fatal(err)
	}
	if got := strings.Fields(richdoc.Text(checked.Document)); strings.Join(got, " ") != "Judul satu dua" && strings.Join(got, " ") != "Judul satu dua bagan" {
		t.Errorf("text = %q", got)
	}
	long, err := richdoc.Validate(stored(textBlock(`{"type":"text","text":"` + strings.Repeat("é", richdoc.MaxTextBytes) + `"}`)))
	if err != nil {
		t.Fatal(err)
	}
	if got := richdoc.Text(long.Document); len(got) > richdoc.MaxTextBytes || len(got) < richdoc.MaxTextBytes-8 || strings.Contains(got, "\ufffd") {
		t.Errorf("%d bytes", len(got))
	}
}
