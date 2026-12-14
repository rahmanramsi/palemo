// Package docxtest builds .docx/.docm packages in memory for tests (no
// binary fixtures in the repository).
package docxtest

import (
	"archive/zip"
	"bytes"
	"io"
)

// Part is one ZIP entry. Store=true writes it uncompressed.
type Part struct {
	Name  string
	Data  []byte
	Store bool
	// Reader, when set, streams the entry instead of Data (large generated
	// entries).
	Reader io.Reader
}

// Zip builds a ZIP archive from parts in order.
func Zip(parts ...Part) []byte {
	var buf bytes.Buffer
	zw := zip.NewWriter(&buf)
	for _, p := range parts {
		h := &zip.FileHeader{Name: p.Name, Method: zip.Deflate}
		if p.Store {
			h.Method = zip.Store
		}
		w, err := zw.CreateHeader(h)
		if err != nil {
			panic(err)
		}
		if p.Reader != nil {
			if _, err := io.Copy(w, p.Reader); err != nil {
				panic(err)
			}
			continue
		}
		if _, err := w.Write(p.Data); err != nil {
			panic(err)
		}
	}
	if err := zw.Close(); err != nil {
		panic(err)
	}
	return buf.Bytes()
}

const (
	mainDocx = "application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"
	mainDocm = "application/vnd.ms-word.document.macroEnabled.main+xml"
	nsW      = `xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"`
)

// ContentTypes returns [Content_Types].xml for a .docx (macro=false) or .docm.
func ContentTypes(macro bool) Part {
	main := mainDocx
	extra := ""
	if macro {
		main = mainDocm
		extra = `<Default Extension="bin" ContentType="application/vnd.ms-office.vbaProject"/>`
	}
	return Part{Name: "[Content_Types].xml", Data: []byte(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/>` + extra + `<Override PartName="/word/document.xml" ContentType="` + main + `"/></Types>`)}
}

// RootRels returns _rels/.rels pointing at word/document.xml.
func RootRels() Part {
	return Part{Name: "_rels/.rels", Data: []byte(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`)}
}

// DocumentRels returns word/_rels/document.xml.rels with the given extra
// relationship elements.
func DocumentRels(rels string) Part {
	return Part{Name: "word/_rels/document.xml.rels", Data: []byte(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` + rels + `</Relationships>`)}
}

// Document returns word/document.xml with body as the w:body content.
func Document(body string) Part {
	return Part{Name: "word/document.xml", Data: []byte(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document ` + nsW + `><w:body>` + body + `</w:body></w:document>`)}
}

// Para is a plain paragraph.
func Para(text string) string {
	return `<w:p><w:r><w:t xml:space="preserve">` + text + `</w:t></w:r></w:p>`
}

// Minimal is a valid .docx with one paragraph.
func Minimal(text string) []byte {
	return Zip(ContentTypes(false), RootRels(), Document(Para(text)))
}

// Docm is a macro-enabled package with a fake vbaProject.bin.
func Docm(text string) []byte {
	return Zip(ContentTypes(true), RootRels(),
		DocumentRels(`<Relationship Id="rIdVba" Type="http://schemas.microsoft.com/office/2006/relationships/vbaProject" Target="vbaProject.bin"/>`),
		Document(Para(text)),
		Part{Name: "word/vbaProject.bin", Data: bytes.Repeat([]byte{0xD0, 0xCF, 0x11, 0xE0}, 1024)})
}

// WithImage is a .docx with a stored (uncompressed, like real PNG data)
// image entry of size bytes, generated deterministically.
func WithImage(text string, size int) []byte {
	return Zip(ContentTypes(false), RootRels(), Document(Para(text)),
		Part{Name: "word/media/image1.png", Store: true, Reader: io.LimitReader(&pattern{}, int64(size))})
}

// pattern is an endless pseudo-random byte stream (xorshift), so stored
// entries are not trivially compressible.
type pattern struct{ s uint64 }

