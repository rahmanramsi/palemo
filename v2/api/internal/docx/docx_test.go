package docx_test

import (
	"bytes"
	"context"
	"errors"
	"io"
	"runtime"
	"runtime/debug"
	"strings"
	"testing"
	"time"

	"github.com/palemo/palemo/v2/api/internal/docx"
	dt "github.com/palemo/palemo/v2/api/internal/docx/docxtest"
)

func inspect(t *testing.T, data []byte) docx.Result {
	t.Helper()
	res, err := docx.Inspect(context.Background(), data)
	if err != nil {
		t.Fatalf("Inspect: %v", err)
	}
	return res
}

func TestRejects(t *testing.T) {
	t.Parallel()
	doctype := dt.Zip(dt.ContentTypes(false), dt.RootRels(), dt.Part{Name: "word/document.xml", Data: []byte(
		`<?xml version="1.0"?><!DOCTYPE w:document [<!ENTITY x SYSTEM "file:///etc/passwd">]><w:document><w:body>&x;</w:body></w:document>`)})
	// A DTD in an unknown part is rejected as well (byte scan, case-insensitive).
	unknown := dt.Zip(dt.ContentTypes(false), dt.RootRels(), dt.Document(dt.Para("ok")),
		dt.Part{Name: "customXml/item1.xml", Data: []byte(`<?xml version="1.0"?><!doctype a [<!entity b "c">]><a/>`)})
	// The pattern split across two read chunks is still found.
	split := dt.Zip(dt.ContentTypes(false), dt.RootRels(), dt.Document(dt.Para("ok")),
		dt.Part{Name: "word/x.xml", Data: append(bytes.Repeat([]byte(" "), 32<<10-4), []byte("<!DOCTYPE a><a/>")...)})
	// Declared uncompressed total above 500 MiB (zip bomb): 600 MiB of zeros deflates to ~600 KiB.
	bomb := dt.Zip(dt.ContentTypes(false), dt.RootRels(), dt.Document(dt.Para("ok")),
		dt.Part{Name: "word/media/zeros.bin", Reader: &zeros{n: 600 << 20}})
	for name, tc := range map[string]struct {
		data []byte
		want error
	}{
		"empty":            {nil, docx.ErrInvalid},
		"not a zip":        {[]byte("this is not a zip file at all"), docx.ErrInvalid},
		"truncated zip":    {dt.Minimal("hello")[:40], docx.ErrInvalid},
		"doctype entity":   {doctype, docx.ErrUnsafe},
		"doctype unknown":  {unknown, docx.ErrUnsafe},
		"doctype at chunk": {split, docx.ErrUnsafe},
		"zip bomb":         {bomb, docx.ErrUnsafe},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			_, err := docx.Inspect(context.Background(), tc.data)
			if !errors.Is(err, tc.want) {
				t.Fatalf("err = %v, want %v", err, tc.want)
			}
		})
	}
}

type zeros struct{ n int }

func (z *zeros) Read(b []byte) (int, error) {
	if z.n == 0 {
		return 0, io.EOF
	}
	n := min(len(b), z.n)
	clear(b[:n])
	z.n -= n
	return n, nil
}

func TestAcceptsLenient(t *testing.T) {
	t.Parallel()
	// .docm with vbaProject.bin: accepted, detected as macro-enabled.
	res := inspect(t, dt.Docm("macro doc"))
	if res.MediaType != docx.MediaDocm || res.Status != docx.StatusOK || res.Text != "macro doc" {
		t.Fatalf("docm: %+v", res)
	}
	// Unknown parts, malformed unknown XML, no styles/numbering: accepted.
	res = inspect(t, dt.Zip(dt.ContentTypes(false), dt.RootRels(), dt.Document(dt.Para("x")),
		dt.Part{Name: "custom/thing.xml", Data: []byte("<a><b></a>")}, dt.Part{Name: "custom/blob.dat", Data: []byte{1, 2, 3}}))
	if res.MediaType != docx.MediaDocx || res.Status != docx.StatusOK {
		t.Fatalf("unknown parts: %+v", res)
	}
	// Malformed main part: stored with status failed, no text, no reading.
	res = inspect(t, dt.Zip(dt.ContentTypes(false), dt.RootRels(), dt.Part{Name: "word/document.xml", Data: []byte("<w:document><w:body>")}))
	if res.Status != docx.StatusFailed || res.Text != "" || res.Reading != nil || res.Err == nil {
		t.Fatalf("malformed: %+v", res)
	}
	// No main part at all (any readable zip): failed, not rejected.
	res = inspect(t, dt.Zip(dt.Part{Name: "a.txt", Data: []byte("x")}))
	if res.Status != docx.StatusFailed || res.MediaType != "" {
		t.Fatalf("no main part: %+v", res)
	}
}

