package canvasdoc

import (
	"crypto/sha256"
	"encoding/hex"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/palemo/palemo/v2/api/internal/docx"
)

const (
	maxOpenRanges      = 64
	maxAnchorTextBytes = docx.MaxCommentAnchor * 4
)

type Comment struct {
	docx.Comment
	Group string `json:"group_id"`
}

type commentRanges struct {
	groupOf  map[string]string
	open     []string
	groups   []string
	revision int
	placed   map[string]bool
	ranged   map[string]bool
	anchors  map[string]*strings.Builder
	ignored  bool
}

func threadsOf(list []docx.Comment) ([]Comment, *commentRanges) {
	ranges := &commentRanges{groupOf: map[string]string{}, placed: map[string]bool{}, ranged: map[string]bool{}, anchors: map[string]*strings.Builder{}}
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
		if g := r.groupOf[id]; len(r.groups) < maxGroupIDs && !slices.Contains(r.groups, g) {
			r.groups = append(r.groups, g)
		}
	}
}

func (r *commentRanges) mark(n *node) { r.change(n.attr("id"), n.name == "commentRangeStart") }

func (r *commentRanges) change(id string, starts bool) {
	if r.ignored || r.groupOf[id] == "" {
		return
	}
	if starts {
		if len(r.open) < maxOpenRanges && !slices.Contains(r.open, id) {
			r.open = append(r.open, id)
			r.ranged[r.groupOf[id]] = true
			r.refresh()
		}
		return
	}
	if at := slices.Index(r.open, id); at >= 0 {
		r.open = slices.Delete(r.open, at, at+1)
		r.refresh()
	}
}

func (r *commentRanges) touch(groups []string, text string) {
	for _, g := range groups {
		r.placed[g] = true
		b := r.anchors[g]
		if b == nil {
			b = &strings.Builder{}
			r.anchors[g] = b
		}
		if room := maxAnchorTextBytes - b.Len(); room > 0 {
			b.WriteString(text[:min(len(text), room)])
		}
	}
}

func (r *commentRanges) continued() []string {
	var out []string
	for _, g := range r.groups {
		if r.placed[g] {
			out = append(out, g)
		}
	}
	return out
}

func (r *commentRanges) unplaced(list []Comment) int {
	missing := map[string]bool{}
	for _, c := range list {
		if !r.placed[c.Group] {
			missing[c.Group] = true
		}
	}
	return len(missing)
}

func (r *commentRanges) describe(list []Comment) {
	for i := range list {
		b := r.anchors[list[i].Group]
		if b == nil {
			continue
		}
		text := strings.Join(strings.Fields(strings.ToValidUTF8(b.String(), "")), " ")
		if text != "" {
			text = truncate(text, docx.MaxCommentAnchor)
			list[i].Anchor = &text
		}
	}
}
