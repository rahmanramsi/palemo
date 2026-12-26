package canvasdoc_test

import (
	"context"
	"errors"
	"io"
	"runtime"
	"runtime/debug"
	"strings"
	"testing"
	"time"

	"github.com/palemo/palemo/v2/api/internal/canvasdoc"
	"github.com/palemo/palemo/v2/api/internal/docx"
	dt "github.com/palemo/palemo/v2/api/internal/docx/docxtest"
)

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

func TestImportBoundedMemory(t *testing.T) {
	rootRel := `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>`
	relsHead := `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">`
	const nsW = `xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"`
	docHead := `<?xml version="1.0"?><w:document ` + nsW + `><w:body><w:p><w:r><w:t>hello</w:t></w:r></w:p>`
	docTail := `</w:body></w:document>`
	const ceiling = 96 << 20
	for name, tc := range map[string]struct {
		parts   []dt.Part
		refused error
	}{
		"huge root rels": {[]dt.Part{dt.ContentTypes(false),
			xmlPart("_rels/.rels", relsHead+rootRel, `<Relationship Id="x" Type="t" Target="t"/>`, 1_600_000, `</Relationships>`),
			dt.Document(dt.Para("hello"))}, docx.ErrTooLarge},
		"root rels within the limit": {[]dt.Part{dt.ContentTypes(false),
			xmlPart("_rels/.rels", relsHead+rootRel, `<Relationship Id="x" Type="t" Target="t"/>`, 1_300_000, `</Relationships>`),
			dt.Document(dt.Para("hello"))}, nil},
		"big document rels": {[]dt.Part{dt.ContentTypes(false), dt.RootRels(), dt.Document(dt.Para("hello")),
			xmlPart("word/_rels/document.xml.rels", relsHead, `<Relationship Id="x" Type="t" Target="t"/>`, 190_000, `</Relationships>`)}, nil},
		"big content types": {[]dt.Part{dt.RootRels(), dt.Document(dt.Para("hello")),
			xmlPart("[Content_Types].xml", `<?xml version="1.0"?><Types>`, `<Override PartName="/a" ContentType="b"/>`, 190_000, `</Types>`)}, nil},
		"many numbering levels": {[]dt.Part{dt.ContentTypes(false), dt.RootRels(), dt.Document(dt.Para("hello")),
			xmlPart("word/numbering.xml", `<?xml version="1.0"?><w:numbering `+nsW+`><w:abstractNum w:abstractNumId="1">`,
				`<w:lvl w:ilvl="0"><w:numFmt w:val="decimal"/></w:lvl>`, 150_000, `</w:abstractNum></w:numbering>`)}, nil},
		"field begins": {[]dt.Part{dt.ContentTypes(false), dt.RootRels(),
			xmlPart("word/document.xml", docHead+`<w:p>`, `<w:fldChar w:fldCharType="begin"/>`, 1_700_000, `</w:p>`+docTail)}, canvasdoc.ErrTooComplex},
		"deep nesting": {[]dt.Part{dt.ContentTypes(false), dt.RootRels(),
			xmlPart("word/document.xml", docHead, `<w:sdt>`, 3_000_000, docTail)}, canvasdoc.ErrTooComplex},
	} {
		t.Run(name, func(t *testing.T) {
			data := dt.Zip(tc.parts...)
			var text string
			var err error
			grew := peakHeap(func() {
				if _, err = docx.Check(context.Background(), data); err != nil {
					return
				}
				var imported canvasdoc.Imported
				if imported, err = canvasdoc.Import(context.Background(), data); err == nil {
					_, text = canvasdoc.ReadingOf(imported.Document)
				}
			})
			if !errors.Is(err, tc.refused) || tc.refused == nil && !strings.Contains(text, "hello") {
				t.Fatalf("text=%.40q err=%v, want %v", text, err, tc.refused)
			}
			if grew > ceiling {
				t.Fatalf("heap grew %d MiB (> %d MiB) for a %d KiB upload", grew>>20, ceiling>>20, len(data)>>10)
			}
			t.Logf("upload %d KiB, peak heap growth %d MiB, %v", len(data)>>10, grew>>20, err)
		})
	}
}
