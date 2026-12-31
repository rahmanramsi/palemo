package richdoc

import "strings"

const MaxTextBytes = 256 << 10

func Text(d Document) string {
	var out strings.Builder
	writeText(&d.Doc, &out)
	return strings.TrimSpace(strings.ToValidUTF8(out.String(), ""))
}

func writeText(n *Node, out *strings.Builder) {
	room := MaxTextBytes - out.Len() - 1
	if room <= 0 {
		return
	}
	switch n.Type {
	case TypeText:
		out.WriteString(n.Text[:min(len(n.Text), room)])
		return
	case TypeHardBreak:
		out.WriteByte(' ')
		return
	case TypeImage:
		alt := n.attrs().Alt
		out.WriteString(alt[:min(len(alt), room)])
	}
	before := out.Len()
	for i := range n.Content {
		writeText(&n.Content[i], out)
	}
	switch n.Type {
	case TypeParagraph, TypeHeading, TypeCodeBlock, TypeImage:
		if out.Len() > before || n.Type == TypeImage && n.attrs().Alt != "" {
			out.WriteByte('\n')
		}
	}
}
