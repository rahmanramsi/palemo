package docx

import (
	"archive/zip"
	"context"
	"errors"
	"io"
	"math"
	"net/http"
	"path"
	"regexp"
	"strings"
	"unicode/utf8"
)

// Pictures of the reading view (contract KnowledgeReadingImage,
// getKnowledgeDocumentMedia).
const (
	// MaxMediaBytes bounds one served picture (uncompressed entry size);
	// larger pictures are skipped by extraction and 404 when requested.
	MaxMediaBytes = 20 << 20
	// MediaDir is the package directory pictures are served from.
	MediaDir = "word/media"
	// maxImages bounds the pictures checked by one extraction (each costs
	// one 512-byte read of its entry).
	maxImages = 1000
	// maxAltRunes bounds KnowledgeReadingImage.alt.
	maxAltRunes = 1000
	// emuPerPixel converts DrawingML extents (EMU) to CSS pixels (96 dpi).
	emuPerPixel = 9525
	maxPixels   = 20000
)

// ErrMediaNotFound reports that the picture is not in the package, is too large or is
// not PNG/JPEG/GIF/WebP (the endpoint answers 404).
var ErrMediaNotFound = errors.New("docx: picture not found")

// mediaName is the contract pattern of KnowledgeReadingImage.name: a plain
// file name (no path separator, no leading dot, so no traversal).
var mediaName = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$`)

// ValidMediaName reports whether name is an acceptable picture file name.
func ValidMediaName(name string) bool {
	return mediaName.MatchString(name) && !strings.Contains(name, "..")
}

// Image is the picture of an image block (stored in the reading jsonb; the
// URL is built on every read by the API layer).
type Image struct {
	Name   string  `json:"name"`
	Alt    *string `json:"alt"`
	Width  *int32  `json:"width"`
	Height *int32  `json:"height"`
}

// SniffImage returns the media type of a PNG, JPEG, GIF or WebP picture
// judged by its first bytes, else "".
func SniffImage(head []byte) string {
	switch ct := http.DetectContentType(head); ct {
	case "image/png", "image/jpeg", "image/gif", "image/webp":
		return ct
	}
	return ""
}

// mediaPart returns the package part name of picture name.
func mediaPart(name string) string { return MediaDir + "/" + name }

// emuToPixels converts an EMU extent to CSS pixels (nil when out of range).
func emuToPixels(v string) *int32 {
	var n int64
	if v == "" || len(v) > 12 {
		return nil
	}
	for _, c := range v {
		if c < '0' || c > '9' {
			return nil
		}
		n = n*10 + int64(c-'0')
	}
	px := int64(math.Round(float64(n) / emuPerPixel))
	if px < 1 || px > maxPixels {
		return nil
	}
	p := int32(px) //nolint:gosec // 1..20000
	return &p
}

// altText trims and bounds a docPr description/title (nil when blank).
func altText(s string) *string {
	s = strings.TrimSpace(strings.ToValidUTF8(strings.ReplaceAll(s, "\x00", ""), ""))
	if s == "" {
		return nil
	}
	if utf8.RuneCountInString(s) > maxAltRunes {
		s, _ = splitRunes(s, maxAltRunes)
	}
	return &s
}

// imageRels maps the image relationships of the main part (internal
// targets under word/media with a valid file name) to the file name.
func imageRels(rels []relationship, dir string) map[string]string {
	out := map[string]string{}
	for _, r := range rels {
		if !relTypeIs(r.Type, "image") || strings.EqualFold(r.TargetMode, "External") {
			continue
		}
		p := resolveTarget(dir, r.Target)
		d, base := path.Split(p)
		if !strings.EqualFold(strings.TrimSuffix(d, "/"), MediaDir) || !ValidMediaName(base) {
			continue
		}
		out[r.ID] = base
	}
	return out
}

// pictureOK reports whether part name is a stored picture this package can
// serve: present, ≤ MaxMediaBytes, and PNG/JPEG/GIF/WebP by its bytes.
func (p *pkgFiles) pictureOK(name string) bool {
	f, ok := p.files[strings.ToLower(mediaPart(name))]
	if !ok || f.UncompressedSize64 == 0 || f.UncompressedSize64 > MaxMediaBytes {
		return false
	}
	rc, err := p.open(f)
	if err != nil {
		return false
	}
	defer rc.Close()
	head := make([]byte, 512)
	n, err := io.ReadFull(rc, head)
	if err != nil && !errors.Is(err, io.ErrUnexpectedEOF) && !errors.Is(err, io.EOF) {
		return false
	}
	return SniffImage(head[:n]) != ""
}

// ReadMedia reads picture name (word/media/<name>) from the stored package
// r of size bytes: at most MaxMediaBytes are inflated (archive/zip also
// fails an entry that inflates beyond its declared size). It returns the
// bytes and the sniffed media type, ErrMediaNotFound for an invalid name, a
// missing entry, an oversized entry or a format other than PNG, JPEG, GIF
// or WebP, and ErrInvalid when the package cannot be read.
func ReadMedia(ctx context.Context, r io.ReaderAt, size int64, name string) ([]byte, string, error) {
	if !ValidMediaName(name) {
		return nil, "", ErrMediaNotFound
	}
	zr, err := zip.NewReader(r, size)
	if err != nil && !errors.Is(err, zip.ErrInsecurePath) {
		if ctx.Err() != nil {
			return nil, "", ctx.Err()
		}
		return nil, "", ErrInvalid
	}
	want := mediaPart(name)
	var f *zip.File
	for _, e := range zr.File {
		if strings.EqualFold(strings.TrimPrefix(e.Name, "/"), want) {
			f = e
			break
		}
	}
	if f == nil || f.UncompressedSize64 == 0 || f.UncompressedSize64 > MaxMediaBytes {
		return nil, "", ErrMediaNotFound
	}
	rc, err := f.Open()
	if err != nil {
		return nil, "", ErrMediaNotFound
	}
	defer rc.Close()
	data := make([]byte, 0, f.UncompressedSize64)
	buf := make([]byte, 64<<10)
	lr := io.LimitReader(rc, MaxMediaBytes+1)
	for {
		if err := ctx.Err(); err != nil {
			return nil, "", err
		}
		n, rerr := lr.Read(buf)
		data = append(data, buf[:n]...)
		if errors.Is(rerr, io.EOF) {
			break
		}
		if rerr != nil {
			if ctx.Err() != nil {
				return nil, "", ctx.Err()
			}
			return nil, "", ErrMediaNotFound
		}
	}
	if len(data) == 0 || len(data) > MaxMediaBytes {
		return nil, "", ErrMediaNotFound
	}
	ct := SniffImage(data[:min(len(data), 512)])
	if ct == "" {
		return nil, "", ErrMediaNotFound
	}
	return data, ct, nil
}
