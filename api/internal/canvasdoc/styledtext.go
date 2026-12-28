package canvasdoc

import (
	"slices"
	"strings"
	"unicode"
)

const (
	boldCost   = len(`"bold":true,`)
	italicCost = len(`"italic":true,`)
)

type kept int

const (
	everyStyle kept = iota
	linksOnly
	textOnly
)

type textStyle struct {
	href         string
	bold, italic bool
}

func (s textStyle) only(keep kept) textStyle {
	switch keep {
	case linksOnly:
		return textStyle{href: s.href}
	case textOnly:
		return textStyle{}
	}
	return s
}

type stylePart struct {
	from  int
	style textStyle
}

type styledText struct {
	strings.Builder
	parts []stylePart
}

func (t *styledText) add(text string, style textStyle) {
	if text == "" {
		return
	}
	n := len(t.parts)
	if n > 0 && t.parts[n-1].style != style && t.parts[n-1].style.href == style.href && strings.TrimSpace(text) == "" {
		style = t.parts[n-1].style
	}
	if n == 0 || t.parts[n-1].style != style {
		t.parts = append(t.parts, stylePart{t.Len(), style})
	}
	t.WriteString(text)
}

func (t *styledText) within(from, to int) func(yield func(string, textStyle) bool) {
	return func(yield func(string, textStyle) bool) {
		text := t.String()
		for i, part := range t.parts {
			end := len(text)
			if i+1 < len(t.parts) {
				end = t.parts[i+1].from
			}
			if start, end := max(part.from, from), min(end, to); start < end && !yield(text[start:end], part.style) {
				return
			}
		}
	}
}

func (t *styledText) append(other *styledText, from, to int) {
	for text, style := range other.within(from, to) {
		t.add(text, style)
	}
}

func (t *styledText) trimmed() (from, to int) {
	text := t.String()
	from = len(text) - len(strings.TrimLeftFunc(text, unicode.IsSpace))
	return from, from + len(strings.TrimSpace(text))
}

func (t *styledText) styled() bool {
	return slices.ContainsFunc(t.parts, func(p stylePart) bool { return p.style.bold || p.style.italic })
}

func (t *styledText) dropFullBold() {
	if slices.ContainsFunc(t.parts, func(p stylePart) bool { return !p.style.bold }) {
		return
	}
	for i := range t.parts {
		t.parts[i].style.bold = false
	}
}

func (t *styledText) inlines(from, to int, keep kept) ([]Inline, bool) {
	out := make([]Inline, 0, min(len(t.parts), maxInlines))
	var pending string
	var shown textStyle
	flush := func() bool {
		for pending != "" {
			if len(out) == maxInlines {
				return false
			}
			piece := truncate(pending, maxInlineRunes)
			in := Inline{Text: piece, Bold: shown.bold, Italic: shown.italic}
			if shown.href != "" {
				in.Href = new(shown.href)
			}
			out, pending = append(out, in), pending[len(piece):]
		}
		return true
	}
	at := from
	for text, style := range t.within(from, to) {
		if style = style.only(keep); style != shown {
			if !flush() {
				return out, true
			}
			shown = style
		}
		at += len(text)
		pending = t.String()[at-len(text)-len(pending) : at]
	}
	return out, !flush()
}

func inlinesCost(inlines []Inline) int {
	cost := 0
	for _, in := range inlines {
		cost += len(in.Text) + inlineCost
		if in.Href != nil {
			cost += len(*in.Href)
		}
		if in.Bold {
			cost += boldCost
		}
		if in.Italic {
			cost += italicCost
		}
	}
	return cost
}
