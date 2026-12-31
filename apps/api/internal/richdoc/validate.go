package richdoc

import (
	"bytes"
	"encoding/json/jsontext"
	"errors"
	"fmt"
	"io"
	"regexp"
	"slices"
	"strings"
	"unicode/utf8"

	"github.com/palemo/palemo/api/internal/docx"
)

type Checked struct {
	Document Document
	Groups   []string
	Pictures []string
	Nodes    int
}

var (
	pictureName   = regexp.MustCompile(`^[0-9a-f]{32}\.(png|jpg|gif|webp)$`)
	colorValue    = regexp.MustCompile(`^#[0-9a-f]{6}$`)
	commentID     = regexp.MustCompile(`^[A-Za-z0-9_-]{1,64}$`)
	alignments    = namesOf("center", "right", "justify")
	numberings    = namesOf("lower-alpha", "upper-alpha", "lower-roman", "upper-roman")
	inheritedName = namesOf("__proto__", "constructor", "prototype", "hasOwnProperty", "isPrototypeOf", "propertyIsEnumerable", "toString",
		"toLocaleString", "valueOf", "__defineGetter__", "__defineSetter__", "__lookupGetter__", "__lookupSetter__")
)

func namesOf(names ...string) map[string]bool {
	out := make(map[string]bool, len(names))
	for _, name := range names {
		out[name] = true
	}
	return out
}

func ValidPictureName(name string) bool { return pictureName.MatchString(name) }

func ValidGroup(id string) bool { return commentID.MatchString(id) && !inheritedName[id] }

type nodeKind struct {
	content  func(NodeType) bool
	empty    bool
	attrs    map[string]bool
	required string
}

func isBlock(t NodeType) bool {
	switch t {
	case TypeParagraph, TypeHeading, TypeBulletList, TypeOrderedList, TypeBlockquote, TypeCodeBlock, TypeHorizontalRule, TypeImage:
		return true
	}
	return false
}

func isInline(t NodeType) bool { return t == TypeText || t == TypeHardBreak }

func only(want NodeType) func(NodeType) bool { return func(t NodeType) bool { return t == want } }

var cellAttrs = namesOf("colspan", "rowspan", "colwidth", "background")

var nodeKinds = map[NodeType]nodeKind{
	TypeDoc:            {content: func(t NodeType) bool { return t == TypeTable || isBlock(t) }},
	TypeParagraph:      {content: isInline, empty: true, attrs: namesOf("textAlign")},
	TypeHeading:        {content: isInline, empty: true, attrs: namesOf("level", "textAlign"), required: "level"},
	TypeBulletList:     {content: only(TypeListItem)},
	TypeOrderedList:    {content: only(TypeListItem), attrs: namesOf("start", "numbering")},
	TypeListItem:       {content: isBlock},
	TypeBlockquote:     {content: isBlock},
	TypeCodeBlock:      {content: only(TypeText), empty: true},
	TypeHorizontalRule: {empty: true},
	TypeImage:          {empty: true, attrs: namesOf("name", "alt", "width", "height"), required: "name"},
	TypeTable:          {content: only(TypeTableRow)},
	TypeTableRow:       {content: func(t NodeType) bool { return t == TypeTableCell || t == TypeTableHeader }},
	TypeTableCell:      {content: isBlock, attrs: cellAttrs},
	TypeTableHeader:    {content: isBlock, attrs: cellAttrs},
	TypeHardBreak:      {empty: true},
	TypeText:           {empty: true},
}

type reader struct {
	dec      *jsontext.Decoder
	stack    []Node
	nodes    int
	runes    int
	covered  int
	pictures map[string]bool
	groups   map[string]bool
	marks    []Mark
	marked   map[Mark]int
}

func Validate(raw []byte) (Checked, error) {
	if len(raw) > MaxJSONBytes {
		return Checked{}, fmt.Errorf("%w: larger than %d bytes", ErrRejected, MaxJSONBytes)
	}
	r := &reader{dec: jsontext.NewDecoder(bytes.NewReader(raw)), pictures: map[string]bool{}, groups: map[string]bool{}, marked: map[Mark]int{}}
	doc, err := r.document()
	if err != nil {
		return Checked{}, fmt.Errorf("%w: %w", ErrRejected, err)
	}
	return Checked{Document: doc, Groups: sortedKeys(r.groups), Pictures: sortedKeys(r.pictures), Nodes: r.nodes}, nil
}