func TestBigImageAccepted(t *testing.T) {
	t.Parallel()
	res := inspect(t, dt.WithImage("with image", 20<<20))
	if res.Status != docx.StatusOK || res.Text != "with image" {
		t.Fatalf("image: %+v", res)
	}
}

const styles = `<?xml version="1.0" encoding="UTF-8"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:style w:type="paragraph" w:styleId="Kop1"><w:name w:val="heading 1"/></w:style>
<w:style w:type="paragraph" w:styleId="Kop2"><w:name w:val="heading 2"/><w:basedOn w:val="Kop1"/></w:style>
<w:style w:type="paragraph" w:styleId="Sub"><w:name w:val="My sub"/><w:basedOn w:val="Kop2"/></w:style>
<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/></w:style>
<w:style w:type="paragraph" w:styleId="Bullets"><w:name w:val="Bullets"/><w:pPr><w:numPr><w:numId w:val="1"/></w:numPr></w:pPr></w:style>
</w:styles>`

const numberingXML = `<?xml version="1.0" encoding="UTF-8"?>
<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:abstractNum w:abstractNumId="10"><w:lvl w:ilvl="0"><w:numFmt w:val="bullet"/></w:lvl></w:abstractNum>
<w:abstractNum w:abstractNumId="20"><w:lvl w:ilvl="0"><w:numFmt w:val="decimal"/></w:lvl><w:lvl w:ilvl="1"><w:numFmt w:val="lowerLetter"/></w:lvl></w:abstractNum>
<w:num w:numId="1"><w:abstractNumId w:val="10"/></w:num>
<w:num w:numId="2"><w:abstractNumId w:val="20"/></w:num>
</w:numbering>`

func TestReadingStructure(t *testing.T) {
	t.Parallel()
	body := `<w:p><w:pPr><w:pStyle w:val="Title"/></w:pPr><w:r><w:t>Doc title</w:t></w:r></w:p>` +
		`<w:p><w:pPr><w:pStyle w:val="Kop1"/></w:pPr><w:r><w:t>Intro</w:t></w:r></w:p>` +
		`<w:p><w:pPr><w:pStyle w:val="Sub"/></w:pPr><w:r><w:t>Deeper</w:t></w:r></w:p>` +
		`<w:p><w:r><w:t xml:space="preserve">See </w:t></w:r><w:hyperlink r:id="rIdL"><w:r><w:t>site</w:t></w:r></w:hyperlink>` +
		`<w:hyperlink r:id="rIdJS"><w:r><w:t> bad</w:t></w:r></w:hyperlink><w:r><w:delText>gone</w:delText></w:r></w:p>` +
		`<w:p><w:pPr><w:pStyle w:val="Bullets"/></w:pPr><w:r><w:t>bullet</w:t></w:r></w:p>` +
		`<w:p><w:pPr><w:numPr><w:ilvl w:val="1"/><w:numId w:val="2"/></w:numPr></w:pPr><w:r><w:t>sub item</w:t></w:r></w:p>` +
		`<w:p></w:p>` +
		`<w:tbl><w:tr><w:tc><w:p><w:r><w:t>a1</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>b1</w:t></w:r></w:p><w:p><w:r><w:t>b1-2</w:t></w:r></w:p></w:tc></w:tr>` +
		`<w:tr><w:tc><w:p><w:r><w:t>a2</w:t></w:r></w:p></w:tc><w:tc><w:p/></w:tc></w:tr></w:tbl>` +
		`<w:p><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText> HYPERLINK "https://field.example/x" </w:instrText></w:r>` +
		`<w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>field link</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r>` +
		`<w:r><w:t xml:space="preserve"> &amp; after</w:t></w:r></w:p>`
	data := dt.Zip(dt.ContentTypes(false), dt.RootRels(), dt.Document(body),
		dt.DocumentRels(`<Relationship Id="rIdL" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="https://example.com/a?b=1" TargetMode="External"/>`+
			`<Relationship Id="rIdJS" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="javascript:alert(1)" TargetMode="External"/>`+
			`<Relationship Id="rIdS" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>`+
			`<Relationship Id="rIdN" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>`),
		dt.Part{Name: "word/styles.xml", Data: []byte(styles)}, dt.Part{Name: "word/numbering.xml", Data: []byte(numberingXML)})
	res := inspect(t, data)
	if res.Status != docx.StatusOK || res.Reading == nil || res.Reading.Truncated {
		t.Fatalf("status %q reading %+v", res.Status, res.Reading)
	}
	bl := res.Reading.Blocks
	type want struct {
		typ     string
		level   int
		ordered bool
		text    string
	}
	wants := []want{
		{docx.BlockHeading, 1, false, "Doc title"},
		{docx.BlockHeading, 1, false, "Intro"},
		{docx.BlockHeading, 2, false, "Deeper"},
		{docx.BlockParagraph, 0, false, "See site bad"},
		{docx.BlockListItem, 0, false, "bullet"},
		{docx.BlockListItem, 1, true, "sub item"},
		{docx.BlockTable, 0, false, ""},
		{docx.BlockParagraph, 0, false, "field link & after"},
	}
	if len(bl) != len(wants) {
		t.Fatalf("got %d blocks: %+v", len(bl), bl)
	}
	for i, w := range wants {
		b := bl[i]
		var sb strings.Builder
		for _, in := range b.Inlines {
			sb.WriteString(in.Text)
		}
		if b.Type != w.typ || b.Level != w.level || b.Ordered != w.ordered || sb.String() != w.text {
			t.Errorf("block %d = %+v (text %q), want %+v", i, b, sb.String(), w)
		}
		if b.Inlines == nil || b.Rows == nil {
			t.Errorf("block %d: nil inlines/rows", i)
		}
	}
	link := bl[3].Inlines
	if len(link) != 3 || link[0].Href != nil || link[1].Href == nil || *link[1].Href != "https://example.com/a?b=1" || link[2].Href != nil {
		t.Errorf("links: %+v", link)
	}
	if h := bl[7].Inlines[0].Href; h == nil || *h != "https://field.example/x" {
		t.Errorf("field link: %+v", bl[7].Inlines)
	}
	rows := bl[6].Rows
	if len(rows) != 2 || rows[0][0] != "a1" || rows[0][1] != "b1\nb1-2" || rows[1][0] != "a2" || rows[1][1] != "" {
		t.Errorf("rows: %q", rows)
	}
	for _, s := range []string{"Doc title", "site", "a1", "b1-2", "field link"} {
		if !strings.Contains(res.Text, s) {
			t.Errorf("search text lacks %q: %q", s, res.Text)
		}
	}
	if strings.Contains(res.Text, "gone") {
		t.Errorf("deleted text in search text: %q", res.Text)
	}
}

