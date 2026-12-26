package canvasdoc_test

import (
	"context"
	"reflect"
	"strings"
	"testing"

	"github.com/palemo/palemo/v2/api/internal/canvasdoc"
	"github.com/palemo/palemo/v2/api/internal/docx"
)

func comment(id, para, author, text string) string {
	return `<w:comment w:id="` + id + `" w:author="` + author + `" w:date="2026-12-15T07:20:24Z"><w:p w14:paraId="` + para + `">` + run(text) + `</w:p></w:comment>`
}

func starts(id string) string { return `<w:commentRangeStart w:id="` + id + `"/>` }

func ends(id string) string {
	return `<w:commentRangeEnd w:id="` + id + `"/><w:r><w:commentReference w:id="` + id + `"/></w:r>`
}

func commented() fixture {
	return fixture{
		body: paragraph(run("awal ")+starts("0")+run("satu ")+starts("1")+run("dua")) +
			paragraph(run("tiga ")+ends("0")+run("empat")+ends("1")+run(" akhir")) +
			`<w:tbl><w:tblGrid><w:gridCol w:w="2000"/><w:gridCol w:w="2000"/></w:tblGrid><w:tr><w:tc>` + paragraph(starts("3")+run("sel A")) +
			`</w:tc><w:tc>` + paragraph(run("sel B")+ends("3")) + `</w:tc></w:tr></w:tbl>` + paragraph(run("tutup")),
		comments: comment("0", "10000001", "Rina", "Komentar") + comment("1", "10000002", "Budi", "Tumpang") +
			comment("2", "10000003", "Budi", "Balasan") + comment("3", "10000004", "Sari", "Sel") + comment("4", "10000005", "Sari", "Tanpa tempat"),
		extended: `<w15:commentEx w15:paraId="10000001" w15:done="0"/><w15:commentEx w15:paraId="10000002" w15:done="1"/>` +
			`<w15:commentEx w15:paraId="10000003" w15:paraIdParent="10000001" w15:done="0"/>`,
	}
}

func TestCommentsAreTiedToTheirText(t *testing.T) {
	t.Parallel()
	imported := importDocument(t, commented().bytes())
	if len(imported.Comments) != 5 {
		t.Fatalf("comments = %+v", imported.Comments)
	}
	byText := map[string]canvasdoc.Comment{}
	for _, c := range imported.Comments {
		byText[c.Text] = c
	}
	for text, want := range map[string]string{"Komentar": "satu dua\ntiga ", "Tumpang": "dua\ntiga empat", "Sel": "sel Asel B", "Tanpa tempat": ""} {
		if got := markedText(imported.Document, byText[text].Group); got != want {
			t.Errorf("%s marks %q, want %q", text, got, want)
		}
	}
	reply := byText["Balasan"]
	if reply.ParentID == nil || reply.Group != byText["Komentar"].Group {
		t.Errorf("reply = %+v", reply)
	}
	if !byText["Tumpang"].Resolved || byText["Komentar"].Resolved {
		t.Error("resolved state lost")
	}
	if imported.Losses[canvasdoc.LossCommentPosition] != 1 {
		t.Errorf("losses = %v", imported.Losses)
	}
	for _, e := range everyElement(imported.Document) {
		if e.Highlight != "" {
			t.Fatalf("comment became a highlight: %+v", e)
		}
	}
}

func TestCommentsSurviveARoundTrip(t *testing.T) {
	t.Parallel()
	first := importDocument(t, commented().bytes())
	again := mustRoundTrip(t, first)
	if len(first.Comments) != len(again.Comments) {
		t.Fatalf("%d comments became %d", len(first.Comments), len(again.Comments))
	}
	text := func(list []canvasdoc.Comment) map[string]any {
		names := map[string]string{}
		for _, c := range list {
			names[c.ID] = c.Text
		}
		out := map[string]any{}
		for _, c := range list {
			parent := ""
			if c.ParentID != nil {
				parent = names[*c.ParentID]
			}
			out[c.Text] = []any{c.Author, c.Date.String(), c.Resolved, parent, c.Group}
		}
		return out
	}
	if before, after := text(first.Comments), text(again.Comments); !reflect.DeepEqual(before, after) {
		t.Fatalf("comments changed\n%v\n%v", before, after)
	}
}

func TestExportToleratesUnknownGroupsAndLostComments(t *testing.T) {
	t.Parallel()
	missing := "none"
	doc := canvasdoc.Empty()
	doc.Data.Main = []canvasdoc.Element{{Value: "teks", GroupIDs: []string{"tidak-dikenal", "ada"}}}
	comments := []canvasdoc.Comment{
		{Comment: docx.Comment{ID: "a", Author: "Rina", Text: "ada"}, Group: "ada"},
		{Comment: docx.Comment{ID: "b", Author: "Budi", Text: "balasan tanpa induk", ParentID: &missing}, Group: "x"},
		{Comment: docx.Comment{ID: "a", Author: "Budi", Text: "nomor sama"}, Group: ""},
		{Comment: docx.Comment{ID: "", Author: "<&>\x00", Text: "]]>\n\x01<w:p/>"}, Group: "yatim"},
	}
	data, err := canvasdoc.Export(context.Background(), doc, nil, comments)
	if err != nil {
		t.Fatal(err)
	}
	again := importDocument(t, data)
	if len(again.Comments) != len(comments) {
		t.Fatalf("comments = %+v", again.Comments)
	}
	if got := markedText(again.Document, again.Comments[0].Group); got != "teks" {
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
	if len(imported.Comments) != 100 || imported.Losses[canvasdoc.LossCommentPosition] == 0 {
		t.Fatalf("%d comments, losses %v", len(imported.Comments), imported.Losses)
	}
}
