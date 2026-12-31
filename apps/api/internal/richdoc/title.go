package richdoc

import (
	"strings"

	"github.com/palemo/palemo/api/internal/doctext"
)

func (im *Imported) DropRepeatedTitle(title string) {
	blocks := im.Document.Doc.Content
	title = strings.Join(strings.Fields(title), " ")
	if title == "" || len(blocks) == 0 || blocks[0].Type != TypeParagraph && blocks[0].Type != TypeHeading {
		return
	}
	var line strings.Builder
	for _, n := range blocks[0].Content {
		if n.Type != TypeText {
			return
		}
		for _, m := range n.Marks {
			if m.Type == MarkComment || m.Type == MarkLink {
				return
			}
		}
		line.WriteString(n.Text)
	}
	if !strings.EqualFold(strings.Join(strings.Fields(line.String()), " "), title) {
		return
	}
	im.Omitted.Text.Add(doctext.Main, line.String(), 1)
	if im.Document.Doc.Content = blocks[1:]; len(blocks) == 1 {
		im.Document.Doc.Content = []Node{{Type: TypeParagraph}}
	}
}
