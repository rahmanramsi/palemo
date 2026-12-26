package docx_test

import (
	"errors"
	"fmt"
	"strings"
	"testing"
	"unicode/utf8"

	"github.com/palemo/palemo/v2/api/internal/docx"
	dt "github.com/palemo/palemo/v2/api/internal/docx/docxtest"
)

const (
	nsComments  = `xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml"`
	relComments = `<Relationship Id="rIdC" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/comments" Target="comments.xml"/>` +
		`<Relationship Id="rIdX" Type="http://schemas.microsoft.com/office/2011/relationships/commentsExtended" Target="commentsExtended.xml"/>`
)

func commentXML(id, author, paraID, text string) string {
	return `<w:comment w:id="` + id + `" w:author="` + author + `" w:date="2026-12-15T07:20:24Z" w:initials="X"><w:p w14:paraId="` + paraID + `"><w:r><w:t xml:space="preserve">` + text + `</w:t></w:r></w:p></w:comment>`
}

func withComments(body, comments, extended string) []byte {
	parts := []dt.Part{dt.ContentTypes(false), dt.RootRels(), dt.DocumentRels(relComments), dt.Document(body),
		{Name: "word/comments.xml", Data: []byte(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:comments ` + nsComments + `>` + comments + `</w:comments>`)}}
	if extended != "" {
		parts = append(parts, dt.Part{Name: "word/commentsExtended.xml", Data: []byte(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w15:commentsEx xmlns:w15="http://schemas.microsoft.com/office/word/2012/wordml">` + extended + `</w15:commentsEx>`)})
	}
	return dt.Zip(parts...)
}

func commentsOf(t *testing.T, data []byte) []docx.Comment {
	t.Helper()
	if _, err := docx.Check(t.Context(), data); err != nil {
		t.Fatalf("Check: %v", err)
	}
	pkg, err := docx.OpenPackage(t.Context(), data)
	if err != nil {
		t.Fatalf("OpenPackage: %v", err)
	}
	return pkg.Comments(t.Context())
}

func TestCommentsThreadsAndResolved(t *testing.T) {
	t.Parallel()
	body := `<w:p><w:commentRangeStart w:id="0"/><w:r><w:t>Paragraf ketiga</w:t></w:r><w:commentRangeEnd w:id="0"/><w:r><w:t>.</w:t></w:r></w:p>` +
		`<w:p><w:commentRangeStart w:id="1"/><w:r><w:t>Judul</w:t></w:r><w:commentRangeEnd w:id="1"/></w:p>`
	comments := commentXML("0", "Rina Penulis", "10000001", "Komentar A") + commentXML("1", "Budi", "10000002", "Komentar B") +
		commentXML("2", "Budi", "10000003", "Balasan")
	ext := `<w15:commentEx w15:paraId="10000001" w15:done="0"/><w15:commentEx w15:paraId="10000002" w15:done="1"/><w15:commentEx w15:paraId="10000003" w15:paraIdParent="10000001" w15:done="0"/>`
	res := commentsOf(t, withComments(body, comments, ext))
	if len(res) != 3 {
		t.Fatalf("comments = %+v", res)
	}
	a, b, r := res[0], res[1], res[2]
	if a.ID != "0" || a.Author != "Rina Penulis" || a.Text != "Komentar A" || a.Resolved || a.ParentID != nil || a.Date == nil {
		t.Fatalf("a = %+v", a)
	}
	if !b.Resolved || b.ParentID != nil {
		t.Fatalf("b = %+v", b)
	}
	if r.ParentID == nil || *r.ParentID != "0" || r.Resolved {
		t.Fatalf("reply = %+v", r)
	}
}

func TestCommentsReplyOfResolvedThreadCountsResolved(t *testing.T) {
	t.Parallel()
	comments := commentXML("5", "A", "AA", "root") + commentXML("6", "B", "BB", "reply")
	ext := `<w15:commentEx w15:paraId="aa" w15:done="1"/><w15:commentEx w15:paraId="BB" w15:paraIdParent="AA" w15:done="0"/>`
	res := commentsOf(t, withComments(dt.Para("x"), comments, ext))
	if len(res) != 2 || !res[1].Resolved {
		t.Fatalf("comments = %+v", res)
	}
}

func TestCommentsWithoutExtendedAreOpen(t *testing.T) {
	t.Parallel()
	res := commentsOf(t, withComments(dt.Para("x"), commentXML("0", "A", "1", "hi"), ""))
	if len(res) != 1 || res[0].Resolved {
		t.Fatalf("comments = %+v", res)
	}
}

func TestCommentsMalformedXMLGiveNoCommentsButKeepDocument(t *testing.T) {
	t.Parallel()
	res := commentsOf(t, withComments(dt.Para("still here"), commentXML("0", "A", "1", "hi")+`<w:comment w:id="1"><w:p>`, ""))
	if len(res) != 0 {
		t.Fatalf("res = %+v", res)
	}
	res = commentsOf(t, withComments(dt.Para("x"), commentXML("0", "A", "1", "hi"), `<w15:commentEx w15:paraId="1" w15:done="1">`))
	if len(res) != 1 || res[0].Resolved {
		t.Fatalf("broken extended = %+v", res)
	}
}

func TestCommentsCappedAndTruncated(t *testing.T) {
	t.Parallel()
	var b strings.Builder
	for i := range docx.MaxComments + 50 {
		b.WriteString(commentXML(fmt.Sprint(i), strings.Repeat("N", 300), fmt.Sprintf("%08X", i+1), strings.Repeat("kata ", 400)))
	}
	res := commentsOf(t, withComments(`<w:p><w:commentRangeStart w:id="0"/><w:r><w:t>`+strings.Repeat("anchor ", 200)+`</w:t></w:r><w:commentRangeEnd w:id="0"/></w:p>`, b.String(), ""))
	if len(res) != docx.MaxComments {
		t.Fatalf("count = %d", len(res))
	}
	c := res[0]
	if n := utf8.RuneCountInString(c.Text); n != docx.MaxCommentRunes || !strings.HasSuffix(c.Text, "…") {
		t.Fatalf("text runes = %d", n)
	}
	if n := utf8.RuneCountInString(c.Author); n != docx.MaxCommentAuthor {
		t.Fatalf("author runes = %d", n)
	}
}

func TestCommentsDTDRejected(t *testing.T) {
	t.Parallel()
	data := dt.Zip(dt.ContentTypes(false), dt.RootRels(), dt.DocumentRels(relComments), dt.Document(dt.Para("x")),
		dt.Part{Name: "word/comments.xml", Data: []byte(`<?xml version="1.0"?><!DOCTYPE c [<!ENTITY e "boom">]><w:comments ` + nsComments + `>&e;</w:comments>`)})
	if _, err := docx.Check(t.Context(), data); !errors.Is(err, docx.ErrUnsafe) {
		t.Fatalf("DTD in comments.xml: %v", err)
	}
}

func TestNoCommentsPartGivesNil(t *testing.T) {
	t.Parallel()
	if res := commentsOf(t, dt.Minimal("x")); res != nil {
		t.Fatalf("comments = %+v", res)
	}
}
