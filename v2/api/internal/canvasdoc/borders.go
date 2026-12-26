package canvasdoc

import "math"

const (
	eighthsPerPixel   = 6
	thinLine          = 1.05
	thinLineEighths   = 4
	maxBorderWidth    = 16
	maxBorderDistance = 42
)

type borderLine struct {
	set     bool
	visible bool
	color   string
	width   float64
	style   string
}

var lineStyles = map[string]string{
	"single": "", "thick": "", "double": "double", "dotted": "dotted", "dashed": "dashed", "dashSmallGap": "dashed",
	"dotDash": "dashed", "dotDotDash": "dashed", "triple": "double",
}

func readLine(n *node) (borderLine, bool) {
	if n == nil {
		return borderLine{}, true
	}
	kind := n.val()
	if kind == "nil" || kind == "none" {
		return borderLine{set: true}, true
	}
	style, exact := lineStyles[kind]
	line := borderLine{set: true, visible: true, color: hexColor(n.attr("color")), style: style}
	if v, ok := n.number("sz"); ok && v/eighthsPerPixel > thinLine {
		line.width = round(min(v/eighthsPerPixel, maxBorderWidth))
	}
	return line, exact && kind != "triple"
}

func (l borderLine) side() *BorderSide {
	if !l.visible {
		return nil
	}
	return &BorderSide{Color: l.color, Width: l.width, Style: l.style}
}

func (im *importer) paragraphBorder(n *node) *ParagraphBorder {
	out := &ParagraphBorder{}
	padding := [4]float64{}
	exact := true
	for _, side := range []struct {
		name   string
		target **BorderSide
		pad    *float64
	}{
		{"top", &out.Top, &padding[0]}, {"right", &out.Right, &padding[1]}, {"bottom", &out.Bottom, &padding[2]}, {"left", &out.Left, &padding[3]},
		{"between", &out.Between, nil},
	} {
		border := n.child(side.name)
		line, known := readLine(border)
		exact = exact && known
		*side.target = line.side()
		if v, ok := border.number("space"); ok && line.visible && side.pad != nil {
			*side.pad = round(min(max(v, 0)*pixelsPerPoint, maxBorderDistance))
		}
	}
	if bar, _ := readLine(n.child("bar")); bar.visible || !exact {
		im.lose(LossParagraphLine)
	}
	if out.empty() {
		return nil
	}
	if padding != [4]float64{} {
		out.Padding = &padding
	}
	return out
}

func (b *ParagraphBorder) empty() bool {
	return b.Top == nil && b.Bottom == nil && b.Left == nil && b.Right == nil && b.Between == nil
}

func lineEighths(width float64) int {
	if width <= thinLine {
		return thinLineEighths
	}
	return int(math.Round(width * eighthsPerPixel))
}
