package richdoc_test

import (
	"bytes"
	"context"
	"math/rand/v2"
	"slices"
	"strconv"
	"testing"

	"github.com/palemo/palemo/api/internal/docx"
	"github.com/palemo/palemo/api/internal/richdoc"
)

type randomDocument struct {
	*rand.Rand
	picture string
}

func (r *randomDocument) one(of ...string) string { return of[r.IntN(len(of))] }

func (r *randomDocument) marks() []richdoc.Mark {
	var out []richdoc.Mark
	for _, m := range []richdoc.Mark{{Type: richdoc.MarkBold}, {Type: richdoc.MarkItalic}, {Type: richdoc.MarkUnderline}, {Type: richdoc.MarkStrike}, {Type: richdoc.MarkCode},
		{Type: richdoc.MarkSuperscript}, {Type: richdoc.MarkLink, Value: r.one("https://a.id/x", "/dokumen/1", "mailto:a@b.id")}, {Type: richdoc.MarkTextColor, Value: "#c00000"},
		{Type: richdoc.MarkHighlight, Value: r.one("#ffff00", "#ffe699")}} {
		if r.IntN(9) == 0 {
			out = append(out, m)
		}
	}
	if slices.ContainsFunc(out, func(m richdoc.Mark) bool { return m.Type == richdoc.MarkLink }) {
		out = slices.DeleteFunc(out, func(m richdoc.Mark) bool { return m.Type == richdoc.MarkUnderline })
	}
	return out
}

func (r *randomDocument) inline() []richdoc.Node {
	var out []richdoc.Node
	for range r.IntN(4) {
		if r.IntN(5) == 0 {
			out = append(out, richdoc.Node{Type: richdoc.TypeHardBreak})
			continue
		}
		n := richdoc.Node{Type: richdoc.TypeText, Text: r.one("kata", " dua kata ", "\ttab", "<&>\"", "1.", "É日"), Marks: r.marks()}
		if last := len(out) - 1; last >= 0 && out[last].Type == n.Type && slices.Equal(out[last].Marks, n.Marks) {
			out[last].Text += n.Text
			continue
		}
		out = append(out, n)
	}
	return out
}

func (r *randomDocument) paragraph() richdoc.Node {
	n := richdoc.Node{Type: richdoc.TypeParagraph, Content: r.inline()}
	if align := r.one("", "", "", "center", "justify", "right"); align != "" {
		n.Attrs = &richdoc.Attrs{TextAlign: align}
	}
	return n
}

func (r *randomDocument) items(depth int, inCell bool) []richdoc.Node {
	var out []richdoc.Node
	for range 1 + r.IntN(3) {
		out = append(out, richdoc.Node{Type: richdoc.TypeListItem, Content: append([]richdoc.Node{r.paragraph()}, r.blocks(r.IntN(3), depth+1, inCell, true)...)})
	}
	return out
}

func (r *randomDocument) blocks(count, depth int, inCell, inside bool) []richdoc.Node {
	var out []richdoc.Node
	for range count {
		kind := r.IntN(11)
		if depth > 3 && kind > 5 {
			kind = 0
		}
		switch kind {
		case 0, 1, 2:
			out = append(out, r.paragraph())
		case 3:
			out = append(out, richdoc.Node{Type: richdoc.TypeHeading, Attrs: &richdoc.Attrs{Level: 1 + r.IntN(6)}, Content: r.inline()})
		case 4:
			n := richdoc.Node{Type: richdoc.TypeCodeBlock}
			if r.IntN(4) > 0 {
				n.Content = []richdoc.Node{{Type: richdoc.TypeText, Text: r.one("x := 1\n\ty\n", "\n", "a  b")}}
			}
			out = append(out, n)
		case 5:
			out = append(out, richdoc.Node{Type: richdoc.TypeHorizontalRule}, richdoc.Node{Type: richdoc.TypeImage, Attrs: &richdoc.Attrs{Name: r.picture, Alt: r.one("", "bagan"), Width: 20 + r.IntN(300), Height: 20 + r.IntN(300)}})
		case 6, 7:
			out = append(out, richdoc.Node{Type: richdoc.TypeBulletList, Content: r.items(depth, inCell)})
		case 8:
			n := richdoc.Node{Type: richdoc.TypeOrderedList, Content: r.items(depth, inCell)}
			numbering, start := r.one("", "lower-alpha", "upper-roman"), r.IntN(5)
			if numbering != "" || start != 1 {
				n.Attrs = &richdoc.Attrs{Numbering: numbering}
				if start != 1 {
					n.Attrs.Start = &start
				}
			}
			out = append(out, n)
		case 9:
			out = append(out, richdoc.Node{Type: richdoc.TypeBlockquote, Content: r.blocks(1+r.IntN(3), depth+1, inCell, true)})
		default:
			if !inCell && !inside {
				out = append(out, r.table(depth))
			}
		}
	}
	if len(out) == 0 && count > 0 {
		return []richdoc.Node{r.paragraph()}
	}
	return out
}

