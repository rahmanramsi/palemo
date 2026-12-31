package dataset

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"image"
	"image/png"
	"iter"
	"math/rand/v2"
	"strings"

	"github.com/palemo/palemo/api/internal/files"
	"github.com/palemo/palemo/api/internal/knowledge"
	"github.com/palemo/palemo/api/internal/richdoc"
)

const (
	contentMedia        = "application/vnd.palemo.document+json"
	largeParagraphs     = 9000
	ordinaryParagraphs  = 90
	paragraphWords      = 60
	picturePixels       = 32
	paragraphsPerHeader = 12
)

var (
	picture     = encodePicture()
	pictureSum  = sha256.Sum256(picture)
	pictureName = hex.EncodeToString(pictureSum[:16]) + ".png"
	wordFile    = []byte("PK\x03\x04 synthetic original")
	wordFileSum = sha256.Sum256(wordFile)
)

func encodePicture() []byte {
	var b bytes.Buffer
	if err := png.Encode(&b, image.NewGray(image.Rect(0, 0, picturePixels, picturePixels))); err != nil {
		panic(err)
	}
	return b.Bytes()
}

type body struct {
	data   []byte
	size   int64
	sum    []byte
	groups []string
}

func groupName(n int) string { return fmt.Sprintf("thread-%d", n) }

func (d *Data) documentRandom(i int) *rand.Rand { return d.src.rng(fmt.Sprintf("document %d", i)) }

func (d *Data) document(i int) (richdoc.Document, []string) {
	r := d.documentRandom(i)
	groups := []string{}
	paragraphs := 2 + r.IntN(ordinaryParagraphs)
	if d.Documents[i].Large {
		paragraphs = largeParagraphs/5 + r.IntN(largeParagraphs)
	}
	if i == 0 {
		paragraphs = max(paragraphs, d.Spec.Shape.Hot)
	}
	doc := richdoc.Empty()
	doc.Doc.Content = nil
	for n := range paragraphs {
		if n%paragraphsPerHeader == 0 {
			doc.Doc.Content = append(doc.Doc.Content, richdoc.Node{Type: richdoc.TypeHeading, Attrs: &richdoc.Attrs{Level: 2},
				Content: []richdoc.Node{{Type: richdoc.TypeText, Text: words(r, 4)}}})
		}
		text := richdoc.Node{Type: richdoc.TypeText, Text: prose(r, paragraphWords)}
		if i == 0 && n < d.Spec.Shape.Hot {
			groups = append(groups, groupName(n))
			text.Marks = []richdoc.Mark{{Type: richdoc.MarkComment, Value: groupName(n)}}
		}
		doc.Doc.Content = append(doc.Doc.Content, richdoc.Node{Type: richdoc.TypeParagraph, Content: []richdoc.Node{text}})
	}
	if i == 0 {
		doc.Doc.Content = append(doc.Doc.Content, richdoc.Node{Type: richdoc.TypeImage,
			Attrs: &richdoc.Attrs{Name: pictureName, Width: picturePixels, Height: picturePixels}})
	}
	return doc, groups
}

func (d *Data) passage() string {
	doc, _ := d.document(0)
	first, _, _ := strings.Cut(strings.TrimSpace(richdoc.PassageText(doc)), "\n")
	return first
}

func (d *Data) documentText(i int) string {
	if !d.Documents[i].Stored {
		r := d.documentRandom(i)
		return prose(r, paragraphWords*(2+r.IntN(ordinaryParagraphs)))
	}
	doc, _ := d.document(i)
	text := richdoc.Text(doc)
	if len(text) > documentTextLimit {
		text = strings.ToValidUTF8(text[:documentTextLimit], "")
	}
	return text
}

func (d *Data) documentBody(i int) body {
	if !d.Documents[i].Stored {
		sum := d.src.digest("body", i)
		return body{size: int64(1000 + i%40_000), sum: sum[:], groups: []string{}}
	}
	doc, groups := d.document(i)
	data, err := richdoc.Encode(doc)
	if err != nil {
		panic(fmt.Sprintf("dataset: document %d: %v", i, err))
	}
	sum := sha256.Sum256(data)
	return body{data: data, size: int64(len(data)), sum: sum[:], groups: groups}
}

type Object struct {
	Key         string
	ContentType string
	Body        []byte
}

func (d *Data) Objects() iter.Seq[Object] {
	return func(yield func(Object) bool) {
		for _, purpose := range []string{"task_attachment", "kpi_evidence"} {
			for n := range d.Spec.Shape.Hot {
				if !yield(Object{files.ObjectKey(d.Tenant, d.fileID(purpose, n)), "image/png", picture}) {
					return
				}
			}
		}
		hot := d.Documents[0]
		fixed := []Object{
			{knowledge.MediaKey(d.Tenant, hot.ID, d.mediaID()), "image/png", picture},
			{knowledge.OriginalKey(d.Tenant, hot.ID, hot.Versions[0]), docxMedia, wordFile},
			{knowledge.WorkingKey(d.Tenant, hot.ID, d.workingID()), contentMedia, d.documentBody(0).data},
		}
		for _, o := range fixed {
			if !yield(o) {
				return
			}
		}
		for i, doc := range d.Documents {
			if !doc.Stored {
				continue
			}
			content := d.documentBody(i).data
			for _, version := range doc.Versions {
				if !yield(Object{knowledge.ObjectKey(d.Tenant, doc.ID, version), contentMedia, content}) {
					return
				}
			}
		}
	}
}
