package docx

import (
	"context"
	"encoding/xml"
	"errors"
	"io"
	"strings"
	"time"
	"unicode/utf8"
)

const (
	MaxComments        = 500
	MaxCommentRunes    = 500
	MaxCommentAuthor   = 100
	MaxCommentAnchor   = 160
	maxCommentTokens   = 2_000_000
	maxCommentRawBytes = 8 << 10
	maxOpenAnchors     = 64
)

type Comment struct {
	ID       string     `json:"id"`
	ParentID *string    `json:"parent_id"`
	Author   string     `json:"author"`
	Date     *time.Time `json:"created_at"`
	Text     string     `json:"text"`
	Resolved bool       `json:"resolved"`
	Anchor   *string    `json:"anchor_text"`
}

func OpenComments(cs []Comment) int {
	n := 0
	for _, c := range cs {
		if c.ParentID == nil && !c.Resolved {
			n++
		}
	}
	return n
}

type rawComment struct {
	Comment
	paraIDs []string
}

func truncateRunes(s string, n int) string {
	s = strings.TrimSpace(s)
	if utf8.RuneCountInString(s) <= n {
		return s
	}
	part, _ := splitRunes(s, n-1)
	return strings.TrimSpace(part) + "…"
}

func cleanText(s string) string {
	s = strings.ToValidUTF8(strings.ReplaceAll(s, "\x00", ""), "")
	return strings.Join(strings.Fields(s), " ")
}

func (p *pkgFiles) parseComments(ctx context.Context, name string) []rawComment {
	t, done, ok := p.openStructural(name)
	if !ok {
		return nil
	}
	defer done()
	var out []rawComment
	var cur *rawComment
	var text strings.Builder
	paraStarted := false
	for n := 0; ; n++ {
		if n > maxCommentTokens {
			return nil
		}
		if n%4096 == 0 && ctx.Err() != nil {
			return nil
		}
		tok, err := t.Token()
		if err != nil {
			if cur != nil || !errors.Is(err, io.EOF) {
				return nil
			}
			return out
		}
		switch e := tok.(type) {
		case xml.StartElement:
			switch e.Name.Local {
			case "comment":
				if cur != nil {
					return nil
				}
				if len(out) >= MaxComments {
					return out
				}
				id, _ := attr(e, "id")
				author, _ := attr(e, "author")
				c := rawComment{Comment: Comment{ID: truncateRunes(cleanText(id), 32), Author: truncateRunes(cleanText(author), MaxCommentAuthor)}}
				if d, ok := attr(e, "date"); ok {
					if tm, err := time.Parse(time.RFC3339, strings.TrimSpace(d)); err == nil {
						tm = tm.UTC()
						c.Date = &tm
					}
				}
				cur = &c
				text.Reset()
				paraStarted = false
			case "p":
				if cur == nil {
					continue
				}
				if pid, ok := attr(e, "paraId"); ok && len(cur.paraIDs) < 64 {
					cur.paraIDs = append(cur.paraIDs, strings.ToUpper(strings.TrimSpace(pid)))
				}
				if paraStarted && text.Len() < maxCommentRawBytes {
					text.WriteString("\n")
				}
				paraStarted = true
			case "t":
				if cur == nil {
					continue
				}
				s, err := charData(t)
				if err != nil {
					return nil
				}
				if room := maxCommentRawBytes - text.Len(); room > 0 {
					if len(s) > room {
						s = s[:room]
					}
					text.WriteString(s)
				}
			case "delText", "rPr", "pPr", "instrText":
				if err := t.Skip(); err != nil {
					return nil
				}
			}
		case xml.EndElement:
			if e.Name.Local == "comment" && cur != nil {
				cur.Text = truncateRunes(cleanText(text.String()), MaxCommentRunes)
				out = append(out, *cur)
				cur = nil
			}
		}
	}
}

type commentEx struct {
	done   bool
	parent string
}

func (p *pkgFiles) parseCommentsExtended(ctx context.Context, name string) map[string]commentEx {
	out := map[string]commentEx{}
	if name == "" {
		return out
	}
	t, done, ok := p.openStructural(name)
	if !ok {
		return out
	}
	defer done()
	for n := 0; len(out) < MaxComments*64; n++ {
		if n > maxCommentTokens || (n%4096 == 0 && ctx.Err() != nil) {
			return map[string]commentEx{}
		}
		tok, err := t.Token()
		if err != nil {
			if !errors.Is(err, io.EOF) {
				return map[string]commentEx{}
			}
			return out
		}
		se, ok := tok.(xml.StartElement)
		if !ok || se.Name.Local != "commentEx" {
			continue
		}
		pid, _ := attr(se, "paraId")
		pid = strings.ToUpper(strings.TrimSpace(pid))
		if pid == "" {
			continue
		}
		d, _ := attr(se, "done")
		parent, _ := attr(se, "paraIdParent")
		out[pid] = commentEx{done: d == "1" || strings.EqualFold(d, "true"), parent: strings.ToUpper(strings.TrimSpace(parent))}
	}
	return out
}

func resolveComments(raw []rawComment, ext map[string]commentEx, anchors map[string]string) []Comment {
	byPara := map[string]int{}
	for i, c := range raw {
		for _, pid := range c.paraIDs {
			byPara[pid] = i
		}
	}
	parentOf := make([]int, len(raw))
	for i, c := range raw {
		parentOf[i] = -1
		if len(c.paraIDs) == 0 {
			continue
		}
		e, ok := ext[c.paraIDs[len(c.paraIDs)-1]]
		if !ok {
			continue
		}
		raw[i].Resolved = e.done
		if e.parent != "" {
			if j, ok := byPara[e.parent]; ok && j != i {
				parentOf[i] = j
			}
		}
	}
	out := make([]Comment, 0, len(raw))
	for i := range raw {
		c := raw[i].Comment
		root := i
		for hops := 0; parentOf[root] >= 0 && hops < 8; hops++ {
			root = parentOf[root]
		}
		if parentOf[root] >= 0 {
			root = i
		}
		if root != i {
			pid := raw[root].ID
			c.ParentID = &pid
			c.Resolved = c.Resolved || raw[root].Resolved
		}
		if a, ok := anchors[c.ID]; ok {
			if s := truncateRunes(cleanText(a), MaxCommentAnchor); s != "" {
				c.Anchor = &s
			}
		}
		out = append(out, c)
	}
	return out
}

type anchorSet struct {
	open map[string]*strings.Builder
	done map[string]string
}

func newAnchorSet() *anchorSet {
	return &anchorSet{open: map[string]*strings.Builder{}, done: map[string]string{}}
}

func (a *anchorSet) start(id string) {
	if a == nil || id == "" || len(a.open) >= maxOpenAnchors || len(a.done) >= MaxComments {
		return
	}
	if _, ok := a.open[id]; ok {
		return
	}
	a.open[id] = &strings.Builder{}
}

func (a *anchorSet) end(id string) {
	if a == nil {
		return
	}
	if b, ok := a.open[id]; ok {
		a.done[id] = b.String()
		delete(a.open, id)
	}
}

func (a *anchorSet) add(s string) {
	if a == nil {
		return
	}
	for _, b := range a.open {
		if room := MaxCommentAnchor*4 - b.Len(); room > 0 {
			if len(s) > room {
				s = s[:room]
			}
			b.WriteString(s)
		}
	}
}

func (a *anchorSet) result() map[string]string {
	if a == nil {
		return nil
	}
	for id, b := range a.open {
		a.done[id] = b.String()
	}
	return a.done
}
