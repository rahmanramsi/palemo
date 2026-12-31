package server_test

import (
	"net/http"
	"slices"
	"strings"
	"testing"

	dt "github.com/palemo/palemo/api/internal/docx/docxtest"
	"github.com/palemo/palemo/api/internal/knowledge"
	"github.com/palemo/palemo/api/internal/richdoc"
)

func marked(mark string) string {
	return richDoc(`{"type":"paragraph","content":[{"type":"text","text":"a","marks":[` + mark + `]}]}`)
}

func TestHostileDocumentContentIsRefused(t *testing.T) {
	t.Parallel()
	w := newDocumentWorld(t)
	name := w.picture(t)
	w.save(t, richText("safe"))
	secret := "salary of the director"
	link := func(href string) string { return marked(`{"type":"link","attrs":{"href":"` + href + `"}}`) }
	comment := func(id string) string { return marked(`{"type":"comment","attrs":{"id":"` + id + `"}}`) }
	nested := func(depth int) string {
		return richDoc(strings.Repeat(`{"type":"blockquote","content":[`, depth) + `{"type":"paragraph"}` + strings.Repeat(`]}`, depth))
	}
	ids := func(n int) string {
		marks := make([]string, n)
		for i := range marks {
			marks[i] = `{"type":"comment","attrs":{"id":"c` + itoa(int32(i)) + `"}}`
		}
		return strings.Join(marks, ",")
	}
	version := w.version(t)
	for what, body := range map[string]string{
		"script node":              richDoc(`{"type":"script","content":[{"type":"text","text":"` + secret + `"}]}`),
		"html node":                richDoc(`{"type":"html","attrs":{"html":"<img src=x onerror=alert(1)>"}}`),
		"iframe":                   richDoc(`{"type":"iframe","attrs":{"src":"https://example.com"}}`),
		"event attribute":          richDoc(`{"type":"paragraph","attrs":{"onclick":"` + secret + `"}}`),
		"style attribute":          richDoc(`{"type":"paragraph","attrs":{"style":"position:fixed"}}`),
		"class attribute":          richDoc(`{"type":"paragraph","attrs":{"class":"x"}}`),
		"picture address":          richDoc(`{"type":"image","attrs":{"name":"` + name + `","src":"https://example.com/a.png"}}`),
		"data picture":             pictureDoc("data:image/png;base64,AAAA"),
		"path in picture":          pictureDoc("../" + name),
		"javascript link":          link("javascript:alert(1)"),
		"javascript link in caps":  link("JaVaScRiPt:alert(1)"),
		"javascript with a tab":    link(`java\tscript:alert(1)`),
		"data link":                link("data:text/html,<script>alert(1)</script>"),
		"vbscript link":            link("vbscript:x"),
		"file link":                link("file:///etc/passwd"),
		"protocol relative link":   link("//example.com"),
		"link target":              marked(`{"type":"link","attrs":{"href":"https://example.com","target":"_blank"}}`),
		"css in color":             marked(`{"type":"textColor","attrs":{"color":"red;background:url(x)"}}`),
		"unknown mark":             marked(`{"type":"html"}`),
		"prototype comment":        comment("__proto__"),
		"constructor comment":      comment("constructor"),
		"comment with markup":      comment(`a\"><b>`),
		"long comment id":          comment(strings.Repeat("a", 65)),
		"too many comments":        marked(ids(2001)),
		"too deep":                 nested(richdoc.MaxDepth),
		"far too deep":             nested(100_000),
		"too many nodes":           richDoc(strings.TrimSuffix(strings.Repeat(`{"type":"paragraph"},`, richdoc.MaxNodes), ",")),
		"extra member":             `{"schema":1,"doc":{"type":"doc","content":[{"type":"paragraph"}]},"html":"<b>"}`,
		"other schema":             `{"schema":2,"doc":{"type":"doc","content":[{"type":"paragraph"}]}}`,
		"repeated member":          `{"schema":1,"schema":1,"doc":{"type":"doc","content":[{"type":"paragraph"}]}}`,
		"table inside a quotation": richDoc(`{"type":"blockquote","content":[{"type":"table","content":[{"type":"tableRow","content":[{"type":"tableCell","content":[{"type":"paragraph"}]}]}]}]}`),
	} {
		for _, r := range []*http.Request{putContent(w.item, w.cookie, version, body), autosaveContent(w.item, w.cookie, version, body)} {
			rw := do(w.h, r)
			if rw.Code != http.StatusUnprocessableEntity && rw.Code != http.StatusBadRequest || strings.Contains(rw.Body.String(), secret) || strings.Contains(rw.Body.String(), "alert") {
				t.Errorf("%s = %d %.300s", what, rw.Code, rw.Body)
			}
		}
	}
	if d := w.detail(t); itoa(d.Version) != version || d.WorkingCopy != nil || !strings.Contains(string(w.content(t).Content), "safe") {
		t.Fatalf("refused content changed the item: %+v", d)
	}
	for _, body := range []string{link("https://example.com/a?b=c"), link("mailto:a@example.com"), link("/knowledge/1"), nested(richdoc.MaxDepth - 2), marked(ids(2000)),
		richText(`<script>alert(1)</script> & </style>`)} {
		w.save(t, body)
		if got := w.content(t); string(got.Content) != body {
			t.Errorf("stored content differs from %.200s", body)
		}
	}
	for _, id := range []string{"__proto__", "constructor", "toString", "a b", "", strings.Repeat("a", 65)} {
		rw := do(w.h, dsIdem(http.MethodPost, w.item+"/comments", w.cookie, `{"group_id":"`+id+`","anchor_text":"a","text":"b"}`))
		if rw.Code/100 != 4 {
			t.Errorf("comment with the id %q = %d", id, rw.Code)
		}
	}
}

