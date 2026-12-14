package docx_test

import (
	"bytes"
	"context"
	"errors"
	"testing"

	"github.com/palemo/palemo/v2/api/internal/docx"
	"github.com/palemo/palemo/v2/api/internal/docx/docxtest"
)

func TestReadingImages(t *testing.T) {
	res, err := docx.Inspect(context.Background(), docxtest.WithPictures())
	if err != nil || res.Reading == nil {
		t.Fatalf("inspect: %v %+v", err, res)
	}
	var imgs []docx.Image
	var types []string
	for _, b := range res.Reading.Blocks {
		types = append(types, b.Type)
		if b.Type == docx.BlockImage {
			if b.Image == nil || len(b.Inlines) != 0 || b.Rows == nil {
				t.Fatalf("image block shape: %+v", b)
			}
			imgs = append(imgs, *b.Image)
		} else if b.Image != nil {
			t.Fatalf("non-image block with image: %+v", b)
		}
	}
	// paragraph "Before", its picture, table, paragraph "After". SVG, EMF,
	// external, in-table and missing pictures are skipped.
	want := []string{docx.BlockParagraph, docx.BlockImage, docx.BlockTable, docx.BlockParagraph}
	if len(types) != len(want) {
		t.Fatalf("blocks %v, want %v", types, want)
	}
	for i := range want {
		if types[i] != want[i] {
			t.Fatalf("blocks %v, want %v", types, want)
		}
	}
	im := imgs[0]
	if im.Name != "image1.png" || im.Alt == nil || *im.Alt != "Chart" || im.Width == nil || *im.Width != 1 || im.Height == nil || *im.Height != 2 {
		t.Fatalf("image: %+v", im)
	}
}

func TestReadMedia(t *testing.T) {
	pkg := docxtest.WithPictures()
	rd := bytes.NewReader(pkg)
	ctx := context.Background()
	b, ct, err := docx.ReadMedia(ctx, rd, int64(len(pkg)), "image1.png")
	if err != nil || ct != "image/png" || !bytes.Equal(b, docxtest.PNG) {
		t.Fatalf("png: %v %q", err, ct)
	}
	for _, name := range []string{
		"image2.svg", "image3.png", "image5.png", // svg, emf bytes, missing
		"../document.xml", "..png", ".hidden", "a/b.png", `a\b.png`, "image1.png/", "", "document.xml%00",
	} {
		if _, _, err := docx.ReadMedia(ctx, rd, int64(len(pkg)), name); !errors.Is(err, docx.ErrMediaNotFound) {
			t.Errorf("%q: err = %v, want ErrMediaNotFound", name, err)
		}
	}
	if docx.ValidMediaName("../x.png") || docx.ValidMediaName("a..b") || !docx.ValidMediaName("image1.jpeg") {
		t.Fatal("ValidMediaName")
	}
	// Oversized entry: declared size above the cap → not found.
	big := docxtest.WithImage("x", docx.MaxMediaBytes+1)
	if _, _, err := docx.ReadMedia(ctx, bytes.NewReader(big), int64(len(big)), "image1.png"); !errors.Is(err, docx.ErrMediaNotFound) {
		t.Fatalf("oversized: %v", err)
	}
}
