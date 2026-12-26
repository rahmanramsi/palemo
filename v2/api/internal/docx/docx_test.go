package docx_test

import (
	"bytes"
	"context"
	"errors"
	"io"
	"testing"

	"github.com/palemo/palemo/v2/api/internal/docx"
	dt "github.com/palemo/palemo/v2/api/internal/docx/docxtest"
)

func TestRejects(t *testing.T) {
	t.Parallel()
	doctype := dt.Zip(dt.ContentTypes(false), dt.RootRels(), dt.Part{Name: "word/document.xml", Data: []byte(
		`<?xml version="1.0"?><!DOCTYPE w:document [<!ENTITY x SYSTEM "file:///etc/passwd">]><w:document><w:body>&x;</w:body></w:document>`)})
	lowercaseDoctypeInUnknownPart := dt.Zip(dt.ContentTypes(false), dt.RootRels(), dt.Document(dt.Para("ok")),
		dt.Part{Name: "customXml/item1.xml", Data: []byte(`<?xml version="1.0"?><!doctype a [<!entity b "c">]><a/>`)})
	doctypeSplitAcrossReadChunks := dt.Zip(dt.ContentTypes(false), dt.RootRels(), dt.Document(dt.Para("ok")),
		dt.Part{Name: "word/x.xml", Data: append(bytes.Repeat([]byte(" "), 32<<10-4), []byte("<!DOCTYPE a><a/>")...)})
	declaredUncompressedAbove500MiB := dt.Zip(dt.ContentTypes(false), dt.RootRels(), dt.Document(dt.Para("ok")),
		dt.Part{Name: "word/media/zeros.bin", Reader: &zeros{n: 600 << 20}})
	for name, tc := range map[string]struct {
		data []byte
		want error
	}{
		"empty":            {nil, docx.ErrInvalid},
		"not a zip":        {[]byte("this is not a zip file at all"), docx.ErrInvalid},
		"truncated zip":    {dt.Minimal("hello")[:40], docx.ErrInvalid},
		"doctype entity":   {doctype, docx.ErrUnsafe},
		"doctype unknown":  {lowercaseDoctypeInUnknownPart, docx.ErrUnsafe},
		"doctype at chunk": {doctypeSplitAcrossReadChunks, docx.ErrUnsafe},
		"zip bomb":         {declaredUncompressedAbove500MiB, docx.ErrUnsafe},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			_, err := docx.Check(context.Background(), tc.data)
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
	for name, tc := range map[string]struct {
		data  []byte
		media string
	}{
		"macros": {dt.Docm("macro doc"), docx.MediaDocm},
		"unknown and broken parts": {dt.Zip(dt.ContentTypes(false), dt.RootRels(), dt.Document(dt.Para("x")),
			dt.Part{Name: "custom/thing.xml", Data: []byte("<a><b></a>")}, dt.Part{Name: "custom/blob.dat", Data: []byte{1, 2, 3}}), docx.MediaDocx},
		"broken main part": {dt.Zip(dt.ContentTypes(false), dt.RootRels(), dt.Part{Name: "word/document.xml", Data: []byte("<w:document><w:body>")}), docx.MediaDocx},
		"no main part":     {dt.Zip(dt.Part{Name: "a.txt", Data: []byte("x")}), ""},
		"big picture":      {dt.WithImage("with image", 20<<20), docx.MediaDocx},
	} {
		media, err := docx.Check(context.Background(), tc.data)
		if err != nil || media != tc.media {
			t.Errorf("%s: %q, %v", name, media, err)
		}
	}
}

func FuzzCheck(f *testing.F) {
	f.Add(dt.Minimal("hello"))
	f.Add(dt.Docm("m"))
	f.Add([]byte("PK\x05\x06"))
	f.Fuzz(func(t *testing.T, data []byte) {
		if len(data) > 1<<20 {
			return
		}
		if _, err := docx.Check(context.Background(), data); err != nil {
			return
		}
		pkg, err := docx.OpenPackage(context.Background(), data)
		if err != nil {
			return
		}
		if comments := pkg.Comments(context.Background()); len(comments) > docx.MaxComments {
			t.Fatal("too many comments")
		}
	})
}