func sortedKeys(m map[string]bool) []string {
	out := make([]string, 0, len(m))
	for k := range m {
		out = append(out, k)
	}
	slices.Sort(out)
	return out
}

func (r *reader) document() (Document, error) {
	var out Document
	found := false
	err := r.object(func(name string) error {
		switch name {
		case "schema":
			var err error
			out.Schema, err = r.integer(SchemaVersion, SchemaVersion)
			return err
		case "doc":
			found = true
			if err := r.node(1); err != nil {
				return err
			}
			out.Doc = r.stack[0]
			return nil
		}
		return fmt.Errorf("member %q", name)
	})
	if err != nil {
		return Document{}, err
	}
	if out.Schema == 0 || !found || out.Doc.Type != TypeDoc {
		return Document{}, errors.New("schema or doc missing")
	}
	if _, err := r.dec.ReadToken(); !errors.Is(err, io.EOF) {
		return Document{}, errors.New("content after the document")
	}
	return out, nil
}

func (r *reader) object(member func(name string) error) error {
	if r.dec.PeekKind() != '{' {
		return r.unexpected("an object")
	}
	if _, err := r.dec.ReadToken(); err != nil {
		return err
	}
	for r.dec.PeekKind() != '}' {
		name, err := r.dec.ReadToken()
		if err != nil {
			return err
		}
		if err := member(name.String()); err != nil {
			return err
		}
	}
	_, err := r.dec.ReadToken()
	return err
}

func (r *reader) array(entry func() error) error {
	if r.dec.PeekKind() != '[' {
		return r.unexpected("an array")
	}
	if _, err := r.dec.ReadToken(); err != nil {
		return err
	}
	if r.dec.PeekKind() == ']' {
		return errors.New("empty array")
	}
	for r.dec.PeekKind() != ']' {
		if err := entry(); err != nil {
			return err
		}
	}
	_, err := r.dec.ReadToken()
	return err
}

func (r *reader) unexpected(want string) error {
	if _, err := r.dec.ReadToken(); err != nil {
		return err
	}
	return fmt.Errorf("%s: not %s", r.dec.StackPointer(), want)
}

func (r *reader) string() (string, error) {
	if r.dec.PeekKind() != '"' {
		return "", r.unexpected("a string")
	}
	tok, err := r.dec.ReadToken()
	if err != nil {
		return "", err
	}
	return tok.String(), nil
}

func (r *reader) integer(low, high int) (int, error) {
	if r.dec.PeekKind() != '0' {
		return 0, r.unexpected("a number")
	}
	tok, err := r.dec.ReadToken()
	if err != nil {
		return 0, err
	}
	text := tok.String()
	n := 0
	for _, c := range []byte(text) {
		if c < '0' || c > '9' || n > high {
			return 0, fmt.Errorf("number %.20s", text)
		}
		n = n*10 + int(c-'0')
	}
	if n < low || n > high {
		return 0, fmt.Errorf("number %.20s", text)
	}
	return n, nil
}

func (r *reader) node(depth int) error {
	if depth > MaxDepth {
		return errors.New("nested too deep")
	}
	if r.nodes++; r.nodes > MaxNodes {
		return errors.New("too many nodes")
	}
	var n Node
	hasText, hasAttrs := false, false
	var given map[string]bool
	first := len(r.stack)
	err := r.object(func(name string) error {
		var err error
		switch name {
		case "type":
			var kind string
			kind, err = r.string()
			n.Type = NodeType(kind)
		case "attrs":
			hasAttrs = true
			n.Attrs, given, err = r.nodeAttrs()
		case "content":
			err = r.array(func() error { return r.node(depth + 1) })
			n.Content = slices.Clone(r.stack[first:])
			r.release(first)
		case "text":
			hasText = true
			n.Text, err = r.string()
		case "marks":
			n.Marks, err = r.markList()
		default:
			err = fmt.Errorf("member %q", name)
		}
		return err
	})
	if err != nil {
		return err
	}
	if hasAttrs && len(given) == 0 {
		return errors.New("empty attrs")
	}
	if err := r.check(&n, given, hasText); err != nil {
		return fmt.Errorf("%.32q: %w", n.Type, err)
	}
	r.stack = append(r.stack, n)
	return nil
}

