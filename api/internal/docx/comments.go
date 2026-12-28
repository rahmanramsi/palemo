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
)

type Comment struct {
	ID       string
	ParentID *string
	Author   string
	Date     *time.Time
	Text     string
	Resolved bool
	Anchor   *string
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

func resolveComments(raw []rawComment, ext map[string]commentEx) []Comment {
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
		out = append(out, c)
	}
	return out
}
