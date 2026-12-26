package canvasdoc_test

import (
	"bytes"
	"context"
	"encoding/binary"
	"encoding/json/v2"
	"errors"
	"fmt"
	"math"
	"runtime"
	"strconv"
	"strings"
	"testing"

	"github.com/palemo/palemo/v2/api/internal/canvasdoc"
	dt "github.com/palemo/palemo/v2/api/internal/docx/docxtest"
)

func listOf(item string, n int) string {
	return strings.TrimSuffix(strings.Repeat(item+",", n), ",")
}

func mainOnly(elements string) []byte {
	return []byte(`{"version":"1","data":{"main":[` + elements + `]},"options":{}}`)
}

func tableOf(rows ...string) []byte {
	return mainOnly(`{"type":"table","value":"","trList":[` + strings.Join(rows, ",") + `]}`)
}

func spans(colspan, rowspan, cells int) string {
	return `{"height":1,"tdList":[` + listOf(fmt.Sprintf(`{"colspan":%d,"rowspan":%d,"value":[]}`, colspan, rowspan), cells) + `]}`
}

func allocated(work func()) uint64 {
	var before, after runtime.MemStats
	runtime.ReadMemStats(&before)
	work()
	runtime.ReadMemStats(&after)
	return after.TotalAlloc - before.TotalAlloc
}

func TestValidateRefusesArrayEntriesThatAreNotContent(t *testing.T) {
	for name, tc := range map[string]struct {
		raw []byte
		ok  bool
	}{
		"nulls":          {mainOnly(listOf("null", 1_000_000)), false},
		"one null":       {mainOnly(`{"value":"a"},null`), false},
		"booleans":       {mainOnly(listOf("true", 1000)), false},
		"nested arrays":  {mainOnly(listOf("[]", 1000)), false},
		"null row":       {tableOf("null"), false},
		"null cell":      {tableOf(`{"tdList":[null]}`), false},
		"null group":     {mainOnly(`{"value":"a","groupIds":[null]}`), false},
		"many groups":    {mainOnly(`{"value":"a","groupIds":[` + listOf(`"g"`, 1_000_000) + `]}`), false},
		"many margins":   {[]byte(`{"version":"1","data":{"main":[]},"options":{"margins":[` + listOf("1", 1_000_000) + `]}}`), false},
		"allowed groups": {mainOnly(`{"value":"a","groupIds":[` + listOf(`"g"`, 16) + `]}`), true},
		"margins":        {[]byte(`{"version":"1","data":{"main":[{"value":"a"}]},"options":{"margins":[1,2,3,4]}}`), true},
	} {
		var err error
		spent := allocated(func() { _, err = canvasdoc.Validate(tc.raw) })
		if (err == nil) != tc.ok || err != nil && !errors.Is(err, canvasdoc.ErrRejected) {
			t.Errorf("%s: %v", name, err)
		}
		if spent > 8<<20 {
			t.Errorf("%s: allocated %d MiB", name, spent>>20)
		}
	}
}

func TestValidateBoundsMergedCells(t *testing.T) {
	t.Parallel()
	hostile := make([]string, 300)
	for i := range hostile {
		hostile[i] = spans(1, 5000, 63)
	}
	for name, tc := range map[string]struct {
		raw []byte
		ok  bool
	}{
		"full row":                {tableOf(spans(1, 1, 63)), true},
		"one wide cell":           {tableOf(spans(63, 1, 1)), true},
		"too many covered":        {tableOf(spans(32, 1, 2)), false},
		"covered from above":      {tableOf(spans(1, 2, 63), spans(1, 1, 1)), false},
		"beside a merged cell":    {tableOf(spans(1, 2, 1), spans(1, 1, 62)), true},
		"span past the last row":  {tableOf(spans(1, 9, 2), spans(1, 1, 1)), true},
		"rows of spanning cells":  {tableOf(hostile...), false},
		"negative or missing one": {tableOf(spans(0, 1, 1)), false},
	} {
		if _, err := canvasdoc.Validate(tc.raw); (err == nil) != tc.ok {
			t.Errorf("%s: %v", name, err)
		}
	}
}

