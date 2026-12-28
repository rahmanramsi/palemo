package docx

import (
	"archive/zip"
	"context"
	"errors"
	"io"
	"strings"
)

const (
	MaxConversionXML    = 64 << 20
	maxConversionReads  = 160 << 20
	MaxTagBytes         = 1 << 20
	conversionTagWindow = 32 << 10
)

var (
	ErrTooLarge = errors.New("docx: the document is too large to convert")
	ErrTooDeep  = errors.New("docx: nesting limit reached")
	errLongTag  = errors.New("docx: an XML tag is too long")
)

func Check(ctx context.Context, data []byte) (mediaType string, err error) {
	files, err := openForConversion(ctx, data)
	if err != nil {
		return "", err
	}
	_, mediaType = files.mainPart(ctx)
	return mediaType, ctx.Err()
}

func openForConversion(ctx context.Context, data []byte) (*pkgFiles, error) {
	files, err := openDirectory(data)
	if err != nil {
		return nil, err
	}
	if files.xmlBytes() > MaxConversionXML {
		return nil, ErrTooLarge
	}
	if err := files.scanXMLParts(ctx); err != nil {
		return nil, err
	}
	files.budget = maxExtractBytes
	return files, nil
}

func (p *pkgFiles) xmlBytes() uint64 {
	var total uint64
	for _, f := range p.order {
		if isXMLPart(f.Name) {
			total += f.UncompressedSize64
		}
	}
	return total
}

type countedReader struct {
	r    io.Reader
	left *int64
}

func (c *countedReader) Read(b []byte) (int, error) {
	if *c.left <= 0 {
		return 0, ErrTooLarge
	}
	n, err := c.r.Read(b[:min(int64(len(b)), *c.left)])
	*c.left -= int64(n)
	return n, err
}

func (p *Package) part(name string) (*zip.File, error) {
	f, ok := p.files.files[strings.ToLower(name)]
	if !ok {
		return nil, ErrNoPart
	}
	if f.UncompressedSize64 > MaxConversionXML {
		return nil, ErrTooLarge
	}
	return f, nil
}

type tagGuard struct {
	r      io.Reader
	length int
	quote  byte
	opened bool
}

func (g *tagGuard) Read(b []byte) (int, error) {
	n, err := g.r.Read(b[:min(len(b), conversionTagWindow)])
	for i, c := range b[:n] {
		if g.opened {
			g.opened = false
			if c != '!' && c != '?' {
				g.length = 1
			}
		}
		switch {
		case g.length == 0:
			g.opened = c == '<'
		case g.quote != 0:
			if c == g.quote {
				g.quote = 0
			}
			g.length++
		case c == '>':
			g.length = 0
		default:
			if c == '"' || c == '\'' {
				g.quote = c
			}
			g.length++
		}
		if g.length > MaxTagBytes {
			return i, errLongTag
		}
	}
	return n, err
}
