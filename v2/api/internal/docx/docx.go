package docx

import (
	"archive/zip"
	"bytes"
	"context"
	"encoding/binary"
	"errors"
	"io"
	"path"
	"strings"
)

const (
	MaxDocumentBytes = 50 << 20
	MaxUncompressed  = 500 << 20
	MaxEntries       = 100_000

	MaxTextBytes    = 256 << 10
	MaxBlocks       = 5000
	MaxInlines      = 500
	MaxInlineRunes  = 10000
	MaxRows         = 500
	MaxCells        = 50
	MaxCellRunes    = 4000
	MaxHrefBytes    = 2048
	maxReadingBytes = 1536 << 10
	maxTokens       = 10_000_000
	maxExtractBytes = 256 << 20
)

const (
	MediaDocx = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
	MediaDocm = "application/vnd.ms-word.document.macroEnabled.12"
)

const (
	StatusOK      = "ok"
	StatusPartial = "partial"
	StatusFailed  = "failed"
)

const (
	BlockHeading   = "heading"
	BlockParagraph = "paragraph"
	BlockListItem  = "list_item"
	BlockTable     = "table"
	BlockImage     = "image"
)

var (
	ErrInvalid = errors.New("docx: not a readable zip package")
	ErrUnsafe  = errors.New("docx: unsafe package")
)

type Inline struct {
	Text string  `json:"text"`
	Href *string `json:"href"`
}

type Block struct {
	Type    string     `json:"type"`
	Level   int        `json:"level"`
	Ordered bool       `json:"ordered"`
	Inlines []Inline   `json:"inlines"`
	Rows    [][]string `json:"rows"`
	Image   *Image     `json:"image,omitempty"`
}

type Reading struct {
	Blocks    []Block `json:"blocks"`
	Truncated bool    `json:"truncated"`
}

type Result struct {
	MediaType string
	Text      string
	Reading   *Reading
	Status    string
	Err       error
	Comments  []Comment
}

func Inspect(ctx context.Context, data []byte) (Result, error) {
	if len(data) == 0 {
		return Result{}, ErrInvalid
	}
	if n, ok := entryCount(data); ok && n > MaxEntries {
		return Result{}, ErrUnsafe
	}
	zr, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil && !errors.Is(err, zip.ErrInsecurePath) {
		return Result{}, ErrInvalid
	}
	if len(zr.File) > MaxEntries {
		return Result{}, ErrUnsafe
	}
	var total uint64
	for _, f := range zr.File {
		total += f.UncompressedSize64
		if f.UncompressedSize64 > MaxUncompressed || total > MaxUncompressed {
			return Result{}, ErrUnsafe
		}
	}
	pkg := newPackage(zr)
	if err := pkg.scanXMLParts(ctx); err != nil {
		return Result{}, err
	}
	return pkg.extract(ctx), nil
}

func entryCount(data []byte) (uint64, bool) {
	const eocdLen, maxComment = 22, 65535
	start := max(0, len(data)-eocdLen-maxComment)
	i := bytes.LastIndex(data[start:], []byte("PK\x05\x06"))
	if i < 0 {
		return 0, false
	}
	i += start
	if len(data)-i < eocdLen {
		return 0, false
	}
	n := uint64(binary.LittleEndian.Uint16(data[i+10:]))
	if n != 0xFFFF {
		return n, true
	}
	loc := i - 20
	if loc < 0 || !bytes.Equal(data[loc:loc+4], []byte("PK\x06\x07")) {
		return n, true
	}
	off := binary.LittleEndian.Uint64(data[loc+8:])
	limit := uint64(max(len(data)-56, 0)) //nolint:gosec
	if len(data) < 56 || off > limit || !bytes.Equal(data[off:off+4], []byte("PK\x06\x06")) {
		return n, true
	}
	return binary.LittleEndian.Uint64(data[off+32:]), true
}

type pkgFiles struct {
	files  map[string]*zip.File
	order  []*zip.File
	budget int64
}

func newPackage(zr *zip.Reader) *pkgFiles {
	p := &pkgFiles{files: make(map[string]*zip.File, len(zr.File)), order: zr.File, budget: MaxUncompressed}
	for _, f := range zr.File {
		name := strings.ToLower(strings.TrimPrefix(f.Name, "/"))
		if _, dup := p.files[name]; !dup {
			p.files[name] = f
		}
	}
	return p
}

func isXMLPart(name string) bool {
	switch strings.ToLower(path.Ext(name)) {
	case ".xml", ".rels", ".vml":
		return true
	}
	return false
}

type budgetReader struct {
	r io.Reader
	p *pkgFiles
}

func (b *budgetReader) Read(buf []byte) (int, error) {
	if b.p.budget <= 0 {
		return 0, ErrUnsafe
	}
	if int64(len(buf)) > b.p.budget {
		buf = buf[:b.p.budget]
	}
	n, err := b.r.Read(buf)
	b.p.budget -= int64(n)
	return n, err
}

func (p *pkgFiles) open(f *zip.File) (io.ReadCloser, error) {
	rc, err := f.Open()
	if err != nil {
		return nil, err
	}
	return struct {
		io.Reader
		io.Closer
	}{&budgetReader{r: rc, p: p}, rc}, nil
}

var (
	patDoctype = []byte("<!doctype")
	patEntity  = []byte("<!entity")
)

func (p *pkgFiles) scanXMLParts(ctx context.Context) error {
	buf := make([]byte, 32<<10)
	const keep = len("<!doctype") - 1
	for _, f := range p.order {
		if !isXMLPart(f.Name) || f.FileInfo().IsDir() {
			continue
		}
		if err := ctx.Err(); err != nil {
			return err
		}
		rc, err := p.open(f)
		if err != nil {
			return ErrInvalid
		}
		carry := 0
		for {
			n, rerr := rc.Read(buf[carry:])
			if n > 0 {
				win := buf[:carry+n]
				lowerASCII(win[carry:])
				if bytes.Contains(win, patDoctype) || bytes.Contains(win, patEntity) {
					rc.Close()
					return ErrUnsafe
				}
				carry = min(keep, len(win))
				copy(buf, win[len(win)-carry:])
			}
			if rerr == io.EOF {
				break
			}
			if rerr != nil {
				rc.Close()
				if errors.Is(rerr, ErrUnsafe) {
					return ErrUnsafe
				}
				return ErrInvalid
			}
		}
		rc.Close()
	}
	return nil
}

func lowerASCII(b []byte) {
	for i, c := range b {
		if 'A' <= c && c <= 'Z' {
			b[i] = c + ('a' - 'A')
		}
	}
}
