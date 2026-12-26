package canvasdoc

import (
	"context"
	"encoding/json/v2"
	"errors"
	"fmt"
	"math"
	"strings"
)

const (
	maxFontPixels = 2184
	maxLinePixels = 2112
	maxSpacing    = 264
)

type sizeCounter struct{ left int }

func (c *sizeCounter) Write(p []byte) (int, error) {
	if c.left -= len(p); c.left < 0 {
		return 0, ErrTooComplex
	}
	return len(p), nil
}

func Encode(doc Document) ([]byte, error) {
	raw, err := json.Marshal(doc, json.Deterministic(true))
	if err != nil {
		return nil, fmt.Errorf("%w: %w", ErrRejected, err)
	}
	if len(raw) > MaxJSONBytes {
		return nil, ErrTooComplex
	}
	return raw, nil
}

func conform(ctx context.Context, out Imported) (Imported, error) {
	doc := &out.Document
	side := max(cmpOr(doc.Options.Width, a4Width), cmpOr(doc.Options.Height, a4Height))
	t := &tidier{ctx: ctx, maxIndent: round(side/indentUnit - 1)}
	d := &doc.Data
	for _, list := range [][]Element{d.Main, d.Header, d.HeaderFirst, d.HeaderEven, d.Footer, d.FooterFirst, d.FooterEven} {
		t.list(list)
	}
	for _, notes := range []map[string][]Element{d.Footnotes, d.Endnotes} {
		for _, list := range notes {
			t.list(list)
		}
	}
	if err := ctx.Err(); err != nil {
		return Imported{}, err
	}
	doc.Options.DefaultFont = tidyFont(doc.Options.DefaultFont)
	doc.Options.DefaultSize = clamp(doc.Options.DefaultSize, 1, maxFontPixels)
	v := newValidator()
	if err := v.document(*doc); err != nil {
		return Imported{}, fmt.Errorf("%w: %w", ErrTooComplex, err)
	}
	if err := json.MarshalWrite(&sizeCounter{MaxJSONBytes}, doc); err != nil {
		if errors.Is(err, ErrTooComplex) {
			return Imported{}, ErrTooComplex
		}
		return Imported{}, fmt.Errorf("%w: %w", ErrTooComplex, err)
	}
	return out, nil
}

type tidier struct {
	ctx       context.Context
	maxIndent float64
	seen      int
}

func clamp(v, low, high float64) float64 { return min(max(v, low), high) }

func tidyFont(name string) string {
	name, _, _ = strings.Cut(strings.TrimPrefix(strings.TrimSpace(name), "@"), ";")
	if !validFont(name) {
		return ""
	}
	return name
}

func (t *tidier) list(list []Element) {
	for i := range list {
		if t.seen++; t.seen%1024 == 0 && t.ctx.Err() != nil {
			return
		}
		e := &list[i]
		e.Font = tidyFont(e.Font)
		if e.Size != 0 {
			e.Size = clamp(e.Size, 1, maxFontPixels)
		}
		t.paragraph(&e.Paragraph)
		t.list(e.ValueList)
		for r := range e.TrList {
			for c := range e.TrList[r].TdList {
				t.list(e.TrList[r].TdList[c].Value)
			}
		}
	}
}

func (t *tidier) paragraph(p *Paragraph) {
	p.ExactLineHeight, p.MinLineHeight = clamp(p.ExactLineHeight, 0, maxLinePixels), clamp(p.MinLineHeight, 0, maxLinePixels)
	p.SpaceBefore, p.SpaceAfter = clamp(p.SpaceBefore, 0, maxSpacing), clamp(p.SpaceAfter, 0, maxSpacing)
	p.Indent = clamp(p.Indent, 0, t.maxIndent)
	p.RightIndent = clamp(p.RightIndent, 0, t.maxIndent-p.Indent)
	p.FirstLineIndent = clamp(p.FirstLineIndent, -p.Indent, t.maxIndent-p.Indent)
	if p.RowMargin != nil && *p.RowMargin > maxLinePixels/spacingUnit {
		p.RowMargin = new(math.Trunc(maxLinePixels / spacingUnit))
	}
	if p.ParagraphBorder != nil && p.ParagraphBorder.empty() {
		p.ParagraphBorder = nil
	}
}
