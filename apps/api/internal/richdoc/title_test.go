package richdoc_test

import (
	"testing"

	"github.com/palemo/palemo/api/internal/doctext"
	"github.com/palemo/palemo/api/internal/richdoc"
)

func TestDropRepeatedTitle(t *testing.T) {
	t.Parallel()
	text := func(s string, marks ...richdoc.Mark) richdoc.Node {
		return richdoc.Node{Type: richdoc.TypeText, Text: s, Marks: marks}
	}
	block := func(kind richdoc.NodeType, content ...richdoc.Node) richdoc.Node {
		return richdoc.Node{Type: kind, Content: content}
	}
	line := func(content ...richdoc.Node) richdoc.Node { return block(richdoc.TypeParagraph, content...) }
	body := line(text("SOP Pengadaan"))
	for name, tc := range map[string]struct {
		first   richdoc.Node
		title   string
		dropped bool
	}{
		"paragraph":                {line(text("SOP Pengadaan")), "SOP Pengadaan", true},
		"heading":                  {block(richdoc.TypeHeading, text("SOP Pengadaan")), "SOP Pengadaan", true},
		"spaces and letter case":   {line(text("  sop\u00a0 "), text("PENGADAAN ", richdoc.Mark{Type: richdoc.MarkBold})), " SOP  Pengadaan", true},
		"only part of the title":   {line(text("SOP")), "SOP Pengadaan", false},
		"more than the title":      {line(text("SOP Pengadaan 2026")), "SOP Pengadaan", false},
		"no title":                 {line(), "", false},
		"with a line break":        {line(text("SOP Pengadaan"), richdoc.Node{Type: richdoc.TypeHardBreak}), "SOP Pengadaan", false},
		"with a comment":           {line(text("SOP Pengadaan", richdoc.Mark{Type: richdoc.MarkComment, Value: "c"})), "SOP Pengadaan", false},
		"with a link":              {line(text("SOP Pengadaan", richdoc.Mark{Type: richdoc.MarkLink, Value: "https://example.test"})), "SOP Pengadaan", false},
		"in a list":                {block(richdoc.TypeBulletList, block(richdoc.TypeListItem, body)), "SOP Pengadaan", false},
		"title on the second line": {line(text("Pembuka")), "SOP Pengadaan", false},
	} {
		im := richdoc.Imported{Document: richdoc.Document{Doc: block(richdoc.TypeDoc, tc.first, body)}, Omitted: richdoc.Omitted{Text: &doctext.Tally{}}}
		im.DropRepeatedTitle(tc.title)
		want := 2
		if tc.dropped {
			want = 1
		}
		if got := len(im.Document.Doc.Content); got != want {
			t.Errorf("%s: %d blocks, want %d", name, got, want)
		}
	}

	im := richdoc.Imported{Document: richdoc.Document{Doc: block(richdoc.TypeDoc, body)}, Omitted: richdoc.Omitted{Text: &doctext.Tally{}}}
	im.DropRepeatedTitle("SOP Pengadaan")
	if left := im.Document.Doc.Content; len(left) != 1 || left[0].Type != richdoc.TypeParagraph || len(left[0].Content) != 0 {
		t.Errorf("a document with only its title = %+v", left)
	}
}
