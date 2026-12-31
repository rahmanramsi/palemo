package richdoc

import (
	"encoding/xml"
	"fmt"
	"slices"
	"strings"
	"time"
)

const (
	extendedRelationship = "http://schemas.microsoft.com/office/2011/relationships/commentsExtended"
	commentNamespaces    = ` xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"` +
		` xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml" mc:Ignorable="w14"`
	extendedNamespace = ` xmlns:w15="http://schemas.microsoft.com/office/word/2012/wordml"`
)

type commentWriter struct {
	list    []Comment
	roots   []int
	threads map[string][]int
	opened  map[string]bool
	reached map[string]int
	order   []string
}

func newCommentWriter(list []Comment) *commentWriter {
	w := &commentWriter{list: list, roots: make([]int, len(list)), threads: map[string][]int{}, opened: map[string]bool{}, reached: map[string]int{}}
	byID := map[string]int{}
	for i, c := range list {
		if _, taken := byID[c.ID]; !taken {
			byID[c.ID] = i
		}
	}
	for i, c := range list {
		w.roots[i] = i
		for hops := 0; hops < MaxDepth && c.ParentID != nil; hops++ {
			parent, ok := byID[*c.ParentID]
			if !ok || parent == i {
				break
			}
			w.roots[i], c = parent, list[parent]
		}
	}
	for i := range list {
		if w.roots[w.roots[i]] != w.roots[i] {
			w.roots[i] = i
		}
	}
	for i := range list {
		group := list[w.roots[i]].Group
		if group == "" {
			continue
		}
		if w.roots[i] == i {
			w.threads[group] = append([]int{i}, w.threads[group]...)
		} else {
			w.threads[group] = append(w.threads[group], i)
		}
	}
	return w
}

func (c *commentWriter) unplaced() int {
	n := 0
	for i, root := range c.roots {
		if root == i && !c.opened[c.list[i].Group] {
			n++
		}
	}
	return n
}

type insertion struct {
	at   int
	text string
}

func commentsOf(marks []Mark) []string {
	var out []string
	for _, m := range marks {
		if m.Type == MarkComment {
			out = append(out, m.Value)
		}
	}
	return out
}

func (x *exporter) openGroups(groups []string) {
	for _, g := range groups {
		if len(x.comments.threads[g]) == 0 || x.comments.opened[g] {
			continue
		}
		x.comments.opened[g] = true
		x.comments.order = append(x.comments.order, g)
		for _, i := range x.comments.threads[g] {
			fmt.Fprintf(&x.out, `<w:commentRangeStart w:id="%d"/>`, i)
		}
	}
}

func (x *exporter) reachGroups(groups []string) {
	for _, g := range groups {
		if x.comments.opened[g] {
			x.comments.reached[g] = x.out.Len()
		}
	}
}

func commentMark(i int) string {
	return fmt.Sprintf(`<w:r><w:commentReference w:id="%d"/></w:r>`, i)
}

func (x *exporter) body() string {
	comments := x.comments
	var inserts []insertion
	for _, g := range comments.order {
		var ends strings.Builder
		for _, i := range comments.threads[g] {
			fmt.Fprintf(&ends, `<w:commentRangeEnd w:id="%d"/>`, i)
		}
		for _, i := range comments.threads[g] {
			ends.WriteString(commentMark(i))
		}
		inserts = append(inserts, insertion{comments.reached[g], ends.String()})
	}
	var orphans strings.Builder
	for i, root := range comments.roots {
		if !comments.opened[comments.list[root].Group] {
			orphans.WriteString(commentMark(i))
		}
	}
	inserts = append(inserts, insertion{x.firstParagraph, orphans.String()})
	slices.SortStableFunc(inserts, func(a, b insertion) int { return a.at - b.at })
	written := x.out.String()
	var out strings.Builder
	from := 0
	for _, in := range inserts {
		out.WriteString(written[from:in.at])
		out.WriteString(in.text)
		from = in.at
	}
	out.WriteString(written[from:])
	return out.String()
}

func paragraphID(i int) string { return fmt.Sprintf("%08X", i+1) }

func (x *exporter) commentParts() {
	if len(x.comments.list) == 0 {
		return
	}
	var texts, extended strings.Builder
	for i, c := range x.comments.list {
		date := ""
		if c.Date != nil && c.Date.Year() >= 1 && c.Date.Year() <= 9999 {
			date = ` w:date="` + c.Date.UTC().Format(time.RFC3339) + `"`
		}
		fmt.Fprintf(&texts, `<w:comment w:id="%d" w:author="%s"%s>`, i, escape(plainText(c.Author)), date)
		lines := strings.Split(c.Text, "\n")
		for n, line := range lines {
			id := ""
			if n == len(lines)-1 {
				id = ` w14:paraId="` + paragraphID(i) + `"`
			}
			fmt.Fprintf(&texts, `<w:p%s><w:r><w:t xml:space="preserve">%s</w:t></w:r></w:p>`, id, escape(plainText(line)))
		}
		texts.WriteString(`</w:comment>`)
		parent, done := "", 0
		if root := x.comments.roots[i]; root != i {
			parent = ` w15:paraIdParent="` + paragraphID(root) + `"`
		}
		if c.Resolved {
			done = 1
		}
		fmt.Fprintf(&extended, `<w15:commentEx w15:paraId="%s"%s w15:done="%d"/>`, paragraphID(i), parent, done)
	}
	x.files["word/comments.xml"] = []byte(xml.Header + "<w:comments" + wordNamespaces + commentNamespaces + ">" + texts.String() + "</w:comments>")
	x.files["word/commentsExtended.xml"] = []byte(xml.Header + "<w15:commentsEx" + extendedNamespace + ">" + extended.String() + "</w15:commentsEx>")
	x.overrides["/word/comments.xml"] = wordContentBase + "comments+xml"
	x.overrides["/word/commentsExtended.xml"] = wordContentBase + "commentsExtended+xml"
	x.relate(relationshipBase+"comments", "comments.xml", false)
	x.relate(extendedRelationship, "commentsExtended.xml", false)
}