func TestBoundsPartial(t *testing.T) {
	t.Parallel()
	// 6000 paragraphs of ~60 bytes: more than MaxBlocks; text > 256 KiB.
	var b strings.Builder
	line := strings.Repeat("word ", 12)
	for range 6000 {
		b.WriteString(dt.Para(line))
	}
	res := inspect(t, dt.Zip(dt.ContentTypes(false), dt.RootRels(), dt.Document(b.String())))
	if res.Status != docx.StatusPartial || !res.Reading.Truncated || len(res.Reading.Blocks) != docx.MaxBlocks {
		t.Fatalf("status %q truncated %v blocks %d", res.Status, res.Reading.Truncated, len(res.Reading.Blocks))
	}
	if len(res.Text) > docx.MaxTextBytes {
		t.Fatalf("text %d bytes", len(res.Text))
	}
	// One huge run: inline split at MaxInlineRunes.
	res = inspect(t, dt.Zip(dt.ContentTypes(false), dt.RootRels(), dt.Document(dt.Para(strings.Repeat("é", 25000)))))
	in := res.Reading.Blocks[0].Inlines
	if len(in) != 3 || len([]rune(in[0].Text)) != docx.MaxInlineRunes {
		t.Fatalf("inlines: %d", len(in))
	}
}

func FuzzInspect(f *testing.F) {
	f.Add(dt.Minimal("hello"))
	f.Add(dt.Docm("m"))
	f.Add([]byte("PK\x05\x06"))
	f.Fuzz(func(t *testing.T, data []byte) {
		if len(data) > 1<<20 {
			return
		}
		res, err := docx.Inspect(context.Background(), data)
		if err == nil && res.Reading != nil && len(res.Reading.Blocks) > docx.MaxBlocks {
			t.Fatal("too many blocks")
		}
	})
}

// repeat streams s n times (large generated XML without holding it).
type repeat struct {
	s   string
	n   int
	off int
}

func (r *repeat) Read(b []byte) (int, error) {
	w := 0
	for w < len(b) && r.n > 0 {
		c := copy(b[w:], r.s[r.off:])
		w += c
		r.off += c
		if r.off == len(r.s) {
			r.off = 0
			r.n--
		}
	}
	if w == 0 {
		return 0, io.EOF
	}
	return w, nil
}

func xmlPart(name, head, item string, n int, tail string) dt.Part {
	return dt.Part{Name: name, Reader: io.MultiReader(strings.NewReader(head), &repeat{s: item, n: n}, strings.NewReader(tail))}
}