func TestPicturesOfOtherItemsAreRefused(t *testing.T) {
	t.Parallel()
	w := newDocumentWorld(t)
	name := w.picture(t)
	second, _ := w.create(t, w.h, "published")
	other := w.db.SeedTenant(t, "Other")
	foreignUser := w.addUser(t, other, "foreign@example.test", "admin")
	foreign := w.loginIn(t, other, foreignUser)
	division := w.seedDivision(t, other, "F")
	rw := do(w.h, dsIdem(http.MethodPost, "/api/v1/knowledge", foreign, `{"division_id":"`+division.String()+`","kind":"sop","title":"F","status":"published"}`))
	foreignItem := "/api/v1/knowledge/" + dsLocationID(t, rw, "create in the other tenant").String()
	for what, tc := range map[string]struct{ item, cookie string }{"another item": {second, w.cookie}, "another tenant": {foreignItem, foreign}} {
		for _, r := range []*http.Request{putContent(tc.item, tc.cookie, "1", pictureDoc(name)), autosaveContent(tc.item, tc.cookie, "1", pictureDoc(name))} {
			problemOf(t, do(w.h, r), http.StatusUnprocessableEntity, knowledge.CodeMediaUnknown)
		}
		if rw := do(w.h, req(http.MethodGet, tc.item+"/document/media/"+name, tc.cookie, "")); rw.Code != http.StatusNotFound {
			t.Errorf("%s: the picture = %d", what, rw.Code)
		}
	}
	mustStatus(t, do(w.h, req(http.MethodGet, w.item+"/document/media/"+name, foreign, "")), http.StatusNotFound)
	mustStatus(t, do(w.h, putContent(w.item, foreign, "1", richText("x"))), http.StatusNotFound)
	w.save(t, pictureDoc(name))
}

func TestCommentsStayWithTheirPassage(t *testing.T) {
	t.Parallel()
	w := newDocumentWorld(t)
	passage := func(text string) string {
		return `{"type":"paragraph","content":[{"type":"text","text":"` + text + `","marks":[{"type":"comment","attrs":{"id":"g1"}}]}]}`
	}
	const other = `{"type":"heading","attrs":{"level":2},"content":[{"type":"text","text":"Title"}]}`
	first := w.save(t, richDoc(passage("the passage")+","+other)).Document.VersionID
	w.comment(t, "g1")
	attached := func(what string, want bool) {
		t.Helper()
		if list := w.comments(t); len(list) != 1 || list[0].Detached == want || w.detail(t).OpenCommentCount != 1 {
			t.Fatalf("%s: %+v", what, list)
		}
	}
	attached("commented", true)
	w.save(t, richDoc(passage("the changed passage")+","+other))
	attached("changed text", true)
	w.save(t, richDoc(other+`,{"type":"bulletList","content":[{"type":"listItem","content":[`+passage("the changed passage")+`]}]}`))
	attached("moved block", true)
	mustStatus(t, do(w.h, autosaveContent(w.item, w.cookie, w.version(t), richDoc(other))), http.StatusOK)
	attached("deleted in a session", false)
	w.save(t, richDoc(other))
	attached("deleted", false)
	w.restore(t, first)
	attached("restored version", true)
}