func (r *reader) release(first int) {
	clear(r.stack[first:])
	r.stack = r.stack[:first]
}

func (r *reader) nodeAttrs() (*Attrs, map[string]bool, error) {
	a, given := &Attrs{}, make(map[string]bool, 2)
	err := r.object(func(name string) error {
		given[name] = true
		var err error
		switch name {
		case "textAlign":
			a.TextAlign, err = r.oneOf(alignments)
		case "level":
			a.Level, err = r.integer(1, maxHeadingLevel)
		case "start":
			var start int
			start, err = r.integer(0, maxListStart)
			if err == nil && start == 1 {
				err = errors.New("default start")
			}
			a.Start = &start
		case "numbering":
			a.Numbering, err = r.oneOf(numberings)
		case "name":
			if a.Name, err = r.string(); err == nil && !ValidPictureName(a.Name) {
				err = errors.New("picture name")
			}
		case "alt":
			if a.Alt, err = r.string(); err == nil && (a.Alt == "" || utf8.RuneCountInString(a.Alt) > maxAltRunes || strings.ContainsFunc(a.Alt, forbiddenInLine)) {
				err = errors.New("alt")
			}
		case "width":
			a.Width, err = r.integer(1, maxPicturePixel)
		case "height":
			a.Height, err = r.integer(1, maxPicturePixel)
		case "colspan":
			a.Colspan, err = r.integer(2, maxColumns)
		case "rowspan":
			a.Rowspan, err = r.integer(2, maxRows)
		case "colwidth":
			err = r.array(func() error {
				width, err := r.integer(0, maxColumnPixels)
				if a.Colwidth = append(a.Colwidth, width); len(a.Colwidth) > maxColumns {
					return errors.New("too many column widths")
				}
				return err
			})
		case "background":
			a.Background, err = r.color()
		default:
			err = fmt.Errorf("attribute %q", name)
		}
		return err
	})
	return a, given, err
}

func (r *reader) oneOf(allowed map[string]bool) (string, error) {
	s, err := r.string()
	if err == nil && !allowed[s] {
		err = fmt.Errorf("value %.40q", s)
	}
	return s, err
}

func (r *reader) color() (string, error) {
	s, err := r.string()
	if err == nil && !colorValue.MatchString(s) {
		err = fmt.Errorf("color %.40q", s)
	}
	return s, err
}

func (r *reader) markList() ([]Mark, error) {
	r.marks = r.marks[:0]
	err := r.array(func() error {
		m, err := r.mark()
		if err != nil {
			return err
		}
		key := Mark{Type: m.Type}
		if m.Type == MarkComment {
			key = m
		}
		if r.marked[key] == r.nodes {
			return fmt.Errorf("mark %q twice", m.Type)
		}
		r.marked[key] = r.nodes
		r.marks = append(r.marks, m)
		return nil
	})
	return slices.Clone(r.marks), err
}

func (r *reader) mark() (Mark, error) {
	var m Mark
	given := ""
	err := r.object(func(name string) error {
		switch name {
		case "type":
			kind, err := r.string()
			m.Type = MarkType(kind)
			return err
		case "attrs":
			return r.object(func(name string) error {
				if given != "" {
					return errors.New("too many mark attributes")
				}
				given = name
				var err error
				m.Value, err = r.string()
				return err
			})
		}
		return fmt.Errorf("member %q", name)
	})
	if err != nil {
		return Mark{}, err
	}
	want, known := markAttributes[m.Type]
	if !known || want != given {
		return Mark{}, fmt.Errorf("mark %.32q", m.Type)
	}
	switch m.Type {
	case MarkLink:
		if !docx.ValidHref(m.Value) {
			return Mark{}, errors.New("link address")
		}
	case MarkTextColor, MarkHighlight:
		if !colorValue.MatchString(m.Value) {
			return Mark{}, errors.New("mark color")
		}
	case MarkComment:
		if !ValidGroup(m.Value) {
			return Mark{}, errors.New("comment id")
		}
		if r.groups[m.Value] = true; len(r.groups) > maxCommentIDs {
			return Mark{}, errors.New("too many comments")
		}
	}
	return m, nil
}

