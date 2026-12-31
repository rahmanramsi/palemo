package richdoc_test

import (
	"encoding/json/jsontext"
	"encoding/json/v2"
	"os"
	"reflect"
	"strings"
	"testing"

	"github.com/palemo/palemo/api/internal/richdoc"
)

type passageCase struct {
	Name    string          `json:"name"`
	Doc     jsontext.Value  `json:"doc"`
	Text    string          `json:"text"`
	Passage richdoc.Passage `json:"passage"`
	Present bool            `json:"present"`
	Place   *struct {
		From int `json:"from"`
		To   int `json:"to"`
	} `json:"place"`
}

func passageCases(t *testing.T) []passageCase {
	t.Helper()
	raw, err := os.ReadFile("testdata/passages.json")
	if err != nil {
		t.Fatal(err)
	}
	var cases []passageCase
	if err := json.Unmarshal(raw, &cases, json.RejectUnknownMembers(true)); err != nil || len(cases) == 0 {
		t.Fatalf("passages.json: %d cases, %v", len(cases), err)
	}
	return cases
}

func validDocument(t *testing.T, raw string) richdoc.Document {
	t.Helper()
	checked, err := richdoc.Validate([]byte(raw))
	if err != nil {
		t.Fatalf("%v\n%s", err, raw)
	}
	return checked.Document
}

func markedAs(d richdoc.Document, group string) string {
	var out strings.Builder
	started := false
	var read func(n richdoc.Node)
	read = func(n richdoc.Node) {
		switch n.Type {
		case richdoc.TypeParagraph, richdoc.TypeHeading, richdoc.TypeCodeBlock:
			if len(n.Content) > 0 {
				if started {
					out.WriteString("\n")
				}
				started = true
			}
		case richdoc.TypeHardBreak:
			out.WriteString("\n")
		case richdoc.TypeText:
			for _, m := range n.Marks {
				if m.Type == richdoc.MarkComment && m.Value == group {
					out.WriteString("[" + n.Text + "]")
					return
				}
			}
			out.WriteString(n.Text)
		}
		for _, c := range n.Content {
			read(c)
		}
	}
	read(d.Doc)
	return strings.ReplaceAll(out.String(), "][", "")
}

func TestPassagesAreFoundAgain(t *testing.T) {
	t.Parallel()
	for _, c := range passageCases(t) {
		t.Run(c.Name, func(t *testing.T) {
			t.Parallel()
			doc := validDocument(t, string(c.Doc))
			text := richdoc.PassageText(doc)
			if text != c.Text {
				t.Fatalf("text = %q, want %q", text, c.Text)
			}
			if got := c.Passage.IsIn(text); got != c.Present {
				t.Errorf("present = %v, want %v", got, c.Present)
			}
			placed, groups := richdoc.PlacePassages(doc, []richdoc.PlacedPassage{{Group: "g", Passage: c.Passage}})
			if (len(groups) == 1) != (c.Place != nil) {
				t.Fatalf("placed groups = %v, want place %v", groups, c.Place)
			}
			if richdoc.PassageText(placed) != text || !richdoc.Keeps(placed, doc) || !richdoc.Keeps(doc, placed) {
				t.Error("placing a passage changed the document")
			}
			encoded, err := richdoc.Encode(placed)
			if err != nil {
				t.Fatal(err)
			}
			validDocument(t, string(encoded))
			if c.Place == nil {
				return
			}
			runes := []rune(text)
			from, to := c.Place.From, c.Place.To
			if string(runes[from:to]) != c.Passage.Exact {
				t.Fatalf("the case is wrong: %q", string(runes[from:to]))
			}
			want := string(runes[:from]) + "[" + strings.ReplaceAll(c.Passage.Exact, "\n", "]\n[") + "]" + string(runes[to:])
			if strings.Contains(string(c.Doc), "codeBlock") && c.Name == "inside a code block" {
				want = text
			}
			if got := markedAs(placed, "g"); got != want {
				t.Errorf("marked = %q, want %q", got, want)
			}
		})
	}
}

func TestPassagesKeepOtherMarks(t *testing.T) {
	t.Parallel()
	doc := validDocument(t, `{"schema":1,"doc":{"type":"doc","content":[{"type":"paragraph","content":[
		{"type":"text","text":"one "},{"type":"text","text":"two","marks":[{"type":"bold"},{"type":"comment","attrs":{"id":"old"}}]},{"type":"text","text":" three"}]}]}}`)
	before, err := richdoc.Encode(doc)
	if err != nil {
		t.Fatal(err)
	}
	placed, groups := richdoc.PlacePassages(doc, []richdoc.PlacedPassage{
		{Group: "a", Passage: richdoc.Passage{Exact: "two three"}}, {Group: "b", Passage: richdoc.Passage{Exact: "one two"}},
		{Group: "c", Passage: richdoc.Passage{Exact: "missing"}}})
	if !reflect.DeepEqual(groups, []string{"a", "b"}) {
		t.Fatalf("groups = %v", groups)
	}
	for group, want := range map[string]string{"a": "one [two three]", "b": "[one two] three", "old": "one [two] three", "c": "one two three"} {
		if got := markedAs(placed, group); got != want {
			t.Errorf("%s = %q, want %q", group, got, want)
		}
	}
	if after, err := richdoc.Encode(doc); err != nil || string(after) != string(before) {
		t.Errorf("the given document changed: %s %v", after, err)
	}
	encoded, err := richdoc.Encode(placed)
	if err != nil {
		t.Fatal(err)
	}
	validDocument(t, string(encoded))
}

func TestPassageSearchStaysFast(t *testing.T) {
	t.Parallel()
	text := strings.Repeat("a", 1_000_000)
	hard := richdoc.Passage{Exact: strings.Repeat("a", 500), Prefix: "b", Suffix: "b", Nth: richdoc.MaxPassageNth}
	if hard.IsIn(text) {
		t.Fatal("found a passage that is not there")
	}
	doc := richdoc.Document{Doc: richdoc.Node{Type: richdoc.TypeDoc, Content: []richdoc.Node{{Type: richdoc.TypeParagraph, Content: []richdoc.Node{{Type: richdoc.TypeText, Text: text}}}}}}
	list := make([]richdoc.PlacedPassage, 20)
	for i := range list {
		list[i] = richdoc.PlacedPassage{Group: "g", Passage: hard}
	}
	if _, groups := richdoc.PlacePassages(doc, list); len(groups) != 0 {
		t.Fatalf("placed %d", len(groups))
	}
}
