package richdoc

import (
	"errors"
	"strings"

	"github.com/palemo/palemo/api/internal/docx"
)

func noteKey(n *node) string {
	return strings.TrimSuffix(n.name, "Reference") + " " + n.attr("id")
}

func (im *importer) noteNumber(reference *node) int {
	key := noteKey(reference)
	im.noteUses[key]++
	if number := im.noteNumbers[key]; number > 0 {
		return number
	}
	im.notes = append(im.notes, reference)
	im.noteNumbers[key] = len(im.notes)
	im.lose(LossNote)
	return len(im.notes)
}

func (im *importer) readNotes(rels map[string]docx.Relationship) ([]Node, error) {
	if len(im.notes) == 0 && len(im.skippedNotes) == 0 {
		return nil, nil
	}
	items := make([]Node, len(im.notes))
	for _, kind := range []string{"footnote", "endnote"} {
		for _, r := range rels {
			if r.Type != kind+"s" || r.External {
				continue
			}
			if err := im.readNotePart(kind, r.Target, items); err != nil {
				return nil, err
			}
		}
	}
	if len(items) == 0 {
		return nil, im.ctx.Err()
	}
	for i := range items {
		items[i].Type = TypeListItem
		if items[i].Content == nil {
			im.lose(LossUnreadPart)
			items[i].Content = []Node{{Type: TypeParagraph}}
		}
	}
	return []Node{{Type: TypeHorizontalRule}, {Type: TypeOrderedList, Content: items}}, im.ctx.Err()
}

func (im *importer) readNotePart(kind, part string, items []Node) error {
	root, err := readPart(im.ctx, im.pkg, part)
	if errors.Is(err, ErrTooComplex) || im.ctx.Err() != nil {
		return err
	}
	rels := im.pkg.Relationships(im.ctx, part)
	for _, n := range root.outermost(kind) {
		key := kind + " " + n.attr("id")
		number, times := im.noteNumbers[key], im.skippedNotes[key]+im.noteUses[key]
		if number > 0 {
			times--
		}
		if times > 0 {
			im.out.Omitted.Text.Add(im.region, n.spoken(), times)
		}
		if number == 0 {
			continue
		}
		im.startPart()
		b := newBuilder(im, rels, noteDepth)
		for _, c := range n.children {
			b.blockAndRest(c)
		}
		if err := im.checkSize(); err != nil {
			return err
		}
		items[number-1].Content = append(items[number-1].Content, noteBlocks(b.finish())...)
	}
	return nil
}

func noteBlocks(list []Node) []Node {
	if list[0].Type != TypeParagraph {
		return append([]Node{{Type: TypeParagraph}}, list...)
	}
	first := &list[0]
	for len(first.Content) > 0 && first.Content[0].Type == TypeText {
		at := &first.Content[0]
		if at.Text = strings.TrimLeft(at.Text, " \t"); at.Text != "" {
			break
		}
		first.Content = first.Content[1:]
	}
	return list
}
