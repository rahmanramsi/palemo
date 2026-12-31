package richdoc

import (
	"reflect"
	"slices"
	"strings"
	"unicode"
)

func Keeps(next, before Document) bool { return keepsNode(&next.Doc, &before.Doc) }

func keepsNode(next, before *Node) bool {
	if next.Type != before.Type || !reflect.DeepEqual(next.attrs(), before.attrs()) {
		return false
	}
	if isTextBlock(before.Type) {
		return keepsWords(wordsOf(next), wordsOf(before))
	}
	if before.Type != TypeDoc && len(before.Content) == 0 {
		return true
	}
	at := 0
	for i := range before.Content {
		for at < len(next.Content) && !keepsNode(&next.Content[at], &before.Content[i]) {
			at++
		}
		if at == len(next.Content) {
			return false
		}
		at++
	}
	return true
}

type word struct {
	text  string
	marks string
}

func keepsWords(next, before []word) bool {
	if len(next) < len(before) {
		return false
	}
	start := 0
	for start < len(before) && next[start] == before[start] {
		start++
	}
	for i := 1; i <= len(before)-start; i++ {
		if next[len(next)-i] != before[len(before)-i] {
			return false
		}
	}
	return true
}

func wordsOf(block *Node) []word {
	var out []word
	for i := range block.Content {
		n := &block.Content[i]
		marks := lookOf(n.Marks)
		if n.Type != TypeText {
			out = append(out, word{text: "\n" + string(n.Type), marks: marks})
			continue
		}
		for text := n.Text; text != ""; {
			space := unicode.IsSpace([]rune(text[:min(len(text), 4)])[0])
			end := strings.IndexFunc(text, func(r rune) bool { return unicode.IsSpace(r) != space })
			if end < 0 {
				end = len(text)
			}
			piece := word{text: text[:end], marks: marks}
			text = text[end:]
			if last := len(out) - 1; last >= 0 && out[last].marks == marks && joins(out[last].text, piece.text) {
				out[last].text += piece.text
			} else {
				out = append(out, piece)
			}
		}
	}
	return out
}

func joins(a, b string) bool {
	return !strings.HasPrefix(a, "\n") && !strings.HasPrefix(b, "\n") && strings.TrimSpace(a) == "" == (strings.TrimSpace(b) == "")
}

func lookOf(marks []Mark) string {
	looks := make([]string, 0, len(marks))
	for _, m := range marks {
		if m.Type != MarkComment {
			looks = append(looks, string(m.Type)+"="+m.Value)
		}
	}
	slices.Sort(looks)
	return strings.Join(looks, "\x00")
}
