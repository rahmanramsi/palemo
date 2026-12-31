package docx

import (
	"archive/zip"
	"bytes"
	"context"
	"errors"
	"io"
	"path"
	"strings"
)

type Package struct {
	files   *pkgFiles
	main    string
	xmlLeft int64
}

type Relationship struct {
	Type     string
	Target   string
	External bool
}

func OpenPackage(ctx context.Context, data []byte) (*Package, error) {
	files, err := openForConversion(ctx, data)
	if err != nil {
		return nil, err
	}
	main, _ := files.mainPart(ctx)
	if _, ok := files.files[strings.ToLower(main)]; !ok {
		return nil, ErrInvalid
	}
	return &Package{files: files, main: main, xmlLeft: maxConversionReads}, nil
}

func openDirectory(data []byte) (*pkgFiles, error) {
	if len(data) == 0 {
		return nil, ErrInvalid
	}
	if n, ok := entryCount(data); ok && n > MaxEntries {
		return nil, ErrUnsafe
	}
	zr, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil && !errors.Is(err, zip.ErrInsecurePath) {
		return nil, ErrInvalid
	}
	if len(zr.File) > MaxEntries {
		return nil, ErrUnsafe
	}
	var total uint64
	for _, f := range zr.File {
		total += f.UncompressedSize64
		if f.UncompressedSize64 > MaxUncompressed || total > MaxUncompressed {
			return nil, ErrUnsafe
		}
	}
	return newPackage(zr), nil
}

func (p *Package) MainPart() string { return p.main }

var ErrNoPart = errors.New("docx: part not found")

func (p *Package) Comments(ctx context.Context) []Comment {
	comments, extended := "", ""
	for _, r := range p.files.readRels(ctx, relsName(p.main)) {
		if strings.EqualFold(r.TargetMode, "External") {
			continue
		}
		switch {
		case relTypeIs(r.Type, "comments"):
			comments = resolveTarget(path.Dir(p.main), r.Target)
		case relTypeIs(r.Type, "commentsExtended"):
			extended = resolveTarget(path.Dir(p.main), r.Target)
		}
	}
	if comments == "" {
		return nil
	}
	return resolveComments(p.files.parseComments(ctx, comments), p.files.parseCommentsExtended(ctx, extended))
}

func (p *Package) Relationships(ctx context.Context, part string) map[string]Relationship {
	out := map[string]Relationship{}
	dir := path.Dir(part)
	for _, r := range p.files.readRels(ctx, relsName(part)) {
		rel := Relationship{Type: path.Base(r.Type), Target: r.Target, External: strings.EqualFold(r.TargetMode, "External")}
		if !rel.External {
			rel.Target = resolveTarget(dir, r.Target)
		}
		out[r.ID] = rel
	}
	return out
}

type Tokens struct {
	*tokenReader
	close func()
}

func (t *Tokens) Close() { t.close() }

func (p *Package) Tokens(part string) (*Tokens, error) {
	f, err := p.part(part)
	if err != nil {
		return nil, err
	}
	rc, err := p.files.open(f)
	if err != nil {
		return nil, ErrInvalid
	}
	return &Tokens{tokenReader: newTokenReader(&countedReader{r: rc, left: &p.xmlLeft}), close: func() { rc.Close() }}, nil
}

func (p *Package) Picture(ctx context.Context, part string) ([]byte, string, error) {
	f, ok := p.files.files[strings.ToLower(part)]
	if !ok || f.UncompressedSize64 == 0 || f.UncompressedSize64 > MaxMediaBytes {
		return nil, "", ErrMediaNotFound
	}
	if err := ctx.Err(); err != nil {
		return nil, "", err
	}
	rc, err := p.files.open(f)
	if err != nil {
		return nil, "", ErrMediaNotFound
	}
	defer rc.Close()
	data, err := io.ReadAll(io.LimitReader(rc, MaxMediaBytes+1))
	if errors.Is(err, ErrUnsafe) {
		return nil, "", err
	}
	if err != nil || len(data) > MaxMediaBytes {
		return nil, "", ErrMediaNotFound
	}
	kind := SniffImage(data[:min(len(data), 512)])
	if kind == "" {
		return nil, "", ErrMediaNotFound
	}
	return data, kind, nil
}