// peakHeap runs fn and samples the live heap; it returns the peak growth.
func peakHeap(fn func()) uint64 {
	defer debug.SetGCPercent(debug.SetGCPercent(10))
	runtime.GC()
	var ms runtime.MemStats
	runtime.ReadMemStats(&ms)
	base, peak := ms.HeapAlloc, ms.HeapAlloc
	done := make(chan struct{})
	sampled := make(chan struct{})
	go func() {
		defer close(sampled)
		t := time.NewTicker(time.Millisecond)
		defer t.Stop()
		for {
			select {
			case <-done:
				return
			case <-t.C:
				var m runtime.MemStats
				runtime.ReadMemStats(&m)
				peak = max(peak, m.HeapAlloc)
			}
		}
	}()
	fn()
	close(done)
	<-sampled
	return peak - min(base, peak)
}

// TestBoundedMemory: XML shapes that make encoding/xml allocate per element
// (zip bombs of tiny elements) must not grow the heap with the input
// (review SEC-1: 33M <Relationship/> in _rels/.rels took ~8 GB). Not
// parallel: it measures the process heap.
func TestBoundedMemory(t *testing.T) {
	rootRel := `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>`
	relsHead := `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">`
	const nsW = `xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"`
	docHead := `<?xml version="1.0"?><w:document ` + nsW + `><w:body><w:p><w:r><w:t>hello</w:t></w:r></w:p>`
	docTail := `</w:body></w:document>`
	const ceiling = 96 << 20
	for name, tc := range map[string]struct {
		parts      []dt.Part
		wantStatus string
	}{
		// 64 MiB of relationships (above the structural cap): ignored.
		"huge root rels": {[]dt.Part{dt.ContentTypes(false),
			xmlPart("_rels/.rels", relsHead+rootRel, `<Relationship Id="x" Type="t" Target="t"/>`, 1_600_000, `</Relationships>`),
			dt.Document(dt.Para("hello"))}, docx.StatusOK},
		// Just under the cap: streamed, at most maxRels kept.
		"big document rels": {[]dt.Part{dt.ContentTypes(false), dt.RootRels(), dt.Document(dt.Para("hello")),
			xmlPart("word/_rels/document.xml.rels", relsHead, `<Relationship Id="x" Type="t" Target="t"/>`, 190_000, `</Relationships>`)}, docx.StatusOK},
		"big content types": {[]dt.Part{dt.RootRels(), dt.Document(dt.Para("hello")),
			xmlPart("[Content_Types].xml", `<?xml version="1.0"?><Types>`, `<Override PartName="/a" ContentType="b"/>`, 190_000, `</Types>`)}, docx.StatusOK},
		"many numbering levels": {[]dt.Part{dt.ContentTypes(false), dt.RootRels(), dt.Document(dt.Para("hello")),
			xmlPart("word/numbering.xml", `<?xml version="1.0"?><w:numbering `+nsW+`><w:abstractNum w:abstractNumId="1">`,
				`<w:lvl w:ilvl="0"><w:numFmt w:val="decimal"/></w:lvl>`, 150_000, `</w:abstractNum></w:numbering>`)}, docx.StatusOK},
		// Unclosed complex fields in the main part.
		"field begins": {[]dt.Part{dt.ContentTypes(false), dt.RootRels(),
			xmlPart("word/document.xml", docHead+`<w:p>`, `<w:fldChar w:fldCharType="begin"/>`, 2_000_000, `</w:p>`+docTail)}, docx.StatusPartial},
		// Deep nesting in the main part.
		"deep nesting": {[]dt.Part{dt.ContentTypes(false), dt.RootRels(),
			xmlPart("word/document.xml", docHead, `<w:sdt>`, 3_000_000, docTail)}, docx.StatusPartial},
	} {
		t.Run(name, func(t *testing.T) {
			data := dt.Zip(tc.parts...)
			var res docx.Result
			var err error
			grew := peakHeap(func() { res, err = docx.Inspect(context.Background(), data) })
			if err != nil {
				t.Fatalf("Inspect: %v", err)
			}
			if res.Status != tc.wantStatus || !strings.Contains(res.Text, "hello") {
				t.Fatalf("status=%s text=%.40q err=%v, want %s", res.Status, res.Text, res.Err, tc.wantStatus)
			}
			if grew > ceiling {
				t.Fatalf("heap grew %d MiB (> %d MiB) for a %d KiB upload", grew>>20, ceiling>>20, len(data)>>10)
			}
			t.Logf("upload %d KiB, peak heap growth %d MiB", len(data)>>10, grew>>20)
		})
	}
}
