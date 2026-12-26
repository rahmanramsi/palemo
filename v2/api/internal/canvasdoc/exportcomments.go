package canvasdoc

import (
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
	owner   map[string]string
}

func newCommentWriter(list []Comment) *commentWriter {
	w := &commentWriter{list: list, roots: make([]int, len(list)), threads: map[string][]int{}, owner: map[string]string{}}
	byID := map[string]int{}
	for i, c := range list {
		if _, taken := byID[c.ID]; !taken {
			byID[c.ID] = i
		}
	}
	for i, c := range list {
		w.roots[i] = i
		for hops := 0; hops < maxDepth && c.ParentID != nil; hops++ {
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

func (c *commentWriter) known(group, part string) bool {
	return len(c.threads[group]) > 0 && (c.owner[group] == "" || c.owner[group] == part)
}

func (c *commentWriter) unplaced() int {
	n := 0
	for i, root := range c.roots {
		if root == i && c.owner[c.list[i].Group] == "" {
			n++
		}
	}
	return n
}

type insertion struct {
	at   int
	text string
}

func (w *partWriter) openGroups(groups []string) {
	comments := w.x.comments
	for _, g := range groups {
		if !w.commentable || !comments.known(g, w.name) {
			continue
		}
		if comments.owner[g] == "" {
			comments.owner[g] = w.name
			w.started = append(w.started, g)
			for _, i := range comments.threads[g] {
				fmt.Fprintf(&w.out, `<w:commentRangeStart w:id="%d"/>`, i)
			}
		}
	}
}

func (w *partWriter) reachGroups(groups []string) {
	for _, g := range groups {
		if w.commentable && w.x.comments.owner[g] == w.name {
			w.reached[g] = w.out.Len()
		}
	}
}

func commentMark(i int) string {
	return fmt.Sprintf(`<w:r><w:commentReference w:id="%d"/></w:r>`, i)
}

func (w *partWriter) finish() string {
	w.closeParagraph()
	w.x.written += w.out.Len()
	comments := w.x.comments
	var inserts []insertion
	for _, g := range w.started {
		var ends strings.Builder
		for _, i := range comments.threads[g] {
			fmt.Fprintf(&ends, `<w:commentRangeEnd w:id="%d"/>`, i)
		}
		for _, i := range comments.threads[g] {
			ends.WriteString(commentMark(i))
		}
		inserts = append(inserts, insertion{w.reached[g], ends.String()})
	}
	if w.name == "document" {
		var orphans strings.Builder
		for i, root := range comments.roots {
			if comments.owner[comments.list[root].Group] == "" {
				orphans.WriteString(commentMark(i))
			}
		}
		if w.firstParagraph == 0 && orphans.Len() > 0 {
			w.startParagraph(&Element{})
			w.closeParagraph()
		}
		inserts = append(inserts, insertion{w.firstParagraph, orphans.String()})
	}
	slices.SortStableFunc(inserts, func(a, b insertion) int { return a.at - b.at })
	written := w.out.String()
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

func (x *exporter) commentParts(main *partWriter) {
	if len(x.comments.list) == 0 {
		return
	}
	var texts, extended strings.Builder
	for i, c := range x.comments.list {
		date := ""
		if c.Date != nil && c.Date.Year() >= 1 && c.Date.Year() <= 9999 {
			date = ` w:date="` + c.Date.UTC().Format(time.RFC3339) + `"`
		}
		fmt.Fprintf(&texts, `<w:comment w:id="%d" w:author="%s"%s>`, i, escape(c.Author), date)
		lines := strings.Split(c.Text, "\n")
		for n, line := range lines {
			id := ""
			if n == len(lines)-1 {
				id = ` w14:paraId="` + paragraphID(i) + `"`
			}
			fmt.Fprintf(&texts, `<w:p%s><w:r><w:t xml:space="preserve">%s</w:t></w:r></w:p>`, id, escape(line))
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
	x.files["word/comments.xml"] = []byte(xmlHeader + "<w:comments" + wordNamespaces + commentNamespaces + ">" + texts.String() + "</w:comments>")
	x.files["word/commentsExtended.xml"] = []byte(xmlHeader + "<w15:commentsEx" + extendedNamespace + ">" + extended.String() + "</w15:commentsEx>")
	x.overrides["/word/comments.xml"] = wordContentBase + "comments+xml"
	x.overrides["/word/commentsExtended.xml"] = wordContentBase + "commentsExtended+xml"
	main.relate("comments", "comments.xml", false)
	main.relateType(extendedRelationship, "commentsExtended.xml", false)
}