func (r *randomDocument) table(depth int) richdoc.Node {
	columns, wide := 1+r.IntN(4), r.IntN(2) == 0
	n := richdoc.Node{Type: richdoc.TypeTable}
	headers := r.IntN(3)
	for row := range 1 + r.IntN(4) {
		line := richdoc.Node{Type: richdoc.TypeTableRow}
		for at := 0; at < columns; {
			c := richdoc.Node{Type: richdoc.TypeTableCell, Content: r.blocks(1+r.IntN(2), depth+2, true, false)}
			if row < headers || r.IntN(8) == 0 {
				c.Type = richdoc.TypeTableHeader
			}
			attrs := richdoc.Attrs{Background: r.one("", "", "#d9ead3")}
			span := 1 + r.IntN(columns-at)
			if span > 1 {
				attrs.Colspan = span
			}
			if wide {
				for i := range span {
					attrs.Colwidth = append(attrs.Colwidth, 40+10*(at+i))
				}
			}
			if attrs.Colspan > 0 || attrs.Background != "" || wide {
				c.Attrs = &attrs
			}
			line.Content = append(line.Content, c)
			at += span
		}
		n.Content = append(n.Content, line)
	}
	return n
}

func texts(nodes []richdoc.Node) []*richdoc.Node {
	var out []*richdoc.Node
	for i := range nodes {
		if nodes[i].Type == richdoc.TypeText {
			out = append(out, &nodes[i])
		}
		out = append(out, texts(nodes[i].Content)...)
	}
	return out
}

func (r *randomDocument) comment(nodes []richdoc.Node) {
	list, from := texts(nodes), 0
	list = slices.DeleteFunc(list, func(n *richdoc.Node) bool {
		return n.Marks == nil && (n.Text == "\n" || n.Text == "a  b" || n.Text[0] == 'x')
	})
	for _, id := range []string{"c1", "c2"} {
		if len(list) == 0 || r.IntN(2) == 0 {
			return
		}
		from += r.IntN(len(list) - from)
		for _, n := range list[from : from+1+r.IntN(len(list)-from)] {
			n.Marks = append(n.Marks, richdoc.Mark{Type: richdoc.MarkComment, Value: id})
		}
	}
}

func TestRandomDocumentsSurviveWord(t *testing.T) {
	t.Parallel()
	picture := richdoc.Picture{MediaType: "image/png", Bytes: pngBytes(t)}
	name, _, err := richdoc.NewPicture(picture.Bytes)
	if err != nil {
		t.Fatal(err)
	}
	for seed := range uint64(500) {
		r := &randomDocument{Rand: rand.New(rand.NewPCG(seed, 7)), picture: name}
		doc := richdoc.Document{Schema: richdoc.SchemaVersion, Doc: richdoc.Node{Type: richdoc.TypeDoc, Content: r.blocks(1+r.IntN(6), 0, false, false)}}
		r.comment(doc.Doc.Content)
		checked, err := richdoc.Validate(encode(t, doc))
		if err != nil {
			t.Fatalf("seed %d: %v\n%s", seed, err, encode(t, doc))
		}
		var comments []richdoc.Comment
		for i, g := range checked.Groups {
			comments = append(comments, richdoc.Comment{Group: g, Comment: docx.Comment{ID: strconv.Itoa(i), Author: "Rina", Text: g}})
		}
		data, losses, err := richdoc.ExportWithLosses(context.Background(), checked.Document, map[string]richdoc.Picture{name: picture}, comments)
		if err != nil || len(losses) > 0 {
			t.Fatalf("seed %d: %v, losses %v", seed, err, losses)
		}
		checkWordFile(t, data)
		again := importDocument(t, data)
		groups := map[string]string{}
		for _, c := range again.Comments {
			groups[c.Group] = c.Text
		}
		richdoc.ScopeGroups(&again, func(g string) string { return groups[g] })
		if before, after := encode(t, checked.Document), encode(t, again.Document); !bytes.Equal(before, after) || len(again.Losses) > 0 {
			t.Errorf("seed %d changed, losses %v\n%s\n%s", seed, again.Losses, shape(checked.Document.Doc.Content), shape(again.Document.Doc.Content))
		}
	}
}