func TestImportExportImportKeepsTheDocument(t *testing.T) {
	t.Parallel()
	w := newDocumentWorld(t)
	name := w.picture(t)
	cell := func(text string) string {
		return `{"type":"tableCell","content":[{"type":"paragraph","content":[{"type":"text","text":"` + text + `"}]}]}`
	}
	w.save(t, richDoc(`{"type":"heading","attrs":{"level":1},"content":[{"type":"text","text":"Working hours"}]},`+
		`{"type":"paragraph","content":[{"type":"text","text":"plain "},{"type":"text","text":"strong","marks":[{"type":"bold"}]},`+
		`{"type":"text","text":" site","marks":[{"type":"link","attrs":{"href":"https://example.com/a"}}]},{"type":"text","text":" noted","marks":[{"type":"comment","attrs":{"id":"g1"}}]}]},`+
		`{"type":"orderedList","content":[{"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"step wombatquokka"}]}]}]},`+
		`{"type":"table","content":[{"type":"tableRow","content":[`+cell("left")+`,`+cell("right")+`]}]},`+pictureBlock(name)))
	w.comment(t, "g1")
	export := func() []byte {
		t.Helper()
		rw := do(w.h, req(http.MethodGet, w.item+"/document", w.cookie, ""))
		mustStatus(t, rw, http.StatusOK)
		return slices.Clone(rw.Body.Bytes())
	}
	file := export()
	d := w.importFile(t, file)
	for _, loss := range d.Document.Conversion.Losses {
		if loss.Effect == "lost" {
			t.Errorf("the own file loses %+v", loss)
		}
	}
	once := string(w.content(t).Content)
	for _, want := range []string{`"type":"heading"`, `{"type":"bold"}`, `"href":"https://example.com/a"`, `"type":"orderedList"`, `"type":"table"`, `"name":"` + name + `"`, "wombatquokka", `"type":"comment"`} {
		if !strings.Contains(once, want) {
			t.Errorf("after the import %s is missing: %s", want, once)
		}
	}
	imported := 0
	for _, c := range w.comments(t) {
		if c.Text == "please check" && c.AuthorID == nil && !c.Detached {
			imported++
		}
	}
	if imported != 1 {
		t.Errorf("%d imported comments are attached, want 1", imported)
	}
	w.importFile(t, export())
	shape := func(content string) string {
		checked, err := richdoc.Validate([]byte(content))
		if err != nil {
			t.Fatal(err)
		}
		richdoc.ScopeGroups(&richdoc.Imported{Document: checked.Document}, func(string) string { return "g" })
		raw, err := richdoc.Encode(checked.Document)
		if err != nil {
			t.Fatal(err)
		}
		return string(raw)
	}
	if twice := string(w.content(t).Content); shape(twice) != shape(once) {
		t.Errorf("the second round changed the document:\n%s\n%s", shape(once), shape(twice))
	}
	found := listIDs(t, do(w.h, req(http.MethodGet, "/api/v1/knowledge?division_id="+w.div.String()+"&q=wombatquokka", w.cookie, "")))
	if !slices.Contains(found, w.id.String()) {
		t.Errorf("search does not find the text of the document: %v", found)
	}
	w.save(t, richText("replaced"))
	if found := listIDs(t, do(w.h, req(http.MethodGet, "/api/v1/knowledge?division_id="+w.div.String()+"&q=wombatquokka", w.cookie, ""))); len(found) != 0 {
		t.Errorf("search finds text that is gone: %v", found)
	}
	mustStatus(t, do(w.h, putDoc(w.item+"/document", w.cookie, w.version(t), "application/pdf", dt.PNG)), http.StatusUnsupportedMediaType)
}
