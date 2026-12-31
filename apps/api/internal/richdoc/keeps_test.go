package richdoc_test

import (
	"testing"

	"github.com/palemo/palemo/api/internal/richdoc"
)

func TestKeepsEveryPieceOfWriting(t *testing.T) {
	t.Parallel()
	doc := func(blocks string) string { return `{"schema":1,"doc":{"type":"doc","content":[` + blocks + `]}}` }
	line := func(text, marks string) string {
		return `{"type":"paragraph","content":[{"type":"text","text":"` + text + `"` + marks + `}]}`
	}
	p := func(text string) string { return line(text, "") }
	image := func(alt string) string {
		return `{"type":"image","attrs":{"name":"00000000000000000000000000000000.png","width":20,"height":20,"alt":"` + alt + `"}}`
	}
	list := func(blocks string) string {
		return `{"type":"bulletList","content":[{"type":"listItem","content":[` + blocks + `]}]}`
	}
	bold, comment := `,"marks":[{"type":"bold"}]`, `,"marks":[{"type":"comment","attrs":{"id":"g"}}]`
	for _, c := range []struct {
		name, before, next string
		keeps              bool
	}{
		{"the same", p("one two"), p("one two"), true},
		{"words added at the end", p("one two"), p("one two three"), true},
		{"words added in the middle", p("one two"), p("one and two"), true},
		{"words added at the start", p("two"), p("one two"), true},
		{"a word typed further", p("one tw"), p("one two"), false},
		{"words added in two places", p("one two three"), p("one x two y three"), false},
		{"a word replaced", p("one two"), p("one three"), false},
		{"a letter removed", p("one two"), p("one tw"), false},
		{"a word removed", p("one two three"), p("one three"), false},
		{"words swapped", p("one two"), p("two one"), false},
		{"everything replaced", p("one two"), p("other text"), false},
		{"everything removed", p("one two"), `{"type":"paragraph"}`, false},
		{"a paragraph added after", p("one"), p("one") + "," + p("two"), true},
		{"a paragraph added before", p("one"), p("zero") + "," + p("one"), true},
		{"a paragraph added between", p("one") + "," + p("two"), p("one") + "," + p("x") + "," + p("two"), true},
		{"a paragraph removed", p("one") + "," + p("two"), p("two"), false},
		{"paragraphs swapped", p("one") + "," + p("two"), p("two") + "," + p("one"), false},
		{"paragraphs joined", p("one") + "," + p("two"), p("one two"), false},
		{"a repeated paragraph removed", p("one") + "," + p("one"), p("one"), false},
		{"an empty paragraph filled", `{"type":"paragraph"}`, p("one"), true},
		{"bold added", p("one"), line("one", bold), false},
		{"bold removed", line("one", bold), p("one"), false},
		{"a comment added", p("one"), line("one", comment), true},
		{"a comment removed", line("one", comment), p("one"), true},
		{"a paragraph made a heading", p("one"), `{"type":"heading","attrs":{"level":1},"content":[{"type":"text","text":"one"}]}`, false},
		{"a heading level", `{"type":"heading","attrs":{"level":1},"content":[{"type":"text","text":"one"}]}`, `{"type":"heading","attrs":{"level":2},"content":[{"type":"text","text":"one"}]}`, false},
		{"a picture removed", p("one") + "," + image("a"), p("one"), false},
		{"a picture description changed", image("a"), image("b"), false},
		{"a picture kept", image("a"), image("a") + "," + p("one"), true},
		{"a list item typed on", list(p("one")), list(p("one more")), true},
		{"a list made paragraphs", list(p("one")), p("one"), false},
		{"code replaced", `{"type":"codeBlock","content":[{"type":"text","text":"x = 1"}]}`, `{"type":"codeBlock","content":[{"type":"text","text":"x = 2"}]}`, false},
	} {
		if got := richdoc.Keeps(validDocument(t, doc(c.next)), validDocument(t, doc(c.before))); got != c.keeps {
			t.Errorf("%s: keeps = %v, want %v", c.name, got, c.keeps)
		}
	}
}
