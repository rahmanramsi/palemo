package richdoc

import (
	"encoding/json/jsontext"
	"encoding/json/v2"
	"errors"
	"fmt"
)

const (
	SchemaVersion = 1
	MaxJSONBytes  = 32 << 20
	MaxNodes      = 200_000
	MaxTextRunes  = 5_000_000
	MaxDepth      = 40

	maxRows         = 5000
	maxColumns      = 63
	maxCoveredCells = 200_000
	maxPictures     = 1000
	maxCommentIDs   = 2000
	maxListStart    = 999_999_999
	maxPicturePixel = 10_000
	maxColumnPixels = 2000
	maxAltRunes     = 500
	maxHeadingLevel = 6
)

var (
	ErrRejected   = errors.New("richdoc: document not allowed")
	ErrTooComplex = errors.New("richdoc: the document has too many elements")
)

type NodeType string

const (
	TypeDoc            NodeType = "doc"
	TypeParagraph      NodeType = "paragraph"
	TypeHeading        NodeType = "heading"
	TypeBulletList     NodeType = "bulletList"
	TypeOrderedList    NodeType = "orderedList"
	TypeListItem       NodeType = "listItem"
	TypeBlockquote     NodeType = "blockquote"
	TypeCodeBlock      NodeType = "codeBlock"
	TypeHorizontalRule NodeType = "horizontalRule"
	TypeImage          NodeType = "image"
	TypeTable          NodeType = "table"
	TypeTableRow       NodeType = "tableRow"
	TypeTableCell      NodeType = "tableCell"
	TypeTableHeader    NodeType = "tableHeader"
	TypeHardBreak      NodeType = "hardBreak"
	TypeText           NodeType = "text"
)

type MarkType string

const (
	MarkBold        MarkType = "bold"
	MarkItalic      MarkType = "italic"
	MarkUnderline   MarkType = "underline"
	MarkStrike      MarkType = "strike"
	MarkCode        MarkType = "code"
	MarkSubscript   MarkType = "subscript"
	MarkSuperscript MarkType = "superscript"
	MarkLink        MarkType = "link"
	MarkTextColor   MarkType = "textColor"
	MarkHighlight   MarkType = "highlight"
	MarkComment     MarkType = "comment"
)

var markAttributes = map[MarkType]string{
	MarkBold: "", MarkItalic: "", MarkUnderline: "", MarkStrike: "", MarkCode: "", MarkSubscript: "", MarkSuperscript: "",
	MarkLink: "href", MarkTextColor: "color", MarkHighlight: "color", MarkComment: "id",
}

type Document struct {
	Schema int  `json:"schema"`
	Doc    Node `json:"doc"`
}

type Node struct {
	Type    NodeType `json:"type"`
	Attrs   *Attrs   `json:"attrs,omitempty"`
	Content []Node   `json:"content,omitempty"`
	Text    string   `json:"text,omitempty"`
	Marks   []Mark   `json:"marks,omitempty"`
}

type Attrs struct {
	TextAlign  string `json:"textAlign,omitzero"`
	Level      int    `json:"level,omitzero"`
	Start      *int   `json:"start,omitzero"`
	Numbering  string `json:"numbering,omitzero"`
	Name       string `json:"name,omitzero"`
	Alt        string `json:"alt,omitzero"`
	Width      int    `json:"width,omitzero"`
	Height     int    `json:"height,omitzero"`
	Colspan    int    `json:"colspan,omitzero"`
	Rowspan    int    `json:"rowspan,omitzero"`
	Colwidth   []int  `json:"colwidth,omitempty"`
	Background string `json:"background,omitzero"`
}

type Mark struct {
	Type  MarkType
	Value string
}

func (m Mark) MarshalJSONTo(enc *jsontext.Encoder) error {
	tokens := []jsontext.Token{jsontext.BeginObject, jsontext.String("type"), jsontext.String(string(m.Type))}
	if name := markAttributes[m.Type]; name != "" {
		tokens = append(tokens, jsontext.String("attrs"), jsontext.BeginObject, jsontext.String(name), jsontext.String(m.Value), jsontext.EndObject)
	}
	for _, token := range append(tokens, jsontext.EndObject) {
		if err := enc.WriteToken(token); err != nil {
			return err
		}
	}
	return nil
}

var noAttrs = &Attrs{}

func (n *Node) attrs() *Attrs {
	if n.Attrs == nil {
		return noAttrs
	}
	return n.Attrs
}

func Empty() Document {
	return Document{Schema: SchemaVersion, Doc: Node{Type: TypeDoc, Content: []Node{{Type: TypeParagraph}}}}
}

func Encode(doc Document) ([]byte, error) {
	raw, err := json.Marshal(doc)
	if err != nil {
		return nil, fmt.Errorf("%w: %w", ErrRejected, err)
	}
	if len(raw) > MaxJSONBytes {
		return nil, ErrTooComplex
	}
	return raw, nil
}
