package richdoc

import (
	"cmp"
	"slices"
	"strings"
	"unicode/utf8"
)

const (
	MaxPassageRunes  = 1000
	MaxContextRunes  = 64
	MaxPassageNth    = 1_000_000
	enoughContext    = 8
	mostPlacesToTry  = 10_000
	betweenTextBlock = "\n"
)

type Passage struct {
	Exact  string `json:"exact"`
	Prefix string `json:"prefix"`
	Suffix string `json:"suffix"`
	Nth    int    `json:"nth"`
}

type PlacedPassage struct {
	Group   string
	Passage Passage
}

type textRange struct {
	from, to int
	group    string
}

func isTextBlock(t NodeType) bool {
	return t == TypeParagraph || t == TypeHeading || t == TypeCodeBlock
}

type textWalk struct {
	at      int
	started bool
}

func (w *textWalk) enter(n *Node) bool {
	if !isTextBlock(n.Type) || len(n.Content) == 0 {
		return false
	}
	between := w.started
	if between {
		w.at += len(betweenTextBlock)
	}
	w.started = true
	return between
}

func inlineText(n *Node) string {
	switch n.Type {
	case TypeText:
		return n.Text
	case TypeHardBreak:
		return "\n"
	}
	return ""
}

func PassageText(d Document) string {
	var out strings.Builder
	var walk textWalk
	var read func(n *Node)
	read = func(n *Node) {
		if walk.enter(n) {
			out.WriteString(betweenTextBlock)
		}
		out.WriteString(inlineText(n))
		for i := range n.Content {
			read(&n.Content[i])
		}
	}
	read(&d.Doc)
	return out.String()
}

func (p Passage) IsIn(text string) bool {
	_, seen := p.nthPlace(text)
	return seen == p.Nth+1
}

func (p Passage) nthPlace(text string) (at, seen int) {
	whole := p.Prefix + p.Exact + p.Suffix
	if p.Exact == "" {
		return 0, 0
	}
	for next := 0; seen <= p.Nth; seen++ {
		found := strings.Index(text[next:], whole)
		if found < 0 {
			break
		}
		at = next + found + len(p.Prefix)
		next += found + 1
	}
	return at, seen
}

func (p Passage) find(text string) (from int, ok bool) {
	if at, seen := p.nthPlace(text); seen > 0 {
		return at, true
	}
	if p.Exact == "" {
		return 0, false
	}
	best, need := -1, min(enoughContext, utf8.RuneCountInString(p.Prefix)+utf8.RuneCountInString(p.Suffix))
	next := 0
	for range mostPlacesToTry {
		found := strings.Index(text[next:], p.Exact)
		if found < 0 {
			break
		}
		at := next + found
		if score := sameEnd(text[:at], p.Prefix) + sameStart(text[at+len(p.Exact):], p.Suffix); score >= need && score > best {
			best, from = score, at
		}
		next = at + 1
	}
	return from, best >= 0
}

func sameEnd(a, b string) int {
	n := 0
	for a != "" && b != "" {
		x, size := utf8.DecodeLastRuneInString(a)
		y, other := utf8.DecodeLastRuneInString(b)
		if x != y {
			break
		}
		a, b = a[:len(a)-size], b[:len(b)-other]
		n++
	}
	return n
}

func sameStart(a, b string) int {
	n := 0
	for a != "" && b != "" {
		x, size := utf8.DecodeRuneInString(a)
		y, other := utf8.DecodeRuneInString(b)
		if x != y {
			break
		}
		a, b = a[size:], b[other:]
		n++
	}
	return n
}

func PlacePassages(d Document, list []PlacedPassage) (Document, []string) {
	if len(list) == 0 {
		return d, nil
	}
	text := PassageText(d)
	ranges := make([]textRange, 0, len(list))
	groups := make([]string, 0, len(list))
	for _, p := range list {
		if from, ok := p.Passage.find(text); ok {
			ranges = append(ranges, textRange{from: from, to: from + len(p.Passage.Exact), group: p.Group})
			groups = append(groups, p.Group)
		}
	}
	if len(ranges) == 0 {
		return d, nil
	}
	slices.SortStableFunc(ranges, func(a, b textRange) int { return cmp.Compare(a.from, b.from) })
	walk := &textWalk{}
	d.Doc = withRanges(d.Doc, walk, ranges)
	return d, groups
}

func withRanges(n Node, walk *textWalk, ranges []textRange) Node {
	walk.enter(&n)
	content := make([]Node, 0, len(n.Content))
	for _, child := range n.Content {
		text := inlineText(&child)
		switch {
		case text == "":
			content = append(content, withRanges(child, walk, ranges))
		case n.Type == TypeCodeBlock || child.Type != TypeText:
			content = append(content, child)
			walk.at += len(text)
		default:
			content = append(content, cutText(child, walk.at, ranges)...)
			walk.at += len(text)
		}
	}
	if len(content) > 0 {
		n.Content = content
	}
	return n
}

func cutText(n Node, start int, ranges []textRange) []Node {
	end := start + len(n.Text)
	cuts := []int{start, end}
	touching := make([]textRange, 0, len(ranges))
	for _, r := range ranges {
		if r.from < end && r.to > start {
			touching = append(touching, r)
			cuts = append(cuts, max(r.from, start), min(r.to, end))
		}
	}
	if len(touching) == 0 {
		return []Node{n}
	}
	slices.Sort(cuts)
	cuts = slices.Compact(cuts)
	out := make([]Node, 0, len(cuts)-1)
	for i := 1; i < len(cuts); i++ {
		piece := n
		piece.Text, piece.Marks = n.Text[cuts[i-1]-start:cuts[i]-start], slices.Clone(n.Marks)
		for _, r := range touching {
			mark := Mark{Type: MarkComment, Value: r.group}
			if r.from <= cuts[i-1] && r.to >= cuts[i] && !slices.Contains(piece.Marks, mark) {
				piece.Marks = append(piece.Marks, mark)
			}
		}
		out = append(out, piece)
	}
	return out
}
