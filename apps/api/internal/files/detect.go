package files

import (
	"archive/zip"
	"bytes"
	"encoding/xml"
	"errors"
	"io"
	"net/http"
	"path"
	"strings"
	"unicode"
	"unicode/utf8"
)

const (
	MediaJPEG = "image/jpeg"
	MediaPNG  = "image/png"
	MediaWebP = "image/webp"
	MediaPDF  = "application/pdf"
	MediaCSV  = "text/csv"
	MediaDOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
	MediaXLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
	MediaPPTX = "application/vnd.openxmlformats-officedocument.presentationml.presentation"
)

const (
	MaxNameRunes        = 200
	HeadBytes           = 8 << 10
	maxPackageEntries   = 10_000
	maxPackageExpanded  = 250 << 20
	maxContentTypesSize = 1 << 20
)

var ErrTypeNotAllowed = errors.New("files: type not allowed")

type format struct {
	media    string
	mainPart string
	mainType string
}

var byExtension = map[string]format{
	".jpg":  {media: MediaJPEG},
	".jpeg": {media: MediaJPEG},
	".png":  {media: MediaPNG},
	".webp": {media: MediaWebP},
	".pdf":  {media: MediaPDF},
	".csv":  {media: MediaCSV},
	".docx": {media: MediaDOCX, mainPart: "/word/document.xml",
		mainType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"},
	".xlsx": {media: MediaXLSX, mainPart: "/xl/workbook.xml",
		mainType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"},
	".pptx": {media: MediaPPTX, mainPart: "/ppt/presentation.xml",
		mainType: "application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"},
}

func Extensions() []string {
	return []string{".jpg", ".jpeg", ".png", ".webp", ".pdf", ".docx", ".xlsx", ".pptx", ".csv"}
}

func Previewable(media string) bool {
	return media == MediaJPEG || media == MediaPNG || media == MediaWebP
}

func ExtensionFor(media string) string {
	switch media {
	case MediaJPEG:
		return ".jpg"
	case MediaPNG:
		return ".png"
	case MediaWebP:
		return ".webp"
	case MediaPDF:
		return ".pdf"
	case MediaCSV:
		return ".csv"
	case MediaDOCX:
		return ".docx"
	case MediaXLSX:
		return ".xlsx"
	case MediaPPTX:
		return ".pptx"
	}
	return ""
}

func SanitizeName(raw string) string {
	name := raw
	if i := strings.LastIndexAny(name, `/\`); i >= 0 {
		name = name[i+1:]
	}
	name = strings.ToValidUTF8(name, "")
	name = strings.Map(func(r rune) rune {
		if unicode.IsControl(r) || r == unicode.ReplacementChar || unicode.Is(unicode.Cf, r) {
			return -1
		}
		return r
	}, name)
	for strings.Contains(name, "..") {
		name = strings.ReplaceAll(name, "..", ".")
	}
	name = strings.TrimLeft(strings.TrimSpace(name), ". ")
	name = strings.TrimRight(name, " ")
	if utf8.RuneCountInString(name) <= MaxNameRunes {
		return name
	}
	ext := path.Ext(name)
	if utf8.RuneCountInString(ext) > 10 {
		ext = ""
	}
	stem := []rune(strings.TrimSuffix(name, ext))
	return strings.TrimSpace(string(stem[:MaxNameRunes-utf8.RuneCountInString(ext)])) + ext
}

func formatOf(name string) (format, bool) {
	f, ok := byExtension[strings.ToLower(path.Ext(name))]
	return f, ok
}

func sniff(f format, head []byte) bool {
	switch f.media {
	case MediaJPEG:
		return bytes.HasPrefix(head, []byte{0xFF, 0xD8, 0xFF})
	case MediaPNG:
		return bytes.HasPrefix(head, []byte("\x89PNG\r\n\x1a\n"))
	case MediaWebP:
		return len(head) >= 12 && string(head[:4]) == "RIFF" && string(head[8:12]) == "WEBP"
	case MediaPDF:
		return bytes.HasPrefix(head, []byte("%PDF-"))
	case MediaDOCX, MediaXLSX, MediaPPTX:
		return bytes.HasPrefix(head, []byte("PK\x03\x04"))
	case MediaCSV:
		return plainText(head)
	}
	return false
}

func plainText(head []byte) bool {
	body := bytes.TrimPrefix(head, []byte("\xEF\xBB\xBF"))
	trimmed := bytes.TrimLeft(body, " \t\r\n")
	if len(trimmed) == 0 || trimmed[0] == '<' {
		return false
	}
	if !strings.HasPrefix(http.DetectContentType(body), "text/plain") {
		return false
	}
	lower := bytes.ToLower(body)
	for _, tag := range [][]byte{[]byte("<script"), []byte("<html"), []byte("<svg"), []byte("<?xml"), []byte("<!doctype")} {
		if bytes.Contains(lower, tag) {
			return false
		}
	}
	return true
}

type textGuard struct {
	pending []byte
	bad     bool
	tail    []byte
}

func (g *textGuard) Write(p []byte) (int, error) {
	if g.bad {
		return len(p), nil
	}
	if bytes.IndexByte(p, 0) >= 0 {
		g.bad = true
		return len(p), nil
	}
	buf := append(g.pending, p...)
	i := 0
	for i < len(buf) {
		if buf[i] < utf8.RuneSelf {
			i++
			continue
		}
		r, size := utf8.DecodeRune(buf[i:])
		if r == utf8.RuneError && size <= 1 {
			if !utf8.FullRune(buf[i:]) && len(buf)-i < utf8.UTFMax {
				break
			}
			g.bad = true
			return len(p), nil
		}
		i += size
	}
	g.pending = append(g.pending[:0:0], buf[i:]...)
	window := append(g.tail, p...)
	lower := bytes.ToLower(window)
	if bytes.Contains(lower, []byte("<script")) || bytes.Contains(lower, []byte("<html")) || bytes.Contains(lower, []byte("<svg")) {
		g.bad = true
	}
	if len(window) > 16 {
		window = window[len(window)-16:]
	}
	g.tail = append(g.tail[:0:0], window...)
	return len(p), nil
}

func (g *textGuard) ok() bool { return !g.bad && len(g.pending) == 0 }

type contentTypes struct {
	Overrides []struct {
		PartName    string `xml:"PartName,attr"`
		ContentType string `xml:"ContentType,attr"`
	} `xml:"Override"`
}

func checkPackage(f format, ra io.ReaderAt, size int64) error {
	zr, err := zip.NewReader(ra, size)
	if err != nil {
		return ErrTypeNotAllowed
	}
	if len(zr.File) > maxPackageEntries {
		return ErrTypeNotAllowed
	}
	var total uint64
	var ct, main *zip.File
	for _, e := range zr.File {
		total += e.UncompressedSize64
		if e.UncompressedSize64 > maxPackageExpanded || total > maxPackageExpanded {
			return ErrTypeNotAllowed
		}
		lower := strings.ToLower(e.Name)
		if strings.HasSuffix(lower, "vbaproject.bin") || strings.HasSuffix(lower, ".exe") || strings.HasSuffix(lower, ".dll") {
			return ErrTypeNotAllowed
		}
		switch "/" + e.Name {
		case "/[Content_Types].xml":
			ct = e
		case f.mainPart:
			main = e
		}
	}
	if ct == nil || main == nil || ct.UncompressedSize64 > maxContentTypesSize {
		return ErrTypeNotAllowed
	}
	rc, err := ct.Open()
	if err != nil {
		return ErrTypeNotAllowed
	}
	defer rc.Close()
	raw, err := io.ReadAll(io.LimitReader(rc, maxContentTypesSize+1))
	if err != nil || len(raw) > maxContentTypesSize {
		return ErrTypeNotAllowed
	}
	if bytes.Contains(raw, []byte("<!DOCTYPE")) || bytes.Contains(raw, []byte("<!ENTITY")) {
		return ErrTypeNotAllowed
	}
	var types contentTypes
	if err := xml.Unmarshal(raw, &types); err != nil {
		return ErrTypeNotAllowed
	}
	for _, o := range types.Overrides {
		if strings.EqualFold(o.PartName, f.mainPart) {
			if strings.EqualFold(strings.TrimSpace(o.ContentType), f.mainType) {
				return nil
			}
			return ErrTypeNotAllowed
		}
	}
	return ErrTypeNotAllowed
}
