package docx

import (
	"context"
	"encoding/xml"
	"io"
	"path"
	"strings"
	"unicode"
	"unicode/utf8"
)

const maxDepth = 256

func newDecoder(r io.Reader) *xml.Decoder {
	d := xml.NewDecoder(&tagGuard{r: r})
	d.Strict = true
	return d
}

type tokenReader struct {
	d     *xml.Decoder
	depth int
}

func newTokenReader(r io.Reader) *tokenReader { return &tokenReader{d: newDecoder(r)} }

func (t *tokenReader) Token() (xml.Token, error) {
	tok, err := t.d.Token()
	if err != nil {
		return nil, err
	}
	switch tok.(type) {
	case xml.StartElement:
		t.depth++
		if t.depth > maxDepth {
			return nil, ErrTooDeep
		}
	case xml.EndElement:
		t.depth--
	case xml.Directive:
		return nil, ErrUnsafe
	}
	return tok, nil
}

func (t *tokenReader) Skip() error {
	for depth := 1; depth > 0; {
		tok, err := t.Token()
		if err != nil {
			return err
		}
		switch tok.(type) {
		case xml.StartElement:
			depth++
		case xml.EndElement:
			depth--
		}
	}
	return nil
}

type relationship struct {
	ID         string
	Type       string
	Target     string
	TargetMode string
}

const (
	maxStructuralPart = 8 << 20
	maxRels           = 10_000
	maxOverrides      = 10_000
)

func (p *pkgFiles) openStructural(name string) (*tokenReader, func(), bool) {
	f, ok := p.files[strings.ToLower(name)]
	if !ok || f.UncompressedSize64 > maxStructuralPart {
		return nil, nil, false
	}
	rc, err := p.open(f)
	if err != nil {
		return nil, nil, false
	}
	return newTokenReader(io.LimitReader(rc, maxStructuralPart)), func() { rc.Close() }, true
}

func (p *pkgFiles) readRels(ctx context.Context, name string) []relationship {
	t, done, ok := p.openStructural(name)
	if !ok {
		return nil
	}
	defer done()
	var out []relationship
	for n := 0; len(out) < maxRels; n++ {
		if n%4096 == 0 && ctx.Err() != nil {
			return out
		}
		tok, err := t.Token()
		if err != nil {
			return out
		}
		se, ok := tok.(xml.StartElement)
		if !ok || se.Name.Local != "Relationship" {
			continue
		}
		r := relationship{}
		r.ID, _ = attr(se, "Id")
		r.Type, _ = attr(se, "Type")
		r.Target, _ = attr(se, "Target")
		r.TargetMode, _ = attr(se, "TargetMode")
		out = append(out, r)
	}
	return out
}

func relsName(part string) string {
	dir, base := path.Split(part)
	return dir + "_rels/" + base + ".rels"
}

func resolveTarget(sourceDir, target string) string {
	if strings.HasPrefix(target, "/") {
		return path.Clean(strings.TrimPrefix(target, "/"))
	}
	return strings.TrimPrefix(path.Clean(path.Join(sourceDir, target)), "/")
}

func relTypeIs(t, suffix string) bool { return strings.HasSuffix(t, "/"+suffix) }

func (p *pkgFiles) mainPart(ctx context.Context) (string, string) {
	main := "word/document.xml"
	for _, r := range p.readRels(ctx, "_rels/.rels") {
		if relTypeIs(r.Type, "officeDocument") && !strings.EqualFold(r.TargetMode, "External") {
			main = resolveTarget("", r.Target)
			break
		}
	}
	return main, p.mainMediaType(ctx, main)
}

func (p *pkgFiles) mainMediaType(ctx context.Context, main string) string {
	t, done, ok := p.openStructural("[Content_Types].xml")
	if !ok {
		return ""
	}
	defer done()
	for n, overrides := 0, 0; overrides < maxOverrides; n++ {
		if n%4096 == 0 && ctx.Err() != nil {
			return ""
		}
		tok, err := t.Token()
		if err != nil {
			return ""
		}
		se, ok := tok.(xml.StartElement)
		if !ok || se.Name.Local != "Override" {
			continue
		}
		overrides++
		name, _ := attr(se, "PartName")
		if !strings.EqualFold(strings.TrimPrefix(name, "/"), main) {
			continue
		}
		ct, _ := attr(se, "ContentType")
		switch ct = strings.ToLower(ct); {
		case strings.Contains(ct, "macroenabled"):
			return MediaDocm
		case strings.Contains(ct, "wordprocessingml"):
			return MediaDocx
		}
		return ""
	}
	return ""
}

func SafeHref(raw string) (string, bool) {
	href := strings.TrimSpace(raw)
	if ValidHref(href) {
		return href, true
	}
	return "", false
}

func ValidHref(href string) bool {
	if href == "" || href != strings.TrimSpace(href) || utf8.RuneCountInString(href) > MaxHrefRunes || strings.ContainsFunc(href, unicode.IsControl) {
		return false
	}
	if inside, ok := strings.CutPrefix(href, "/"); ok {
		return !strings.HasPrefix(inside, "/") && !strings.HasPrefix(inside, `\`)
	}
	scheme, rest, ok := strings.Cut(href, ":")
	if !ok {
		return false
	}
	switch strings.ToLower(scheme) {
	case "mailto":
		return rest != ""
	case "http", "https":
		address, ok := strings.CutPrefix(rest, "//")
		if end := strings.IndexAny(address, `/\?#`); end >= 0 {
			address = address[:end]
		}
		return ok && address != "" && !strings.HasPrefix(address, ":") && !strings.Contains(address, "@")
	}
	return false
}

func attr(se xml.StartElement, local string) (string, bool) {
	for _, a := range se.Attr {
		if a.Name.Local == local {
			return a.Value, true
		}
	}
	return "", false
}

func charData(d *tokenReader) (string, error) {
	var b strings.Builder
	depth := 0
	for {
		tok, err := d.Token()
		if err != nil {
			return "", err
		}
		switch t := tok.(type) {
		case xml.CharData:
			if b.Len() < 1<<20 {
				b.Write(t)
			}
		case xml.StartElement:
			depth++
		case xml.EndElement:
			if depth == 0 {
				return b.String(), nil
			}
			depth--
		case xml.Directive:
			return "", ErrUnsafe
		}
	}
}

func FieldHref(instr string) string {
	fs := strings.Fields(instr)
	if len(fs) < 2 || !strings.EqualFold(fs[0], "HYPERLINK") {
		return ""
	}
	for _, f := range fs[1:] {
		if strings.EqualFold(f, `\l`) {
			return ""
		}
	}
	rest := strings.TrimSpace(instr[strings.Index(instr, fs[0])+len(fs[0]):])
	var target string
	if strings.HasPrefix(rest, `"`) {
		if end := strings.Index(rest[1:], `"`); end >= 0 {
			target = rest[1 : 1+end]
		}
	} else {
		target = strings.Fields(rest)[0]
	}
	h, _ := SafeHref(target)
	return h
}

func splitRunes(s string, n int) (string, string) {
	i := 0
	for j := range s {
		if i == n {
			return s[:j], s[j:]
		}
		i++
	}
	return s, ""
}