func (p *pattern) Read(b []byte) (int, error) {
	if p.s == 0 {
		p.s = 0x9E3779B97F4A7C15
	}
	for i := range b {
		p.s ^= p.s << 13
		p.s ^= p.s >> 7
		p.s ^= p.s << 17
		b[i] = byte(p.s) //nolint:gosec // intentional truncation to the low byte
	}
	return len(b), nil
}

// PNG is a tiny valid PNG (1×1, transparent).
var PNG = []byte{
	0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00, 0x00, 0x0D, 0x49, 0x48, 0x44, 0x52,
	0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1F, 0x15, 0xC4,
	0x89, 0x00, 0x00, 0x00, 0x0D, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9C, 0x63, 0x00, 0x01, 0x00, 0x00,
	0x05, 0x00, 0x01, 0x0D, 0x0A, 0x2D, 0xB4, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4E, 0x44, 0xAE,
	0x42, 0x60, 0x82,
}

const nsDrawing = `xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"`

// Drawing is an inline DrawingML picture run referencing relationship rid
// (embed=false: an external r:link picture).
func Drawing(rid, descr string, cx, cy int, embed bool) string {
	ref := `r:embed="` + rid + `"`
	if !embed {
		ref = `r:link="` + rid + `"`
	}
	return `<w:r><w:drawing><wp:inline ` + nsDrawing + `><wp:extent cx="` + itoa(cx) + `" cy="` + itoa(cy) + `"/>` +
		`<wp:docPr id="1" name="Picture 1" descr="` + descr + `"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">` +
		`<pic:pic><pic:blipFill><a:blip ` + ref + `/></pic:blipFill></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`
}

func itoa(n int) string {
	if n == 0 {
		return "0"
	}
	var b []byte
	for ; n > 0; n /= 10 {
		b = append([]byte{byte('0' + n%10)}, b...)
	}
	return string(b)
}

// ImageRel is an internal image relationship.
func ImageRel(rid, target string) string {
	return `<Relationship Id="` + rid + `" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="` + target + `"/>`
}

// WithPictures is a .docx with: a paragraph with text and a PNG
// (image1.png, 9525×19050 EMU = 1×2 px, alt "Chart"), a picture-only
// paragraph with an SVG (image2.svg), one with an EMF disguised as .png
// (image3.png), an external linked picture, a PNG inside a table
// (image4.png, skipped) and a reference to a missing entry (image5.png).
func WithPictures() []byte {
	emf := append([]byte{0x01, 0x00, 0x00, 0x00}, bytes.Repeat([]byte{0x20}, 80)...)
	body := `<w:p><w:r><w:t>Before</w:t></w:r>` + Drawing("rIdP", "Chart", 9525, 19050, true) + `</w:p>` +
		`<w:p>` + Drawing("rIdS", "", 9525, 9525, true) + `</w:p>` +
		`<w:p>` + Drawing("rIdE", "", 9525, 9525, true) + `</w:p>` +
		`<w:p>` + Drawing("rIdX", "", 9525, 9525, false) + `</w:p>` +
		`<w:tbl><w:tr><w:tc><w:p>` + Drawing("rIdT", "", 9525, 9525, true) + `<w:r><w:t>cell</w:t></w:r></w:p></w:tc></w:tr></w:tbl>` +
		`<w:p>` + Drawing("rIdM", "", 9525, 9525, true) + `</w:p>` + Para("After")
	return Zip(ContentTypes(false), RootRels(),
		DocumentRels(ImageRel("rIdP", "media/image1.png")+ImageRel("rIdS", "media/image2.svg")+ImageRel("rIdE", "media/image3.png")+
			`<Relationship Id="rIdX" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="https://example.com/x.png" TargetMode="External"/>`+
			ImageRel("rIdT", "media/image4.png")+ImageRel("rIdM", "media/image5.png")),
		Document(body),
		Part{Name: "word/media/image1.png", Data: PNG},
		Part{Name: "word/media/image2.svg", Data: []byte(`<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>`)},
		Part{Name: "word/media/image3.png", Data: emf},
		Part{Name: "word/media/image4.png", Data: PNG})
}