func forbiddenInLine(c rune) bool { return c < ' ' && c != '\t' || c == 0x7f }

func forbiddenInCode(c rune) bool { return c != '\n' && forbiddenInLine(c) }

func (r *reader) check(n *Node, given map[string]bool, hasText bool) error {
	kind, known := nodeKinds[n.Type]
	if !known {
		return errors.New("node type")
	}
	for name := range given {
		if !kind.attrs[name] {
			return fmt.Errorf("attribute %q", name)
		}
	}
	if kind.required != "" && !given[kind.required] {
		return fmt.Errorf("attribute %q missing", kind.required)
	}
	if n.Marks != nil && !isInline(n.Type) {
		return errors.New("marks outside text")
	}
	if hasText != (n.Type == TypeText) {
		return errors.New("text")
	}
	if len(n.Content) == 0 && !kind.empty {
		return errors.New("content missing")
	}
	for i := range n.Content {
		if kind.content == nil || !kind.content(n.Content[i].Type) {
			return fmt.Errorf("contains %q", n.Content[i].Type)
		}
	}
	switch n.Type {
	case TypeText:
		return r.checkText(n)
	case TypeCodeBlock:
		return checkCode(n)
	case TypeParagraph, TypeHeading:
		return checkLine(n)
	case TypeListItem:
		if n.Content[0].Type != TypeParagraph {
			return errors.New("does not start with a paragraph")
		}
	case TypeImage:
		if r.pictures[n.Attrs.Name] = true; len(r.pictures) > maxPictures {
			return errors.New("too many pictures")
		}
	case TypeTableCell, TypeTableHeader:
		if a := n.attrs(); a.Colwidth != nil && len(a.Colwidth) != max(a.Colspan, 1) {
			return errors.New("column widths")
		}
	case TypeTable:
		covered, err := checkGrid(n.Content)
		if r.covered += covered; r.covered > maxCoveredCells {
			return errors.New("too many merged cells")
		}
		return err
	}
	return nil
}

func (r *reader) checkText(n *Node) error {
	if n.Text == "" {
		return errors.New("empty text")
	}
	if r.runes += utf8.RuneCountInString(n.Text); r.runes > MaxTextRunes {
		return errors.New("too much text")
	}
	if strings.ContainsFunc(n.Text, forbiddenInCode) {
		return errors.New("control character")
	}
	return nil
}

func checkCode(n *Node) error {
	for i := range n.Content {
		if n.Content[i].Marks != nil {
			return errors.New("marks in code")
		}
	}
	return nil
}

func checkLine(n *Node) error {
	for i := range n.Content {
		if strings.Contains(n.Content[i].Text, "\n") {
			return errors.New("line break in text")
		}
	}
	return nil
}

func (n *Node) columns() int { return max(n.attrs().Colspan, 1) }

func (n *Node) rows() int { return max(n.attrs().Rowspan, 1) }

func checkGrid(rows []Node) (covered int, err error) {
	if len(rows) > maxRows {
		return 0, errors.New("too many rows")
	}
	width := 0
	for i := range rows[0].Content {
		width += rows[0].Content[i].columns()
	}
	if width > maxColumns {
		return 0, errors.New("too many columns")
	}
	var below [maxColumns]int
	for at := range rows {
		column := 0
		skip := func() {
			for column < width && below[column] > 0 {
				below[column]--
				covered++
				column++
			}
		}
		for i := range rows[at].Content {
			skip()
			cell := &rows[at].Content[i]
			if cell.rows() > len(rows)-at {
				return covered, errors.New("a cell reaches past the last row")
			}
			covered += cell.columns() - 1
			for range cell.columns() {
				if column >= width || below[column] > 0 {
					return covered, errors.New("cells overlap or a row is too long")
				}
				below[column] = cell.rows() - 1
				column++
			}
		}
		if skip(); column != width {
			return covered, errors.New("a row is too short")
		}
	}
	return covered, nil
}
