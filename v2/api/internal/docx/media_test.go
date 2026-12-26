package docx_test

import (
	"bytes"
	"errors"
	"testing"

	"github.com/palemo/palemo/v2/api/internal/docx"
	"github.com/palemo/palemo/v2/api/internal/docx/docxtest"
)

func TestPicture(t *testing.T) {
	t.Parallel()
	pkg, err := docx.OpenPackage(t.Context(), docxtest.WithPictures())
	if err != nil {
		t.Fatal(err)
	}
	b, ct, err := pkg.Picture(t.Context(), "word/media/image1.png")
	if err != nil || ct != "image/png" || !bytes.Equal(b, docxtest.PNG) {
		t.Fatalf("png: %v %q", err, ct)
	}
	for _, name := range []string{"word/media/image2.svg", "word/media/image3.png", "word/media/image5.png", "word/document.xml",
		"word/media/../document.xml", "../image1.png", "image1.png", "word/media/image1.png/", ""} {
		if _, _, err := pkg.Picture(t.Context(), name); !errors.Is(err, docx.ErrMediaNotFound) {
			t.Errorf("%q: err = %v, want ErrMediaNotFound", name, err)
		}
	}
	big, err := docx.OpenPackage(t.Context(), docxtest.WithImage("x", docx.MaxMediaBytes+1))
	if err != nil {
		t.Fatal(err)
	}
	if _, _, err := big.Picture(t.Context(), "word/media/image1.png"); !errors.Is(err, docx.ErrMediaNotFound) {
		t.Fatalf("oversized: %v", err)
	}
}
