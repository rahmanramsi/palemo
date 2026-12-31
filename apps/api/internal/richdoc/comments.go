package richdoc

import (
	"crypto/sha256"
	"encoding/hex"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/palemo/palemo/api/internal/docx"
)

const (
	maxOpenRanges      = 64
	maxAnchorTextBytes = docx.MaxCommentAnchor * 4
)

type Comment struct {
	docx.Comment
	Group string `json:"group_id"`
}

func ScopeGroups(in *Imported, scope func(string) string) {
	for i := range in.Comments {
		in.Comments[i].Group = scope(in.Comments[i].Group)
	}
	scopeMarks(&in.Document.Doc, scope)
}

func scopeMarks(n *Node, scope func(string) string) {
	n.Marks = slices.Clone(n.Marks)
	for i := range n.Marks {
		if n.Marks[i].Type == MarkComment {
			n.Marks[i].Value = scope(n.Marks[i].Value)
		}
	}
	for i := range n.Content {
		scopeMarks(&n.Content[i], scope)
	}
}

type commentRanges struct {
	groupOf  map[string]string
	open     []string
	groups   []string
	revision int
	placed   map[string]bool
}

func threadsOf(list []docx.Comment) ([]Comment, *commentRanges) {
	ranges := &commentRanges{groupOf: map[string]string{}, placed: map[string]bool{}}
	list = uniqueComments(list)
	byID := make(map[string]int, len(list))
	for i, c := range list {
		byID[c.ID] = i
	}
	roots := make([]int, len(list))
	used := map[string]bool{}
	for i := range list {
		roots[i] = threadRoot(list, byID, i)
		if roots[i] == i {
			ranges.groupOf[list[i].ID] = commentGroup(list[i], used)
		}
	}
	out := make([]Comment, 0, len(list))
	for i, c := range list {
		root := list[roots[i]].ID
		c.ParentID = nil
		if roots[i] != i {
			c.ParentID = &root
			ranges.groupOf[c.ID] = ranges.groupOf[root]
		}
		out = append(out, Comment{Comment: c, Group: ranges.groupOf[root]})
	}
	return out, ranges
}

func uniqueComments(list []docx.Comment) []docx.Comment {
	taken := make(map[string]bool, len(list))
	for _, c := range list {
		taken[c.ID] = true
	}
	seen := make(map[string]bool, len(list))
	out := make([]docx.Comment, 0, len(list))
	for _, c := range list {
		if c.ID == "" {
			continue
		}
		id := c.ID
		for n := 2; seen[c.ID] || c.ID != id && taken[c.ID]; n++ {
			c.ID = id + "-" + strconv.Itoa(n)
		}
		seen[c.ID] = true
		out = append(out, c)
	}
	return out
}

func threadRoot(list []docx.Comment, byID map[string]int, start int) int {
	at := start
	for range list {
		if list[at].ParentID == nil {
			return at
		}
		parent, known := byID[*list[at].ParentID]
		if !known {
			return at
		}
		if parent == start {
			return start
		}
		at = parent
	}
	return start
}

func commentGroup(c docx.Comment, used map[string]bool) string {
	date := ""
	if c.Date != nil {
		date = c.Date.UTC().Format(time.RFC3339)
	}
	sum := sha256.Sum256([]byte(c.Author + "\x00" + date + "\x00" + c.Text))
	base := "c" + hex.EncodeToString(sum[:10])
	group := base
	for n := 2; used[group]; n++ {
		group = base + "-" + strconv.Itoa(n)
	}
	used[group] = true
	return group
}

func (r *commentRanges) closeAll() {
	r.open = nil
	r.refresh()
}

func (r *commentRanges) refresh() {
	r.revision++
	r.groups = nil
	for _, id := range r.open {
		if g := r.groupOf[id]; !slices.Contains(r.groups, g) {
			r.groups = append(r.groups, g)
		}
	}
}

func (r *commentRanges) mark(n *node) { r.change(n.attr("id"), n.name == "commentRangeStart") }

func (r *commentRanges) change(id string, starts bool) {
	if r.groupOf[id] == "" {
		return
	}
	at := slices.Index(r.open, id)
	switch {
	case starts && at < 0 && len(r.open) < maxOpenRanges:
		r.open = append(r.open, id)
	case !starts && at >= 0:
		r.open = slices.Delete(r.open, at, at+1)
	default:
		return
	}
	r.refresh()
}

type anchorText struct {
	strings.Builder
	line int
}

type anchorReader struct {
	text  map[string]*anchorText
	line  int
	nodes int
	runes int
}

func (a *anchorReader) read(n *Node) {
	a.nodes++
	a.runes += utf8.RuneCountInString(n.Text)
	for _, m := range n.Marks {
		if m.Type != MarkComment {
			continue
		}
		b := a.text[m.Value]
		if b == nil {
			b = &anchorText{line: a.line}
			a.text[m.Value] = b
		}
		if b.line != a.line {
			b.line = a.line
			b.WriteByte(' ')
		}
		if room := maxAnchorTextBytes - b.Len(); room > 0 {
			b.WriteString(n.Text[:min(len(n.Text), room)])
		}
	}
	if n.Type != TypeText {
		a.line++
	}
	for i := range n.Content {
		a.read(&n.Content[i])
	}
}

func (a *anchorReader) describe(list []Comment) (unplaced int) {
	missing := map[string]bool{}
	for i := range list {
		b := a.text[list[i].Group]
		if b == nil {
			missing[list[i].Group] = true
			continue
		}
		if text := strings.Join(strings.Fields(strings.ToValidUTF8(b.String(), "")), " "); text != "" {
			text = truncate(text, docx.MaxCommentAnchor)
			list[i].Anchor = &text
		}
	}
	return len(missing)
}
