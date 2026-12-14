// Package docx checks uploaded Word packages (.docx/.docm) and extracts their
// plain text (knowledge search) and a bounded reading structure
// (KnowledgeDetail.reading) in pure Go (owner decision 2026-12-13 #3).
//
// Validation is deliberately lenient (owner directive "fungsi dulu"): it only
// rejects what could harm the server. A package is rejected when it is not a
// readable ZIP (ErrInvalid), when the sum of the declared uncompressed entry
// sizes exceeds MaxUncompressed or it has more than MaxEntries entries, or
// when an XML part declares a DTD/entities (ErrUnsafe). Large images, many
// entries, macros (vbaProject.bin is stored, never run) and unknown parts are
// accepted. Extraction never rejects: when it fails the result carries
// StatusFailed and no text.
//
// Safety: the whole package is in memory (the caller bounds it to
// MaxDocumentBytes). Only XML parts are decompressed, each through
// archive/zip, which fails when an entry inflates beyond its declared size,
// and every byte read is charged to a MaxUncompressed budget, so a zip bomb
// cannot exhaust memory or CPU beyond that budget. XML is parsed with
// encoding/xml in strict mode, which never resolves external entities or
// DTDs; DTD/entity declarations are rejected before parsing anyway. Output
// sizes, the token count, element nesting and every structure kept while
// parsing are bounded: structural parts (relationships, content types,
// styles, numbering) are streamed and ignored above 8 MiB, so the memory
// used by extraction does not grow with the number of XML elements.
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

// Limits (openapi.yaml putKnowledgeDocument, KnowledgeReading*; DB CHECKs in
// migration 000030).
const (
	MaxDocumentBytes = 50 << 20  // request body / stored bytes (413 above)
	MaxUncompressed  = 500 << 20 // sum of uncompressed entry sizes (ErrUnsafe above)
	MaxEntries       = 100_000   // central-directory entries (ErrUnsafe above)

	MaxTextBytes    = 256 << 10 // search text (knowledge_items.document_text CHECK)
	MaxBlocks       = 5000
	MaxInlines      = 500
	MaxInlineRunes  = 10000
	MaxRows         = 500
	MaxCells        = 50
	MaxCellRunes    = 4000
	MaxHrefBytes    = 2048
	maxReadingBytes = 1536 << 10 // text + per-item overhead of the reading view (~2 MiB JSON)
	maxTokens       = 10_000_000 // XML tokens of the main part (extraction stops: partial)
	// maxExtractBytes is the decompression budget of extraction (main part
	// plus structural parts), separate from the validation scan.
	maxExtractBytes = 256 << 20
)

// Media types (contract KnowledgeDocumentMediaType).
const (
	MediaDocx = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
	MediaDocm = "application/vnd.ms-word.document.macroEnabled.12"
)

// Extraction status (contract KnowledgeExtractionStatus).
const (
	StatusOK      = "ok"
	StatusPartial = "partial"
	StatusFailed  = "failed"
)

// Block types (contract KnowledgeReadingBlockType).
const (
	BlockHeading   = "heading"
	BlockParagraph = "paragraph"
	BlockListItem  = "list_item"
	BlockTable     = "table"
	BlockImage     = "image"
)

var (
	// ErrInvalid: the body is not a readable ZIP package (422 document_invalid).
	ErrInvalid = errors.New("docx: not a readable zip package")
	// ErrUnsafe: DTD/entity declaration in an XML part, or the package
	// exceeds MaxUncompressed / MaxEntries (422 document_unsafe).
	ErrUnsafe = errors.New("docx: unsafe package")
)

// Inline is a run of plain text, optionally a http/https link.
type Inline struct {
	Text string  `json:"text"`
	Href *string `json:"href"`
}

// Block is one reading-view block; every field is always encoded.
type Block struct {
	Type    string     `json:"type"`
	Level   int        `json:"level"`
	Ordered bool       `json:"ordered"`
	Inlines []Inline   `json:"inlines"`
	Rows    [][]string `json:"rows"`
	// Image is set on BlockImage blocks only (older stored readings have
	// none; the API encodes null).
	Image *Image `json:"image,omitempty"`
}

// Reading is the bounded reading view (stored as jsonb).
type Reading struct {
	Blocks    []Block `json:"blocks"`
	Truncated bool    `json:"truncated"`
}

// Result of Inspect.
type Result struct {
	// MediaType detected from the package ([Content_Types].xml main part):
	// MediaDocm for a macro-enabled main part, MediaDocx for a regular one,
	// "" when it cannot be determined.
	MediaType string
	Text      string   // search text (≤ MaxTextBytes; "" when failed)
	Reading   *Reading // nil when failed
	Status    string   // StatusOK | StatusPartial | StatusFailed
	// Err is the extraction failure (for logs only; never returned to clients).
	Err error
}

// Inspect validates data (ErrInvalid / ErrUnsafe) and extracts text and the
// reading view. Extraction problems are reported in Result.Status, never as
// an error. ctx cancellation stops extraction (status failed).
func Inspect(ctx context.Context, data []byte) (Result, error) {
	if len(data) == 0 {
		return Result{}, ErrInvalid
	}
	if n, ok := entryCount(data); ok && n > MaxEntries {
		return Result{}, ErrUnsafe
	}
	zr, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil && !errors.Is(err, zip.ErrInsecurePath) { // names are never used as file paths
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

// entryCount reads the entry count from the end-of-central-directory record
// (ZIP64 aware) before archive/zip allocates one struct per entry. ok=false
// when the record is not found (zip.NewReader then reports the error).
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
	// ZIP64 locator (20 bytes) just before the EOCD → ZIP64 EOCD record.
	loc := i - 20
	if loc < 0 || !bytes.Equal(data[loc:loc+4], []byte("PK\x06\x07")) {
		return n, true
	}
	off := binary.LittleEndian.Uint64(data[loc+8:])
	limit := uint64(max(len(data)-56, 0)) //nolint:gosec // non-negative
	if len(data) < 56 || off > limit || !bytes.Equal(data[off:off+4], []byte("PK\x06\x06")) {
		return n, true
	}
	return binary.LittleEndian.Uint64(data[off+32:]), true
}

// pkgFiles indexes the parts by lower-cased name (OPC part names are
// case-insensitive) and tracks the decompression budget.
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

// budgetReader charges every byte read to the package budget.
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

// open opens a part for reading (charged to the budget).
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

// scanXMLParts rejects any XML part that declares a DTD or an entity
// (ErrUnsafe) and any XML part that cannot be decompressed (ErrInvalid). It
// is a byte scan (case-insensitive), independent of XML well-formedness, so
// unknown or malformed parts are still checked and still accepted when clean.
func (p *pkgFiles) scanXMLParts(ctx context.Context) error {
	buf := make([]byte, 32<<10)
	const keep = 8 // len("<!doctype") - 1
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