func TestExportBoundsATableStoredBeforeTheLimits(t *testing.T) {
	rows := make([]string, 300)
	for i := range rows {
		rows[i] = spans(1, 5000, 63)
	}
	var stored canvasdoc.Document
	if err := json.Unmarshal(tableOf(rows...), &stored); err != nil {
		t.Fatal(err)
	}
	var err error
	spent := allocated(func() { _, err = canvasdoc.Export(context.Background(), stored, nil, nil) })
	if err != nil && !errors.Is(err, canvasdoc.ErrExportTooLarge) {
		t.Fatal(err)
	}
	if spent > 256<<20 {
		t.Errorf("export allocated %d MiB", spent>>20)
	}
	whole := &endingContext{Context: context.Background(), after: math.MaxInt64}
	_, _ = canvasdoc.Export(whole, stored, nil, nil)
	ending := &endingContext{Context: context.Background(), after: whole.asked.Load() / 2}
	if _, err := canvasdoc.Export(ending, stored, nil, nil); !errors.Is(err, context.Canceled) {
		t.Errorf("a cancelled export went on: %v", err)
	}
}

func TestExportStopsAtTheOutputLimit(t *testing.T) {
	var stored canvasdoc.Document
	text := strings.Repeat("&", 200_000)
	const elements = 1000
	for range elements {
		stored.Data.Main = append(stored.Data.Main, canvasdoc.Element{Value: text})
	}
	var err error
	spent := allocated(func() { _, err = canvasdoc.Export(context.Background(), stored, nil, nil) })
	if !errors.Is(err, canvasdoc.ErrExportTooLarge) || spent > 3<<30 {
		t.Fatalf("a document of %d MiB of XML: %v after allocating %d MiB", elements*len(text)*len("&amp;")>>20, err, spent>>20)
	}
}

func TestValidateRefusesControlCharactersAndInheritedNames(t *testing.T) {
	t.Parallel()
	for name, escaped := range map[string]string{"nul": `\u0000`, "start": `\u0001`, "escape": `\u001b`, "delete": `\u007f`} {
		for field, element := range map[string]string{"value": `{"value":"a%sb"}`, "bullet": `{"value":"a","listBulletChar":"%s"}`,
			"alt": `{"value":"a","extension":{"alt":"%s"}}`} {
			if _, err := canvasdoc.Validate(mainOnly(fmt.Sprintf(element, escaped))); !errors.Is(err, canvasdoc.ErrRejected) {
				t.Errorf("%s in %s: %v", name, field, err)
			}
		}
	}
	if _, err := canvasdoc.Validate(mainOnly(`{"value":"a\n\tb\u000b\u000c\r"}`)); err != nil {
		t.Errorf("ordinary white space: %v", err)
	}
	for _, id := range []string{"__proto__", "constructor", "prototype", "toString"} {
		if _, err := canvasdoc.Validate([]byte(`{"version":"1","data":{"main":[],"footnotes":{"` + id + `":[{"value":"x"}]}},"options":{}}`)); !errors.Is(err, canvasdoc.ErrRejected) {
			t.Errorf("note %s: %v", id, err)
		}
		if _, err := canvasdoc.Validate(mainOnly(`{"type":"noteRef","value":"","noteId":"` + id + `","noteType":"footnote"}`)); !errors.Is(err, canvasdoc.ErrRejected) {
			t.Errorf("reference to %s: %v", id, err)
		}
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
		if _, _, err := canvasdoc.NewPicture(webp(kind, 640, 480)); err != nil {
			t.Errorf("%s: %v", kind, err)
		}
		if _, _, err := canvasdoc.NewPicture(webp(kind, 16_000, 16_000)); !errors.Is(err, canvasdoc.ErrRejected) {
			t.Errorf("%s of 16000 x 16000: %v", kind, err)
		}
	}
}

