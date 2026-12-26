package docx

import (
	"archive/zip"
	"bytes"
	"context"
	"errors"
	"io"
	"strings"
	"testing"

	dt "github.com/palemo/palemo/v2/api/internal/docx/docxtest"
)

func declaring(t *testing.T, size uint64) []byte {
	t.Helper()
	var out bytes.Buffer
	zw := zip.NewWriter(&out)
	for _, p := range []dt.Part{dt.ContentTypes(false), dt.RootRels()} {
		w, err := zw.Create(p.Name)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := w.Write(p.Data); err != nil {
			t.Fatal(err)
		}
	}
	w, err := zw.CreateRaw(&zip.FileHeader{Name: "word/document.xml", Method: zip.Store, CompressedSize64: 4, UncompressedSize64: size})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := io.WriteString(w, "<a/>"); err != nil {
		t.Fatal(err)
	}
	if err := zw.Close(); err != nil {
		t.Fatal(err)
	}
	return out.Bytes()
}

func TestConversionIsRefusedByTheDeclaredSizeBeforeReading(t *testing.T) {
	t.Parallel()
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	above, below := declaring(t, MaxConversionXML+1), declaring(t, MaxConversionXML-10_000)
	if _, err := OpenPackage(ctx, above); !errors.Is(err, ErrTooLarge) {
		t.Errorf("OpenPackage above the limit: %v", err)
	}
	if _, err := Check(ctx, above); !errors.Is(err, ErrTooLarge) {
		t.Errorf("Check above the limit: %v", err)
	}
	if _, err := OpenPackage(ctx, below); !errors.Is(err, context.Canceled) {
		t.Errorf("at the limit the parts are read: %v", err)
	}
}

func TestPartsReadAgainAndAgainShareOneAllowance(t *testing.T) {
	t.Parallel()
	pkg, err := OpenPackage(context.Background(), dt.Minimal(strings.Repeat("a", 1000)))
	if err != nil {
		t.Fatal(err)
	}
	pkg.xmlLeft = 2500
	var last error
	for range 5 {
		tokens, err := pkg.Tokens("word/document.xml")
		if err != nil {
			t.Fatal(err)
		}
		for last = nil; last == nil; {
			_, last = tokens.Token()
		}
		tokens.Close()
	}
	if !errors.Is(last, ErrTooLarge) || pkg.xmlLeft != 0 {
		t.Fatalf("after five reads: %v, %d bytes left", last, pkg.xmlLeft)
	}
}

type countingReader struct {
	r    io.Reader
	read int
}

func (c *countingReader) Read(b []byte) (int, error) {
	n, err := c.r.Read(b)
	c.read += n
	return n, err
}

func TestLongTagStopsTheReader(t *testing.T) {
	t.Parallel()
	attributes := strings.Repeat(`a=">" `, 4*MaxTagBytes/6)
	source := &countingReader{r: strings.NewReader("<w " + attributes + "/>")}
	if _, err := newTokenReader(source).Token(); !errors.Is(err, errLongTag) {
		t.Fatalf("long tag: %v", err)
	}
	if source.read > MaxTagBytes+conversionTagWindow {
		t.Fatalf("read %d bytes of a tag", source.read)
	}
	long := "<w>" + strings.Repeat("it's text > ", 2*MaxTagBytes/12) + "<!-- don't --></w>"
	reader := newTokenReader(strings.NewReader(long))
	for {
		_, err := reader.Token()
		if errors.Is(err, io.EOF) {
			return
		}
		if err != nil {
			t.Fatalf("long text: %v", err)
		}
	}
}
