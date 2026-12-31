package richdoc_test

import (
	"context"
	"strings"
	"testing"

	"github.com/palemo/palemo/api/internal/docx"
	"github.com/palemo/palemo/api/internal/richdoc"
)

func markedText(nodes []richdoc.Node, group string) string {
	var out strings.Builder
	for i := range nodes {
		for _, m := range nodes[i].Marks {
			if m == (richdoc.Mark{Type: richdoc.MarkComment, Value: group}) {
				out.WriteString(nodes[i].Text)
			}
		}
		out.WriteString(markedText(nodes[i].Content, group))
	}
	return out.String()
}

func TestCommentsAreTiedToTheirText(t *testing.T) {
	t.Parallel()
	imported := importDocument(t, commented().bytes())
	mustRoundTrip(t, imported)
	if len(imported.Comments) != 5 {
		t.Fatalf("comments = %+v", imported.Comments)
	}
	byText := map[string]richdoc.Comment{}
	for _, c := range imported.Comments {
		byText[c.Text] = c
	}
	for text, want := range map[string][2]string{"Komentar": {"satu duatiga ", "satu dua tiga"}, "Tumpang": {"duatiga empat", "dua tiga empat"}, "Sel": {"sel Asel B", "sel A sel B"}, "Tanpa tempat": {}} {
		c := byText[text]
		if got := markedText(imported.Document.Doc.Content, c.Group); got != want[0] {
			t.Errorf("%s marks %q, want %q", text, got, want[0])
		}
		if c.Anchor != nil && *c.Anchor != want[1] || c.Anchor == nil && want[1] != "" {
			t.Errorf("%s is anchored to %v, want %q", text, c.Anchor, want[1])
		}
	}
	reply := byText["Balasan"]
	if reply.ParentID == nil || *reply.ParentID != byText["Komentar"].ID || reply.Group != byText["Komentar"].Group {
		t.Errorf("reply = %+v", reply)
	}
	if !byText["Tumpang"].Resolved || byText["Komentar"].Resolved {
		t.Error("resolved state lost")
	}
	if imported.Losses[richdoc.LossCommentPosition] != 1 {
		t.Errorf("losses = %v", imported.Losses)
	}
}

func TestScopeGroupsRenamesMarksAndCommentsTogether(t *testing.T) {
	t.Parallel()
	imported := importDocument(t, commented().bytes())
	richdoc.ScopeGroups(&imported, func(g string) string { return "s-" + g })
	mustStore(t, imported)
	for _, c := range imported.Comments {
		if !strings.HasPrefix(c.Group, "s-c") || c.Text == "Komentar" && markedText(imported.Document.Doc.Content, c.Group) != "satu duatiga " {
			t.Errorf("comment = %+v", c)
		}
	}
}

func TestExportToleratesUnknownGroupsAndLostComments(t *testing.T) {
	t.Parallel()
	missing := "none"
	doc := richdoc.Empty()
	doc.Doc.Content[0].Content = []richdoc.Node{{Type: richdoc.TypeText, Text: "teks", Marks: []richdoc.Mark{{Type: richdoc.MarkComment, Value: "tidak-dikenal"}, {Type: richdoc.MarkComment, Value: "ada"}}}}
	comments := []richdoc.Comment{
		{Comment: docx.Comment{ID: "a", Author: "Rina", Text: "ada"}, Group: "ada"},
		{Comment: docx.Comment{ID: "b", Author: "Budi", Text: "balasan tanpa induk", ParentID: &missing}, Group: "x"},
		{Comment: docx.Comment{ID: "a", Author: "Budi", Text: "nomor sama"}, Group: ""},
		{Comment: docx.Comment{ID: "", Author: "<&>\x00", Text: "]]>\n\x01<w:p/>"}, Group: "yatim"},
	}
	data, losses, err := richdoc.ExportWithLosses(context.Background(), doc, nil, comments)
	if err != nil || losses[richdoc.LossCommentPosition] != 3 {
		t.Fatal(losses, err)
	}
	checkWordFile(t, data)
	again := importDocument(t, data)
	if len(again.Comments) != len(comments) {
		t.Fatalf("comments = %+v", again.Comments)
	}
	if got := markedText(again.Document.Doc.Content, again.Comments[0].Group); got != "teks" {
		t.Fatalf("marked %q", got)
	}
	if !strings.Contains(again.Comments[3].Text, "<w:p/>") {
		t.Fatalf("text = %q", again.Comments[3].Text)
	}
}

func TestTooManyOverlappingCommentsAreCounted(t *testing.T) {
	t.Parallel()
	var f fixture
	var open, closed strings.Builder
	for i := range 100 {
		id := string(rune('A'+i/26)) + string(rune('A'+i%26))
		f.comments += comment(id, "", "Rina", "k"+id)
		open.WriteString(starts(id))
		closed.WriteString(`<w:commentRangeEnd w:id="` + id + `"/>`)
	}
	f.body = paragraph(open.String() + run("teks") + closed.String())
	imported := importDocument(t, f.bytes())
	mustStore(t, imported)
	if len(imported.Comments) != 100 || imported.Losses[richdoc.LossCommentPosition] == 0 {
		t.Fatalf("%d comments, losses %v", len(imported.Comments), imported.Losses)
	}
}

func TestRepeatedCommentIDsKeepEveryThread(t *testing.T) {
	t.Parallel()
	f := commented()
	first := importDocument(t, f.bytes())
	f.comments += comment("0", "20000001", "Dina", "same number")
	again := importDocument(t, f.bytes())
	if len(again.Comments) != len(first.Comments)+1 {
		t.Fatalf("%d comments became %d", len(first.Comments), len(again.Comments))
	}
	byID := map[string]richdoc.Comment{}
	for _, c := range again.Comments {
		if _, twice := byID[c.ID]; twice || c.Group == "" {
			t.Fatalf("comment %+v", c)
		}
		byID[c.ID] = c
	}
	for _, c := range again.Comments {
		if c.ParentID != nil && (byID[*c.ParentID].ParentID != nil || byID[*c.ParentID].Group != c.Group) {
			t.Fatalf("%s is a reply to a reply", c.ID)
		}
	}
}