func TestImportLimitsTheTotalSizeOfPictures(t *testing.T) {
	t.Parallel()
	const each = 19 << 20
	count := canvasdoc.MaxImportedPictureBytes/each + 1
	f := fixture{}
	for i := range count {
		id := strconv.Itoa(i)
		padded := append(pngBytes(t), bytes.Repeat(append([]byte("padding of picture "+id), 0, 1, 2, 3, 4, 5, 6, 7), each/28)...)
		f.body += paragraph(dt.Drawing("r"+id, "", 9525, 9525, true))
		f.relations += `<Relationship Id="r` + id + `" Type="` + officeRelation + `image" Target="media/` + id + `.png"/>`
		f = f.with("word/media/"+id+".png", padded)
	}
	imported := importDocument(t, f.bytes())
	total := 0
	for _, p := range imported.Pictures {
		total += len(p.Bytes)
	}
	if total > canvasdoc.MaxImportedPictureBytes || len(imported.Pictures) == 0 || imported.Losses[canvasdoc.LossImageFormat] == 0 {
		t.Fatalf("%d pictures of %d MiB, losses %v", len(imported.Pictures), total>>20, imported.Losses)
	}
}

func TestLeadingParagraphShadingIsKept(t *testing.T) {
	t.Parallel()
	const mark = `{"value":"\u200b","paragraphShading":"#ffee00"},`
	for name, next := range map[string]string{
		"text":  `{"value":"shaded"}`,
		"title": `{"type":"title","value":"","level":"first","valueList":[{"value":"shaded"}]}`,
		"list":  `{"type":"list","value":"","listType":"ul","valueList":[{"value":"shaded"}]}`,
		"table": `{"type":"table","value":"","trList":[{"height":1,"tdList":[{"colspan":1,"rowspan":1,"value":[{"value":"shaded"}]}]}]}`,
		"alone": `{"value":""}`,
	} {
		checked, err := canvasdoc.Validate(mainOnly(mark + next))
		if err != nil {
			t.Errorf("%s: %v", name, err)
			continue
		}
		_, text := canvasdoc.ReadingOf(checked.Document)
		if strings.Contains(text, "\u200b") || name != "alone" && text != "shaded" {
			t.Errorf("%s: text %q", name, text)
		}
		data, err := canvasdoc.Export(context.Background(), checked.Document, nil, nil)
		if err != nil {
			t.Errorf("%s: %v", name, err)
			continue
		}
		imported := importDocument(t, data)
		if name != "text" {
			continue
		}
		found := false
		for _, e := range everyElement(imported.Document) {
			found = found || strings.EqualFold(e.ParagraphShading, "#ffee00")
		}
		if !found {
			t.Errorf("%s: shading lost: %+v", name, imported.Document.Data.Main)
		}
	}
}

func TestRepeatedCommentIDsKeepEveryThread(t *testing.T) {
	t.Parallel()
	f := commented()
	first := importDocument(t, f.bytes())
	f.comments += comment("0", "20000001", "Dina", "same number")
	again := importDocument(t, f.bytes())
	if len(again.Comments) != len(first.Comments)+1 {
		t.Fatalf("%d comments became %d", len(first.Comments), len(again.Comments))
	}
	groups := map[string]string{}
	for _, c := range again.Comments {
		if _, twice := groups[c.ID]; twice || c.Group == "" {
			t.Fatalf("comment %+v", c)
		}
		groups[c.ID] = c.Group
	}
	for _, c := range again.Comments {
		if c.ParentID == nil {
			continue
		}
		for _, parent := range again.Comments {
			if parent.ID == *c.ParentID && (parent.ParentID != nil || parent.Group != c.Group) {
				t.Fatalf("%s is a reply to a reply: %+v", c.ID, parent)
			}
		}
	}
}
