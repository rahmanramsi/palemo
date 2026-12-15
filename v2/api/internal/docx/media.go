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

const (
	MaxMediaBytes = 20 << 20
	MediaDir      = "word/media"
	maxImages     = 1000
	maxAltRunes   = 1000
	emuPerPixel   = 9525
	maxPixels     = 20000
)

var ErrMediaNotFound = errors.New("docx: picture not found")

var mediaName = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$`)

func ValidMediaName(name string) bool {
	return mediaName.MatchString(name) && !strings.Contains(name, "..")
}

type Image struct {
	Name   string  `json:"name"`
	Alt    *string `json:"alt"`
	Width  *int32  `json:"width"`
	Height *int32  `json:"height"`
}

func SniffImage(head []byte) string {
	switch ct := http.DetectContentType(head); ct {
	case "image/png", "image/jpeg", "image/gif", "image/webp":
		return ct
	}
	return ""
}

func mediaPart(name string) string { return MediaDir + "/" + name }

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
	p := int32(px) //nolint:gosec
	return &p
}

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
