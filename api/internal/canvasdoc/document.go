package canvasdoc

const (
	TypeText        = "text"
	TypeImage       = "image"
	TypeTable       = "table"
	TypeHyperlink   = "hyperlink"
	TypeSuperscript = "superscript"
	TypeSubscript   = "subscript"
	TypeSeparator   = "separator"
	TypePageBreak   = "pageBreak"
	TypeLineBreak   = "lineBreak"
	TypeSection     = "sectionBreak"
	TypeTab         = "tab"
	TypeTitle       = "title"
	TypeList        = "list"
	TypeNoteRef     = "noteRef"
)

const (
	zeroWidth      = "\u200b"
	paragraphStart = "\n"
)

type Document struct {
	Version string  `json:"version"`
	Data    Data    `json:"data"`
	Options Options `json:"options"`
}

type Data struct {
	Header      []Element            `json:"header,omitempty"`
	HeaderFirst []Element            `json:"headerFirst,omitempty"`
	HeaderEven  []Element            `json:"headerEven,omitempty"`
	Main        []Element            `json:"main"`
	Footer      []Element            `json:"footer,omitempty"`
	FooterFirst []Element            `json:"footerFirst,omitempty"`
	FooterEven  []Element            `json:"footerEven,omitempty"`
	Footnotes   map[string][]Element `json:"footnotes,omitempty"`
	Endnotes    map[string][]Element `json:"endnotes,omitempty"`
}

type Options struct {
	Width          float64     `json:"width,omitzero"`
	Height         float64     `json:"height,omitzero"`
	PaperDirection string      `json:"paperDirection,omitempty"`
	Margins        *[4]float64 `json:"margins,omitempty"`
	DefaultFont    string      `json:"defaultFont,omitempty"`
	DefaultSize    float64     `json:"defaultSize,omitzero"`
	Header         *Band       `json:"header,omitempty"`
	Footer         *Band       `json:"footer,omitempty"`
}

type Band struct {
	Top              float64 `json:"top,omitzero"`
	Bottom           float64 `json:"bottom,omitzero"`
	FirstPageEnabled bool    `json:"firstPageEnabled,omitzero"`
	OddEvenEnabled   bool    `json:"oddEvenEnabled,omitzero"`
}

type Element struct {
	ID    string `json:"id,omitempty"`
	Type  string `json:"type,omitempty"`
	Value string `json:"value"`

	Font      string  `json:"font,omitempty"`
	Size      float64 `json:"size,omitzero"`
	Bold      *bool   `json:"bold,omitempty"`
	Italic    bool    `json:"italic,omitzero"`
	Underline *bool   `json:"underline,omitempty"`
	Strikeout bool    `json:"strikeout,omitzero"`
	Color     string  `json:"color,omitempty"`
	Highlight string  `json:"highlight,omitempty"`

	Paragraph

	Level   string `json:"level,omitempty"`
	TitleID string `json:"titleId,omitempty"`

	ListID           string `json:"listId,omitempty"`
	ListType         string `json:"listType,omitempty"`
	ListStyle        string `json:"listStyle,omitempty"`
	ListLevel        int    `json:"listLevel,omitzero"`
	ListFormat       string `json:"listFormat,omitempty"`
	ListNumberStyle  string `json:"listNumberStyle,omitempty"`
	ListBulletChar   string `json:"listBulletChar,omitempty"`
	ListStartValue   int    `json:"listStartValue,omitzero"`
	ListWrap         bool   `json:"listWrap,omitzero"`
	ListContinuation bool   `json:"listContinuation,omitzero"`

	ValueList []Element `json:"valueList,omitempty"`
	URL       string    `json:"url,omitempty"`

	Width            float64        `json:"width,omitzero"`
	Height           float64        `json:"height,omitzero"`
	ImgDisplay       string         `json:"imgDisplay,omitempty"`
	ImgFloatPosition *FloatPosition `json:"imgFloatPosition,omitempty"`

	Colgroup    []Column   `json:"colgroup,omitempty"`
	TrList      []TableRow `json:"trList,omitempty"`
	BorderType  string     `json:"borderType,omitempty"`
	BorderColor string     `json:"borderColor,omitempty"`

	DashArray []float64 `json:"dashArray,omitempty"`
	LineWidth float64   `json:"lineWidth,omitzero"`

	SectionBreakType string `json:"sectionBreakType,omitempty"`
	PaperDirection   string `json:"paperDirection,omitempty"`

	PageNumberKind   string `json:"pageNumberKind,omitempty"`
	PageNumberFormat string `json:"pageNumberFormat,omitempty"`

	NoteID   string `json:"noteId,omitempty"`
	NoteType string `json:"noteType,omitempty"`

	GroupIDs   []string   `json:"groupIds,omitempty"`
	TranslateX float64    `json:"translateX,omitzero"`
	Extension  *Extension `json:"extension,omitempty"`
}

type Extension struct {
	Alt       string `json:"alt,omitempty"`
	WordStyle string `json:"wordStyle,omitempty"`
}

type Paragraph struct {
	RowFlex          string    `json:"rowFlex,omitempty"`
	RowMargin        *float64  `json:"rowMargin,omitempty"`
	ExactLineHeight  float64   `json:"exactLineHeight,omitzero"`
	MinLineHeight    float64   `json:"minLineHeight,omitzero"`
	Indent           float64   `json:"indent,omitzero"`
	RightIndent      float64   `json:"rightIndent,omitzero"`
	FirstLineIndent  float64   `json:"firstLineIndent,omitzero"`
	TabStops         []TabStop `json:"tabStops,omitempty"`
	SpaceBefore      float64   `json:"spaceBefore,omitzero"`
	SpaceAfter       float64   `json:"spaceAfter,omitzero"`
	ParagraphShading string    `json:"paragraphShading,omitempty"`
	KeepWithNext     bool      `json:"keepWithNext,omitzero"`
	KeepLines        bool      `json:"keepLines,omitzero"`
	PageBreakBefore  bool      `json:"pageBreakBefore,omitzero"`
	Contextual       bool      `json:"contextualSpacing,omitzero"`
	WidowControl     *bool     `json:"widowControl,omitempty"`

	ParagraphBorder *ParagraphBorder `json:"paragraphBorder,omitempty"`
}

type ParagraphBorder struct {
	Top     *BorderSide `json:"top,omitempty"`
	Bottom  *BorderSide `json:"bottom,omitempty"`
	Left    *BorderSide `json:"left,omitempty"`
	Right   *BorderSide `json:"right,omitempty"`
	Between *BorderSide `json:"between,omitempty"`
	Padding *[4]float64 `json:"padding,omitempty"`
}

type BorderSide struct {
	Color string  `json:"color,omitempty"`
	Width float64 `json:"width,omitzero"`
	Style string  `json:"style,omitempty"`
}

type TabStop struct {
	Position float64 `json:"position"`
	Type     string  `json:"type"`
	Leader   string  `json:"leader,omitempty"`
}

type FloatPosition struct {
	X             float64  `json:"x"`
	Y             float64  `json:"y"`
	PageNo        int      `json:"pageNo,omitzero"`
	AnchorOffsetX *float64 `json:"anchorOffsetX,omitempty"`
	AnchorOffsetY *float64 `json:"anchorOffsetY,omitempty"`
	AlignX        string   `json:"alignX,omitempty"`
	AlignY        string   `json:"alignY,omitempty"`
	RelativeFromX string   `json:"relativeFromX,omitempty"`
	RelativeFromY string   `json:"relativeFromY,omitempty"`
	WrapType      string   `json:"wrapType,omitempty"`
	WrapText      string   `json:"wrapText,omitempty"`
	CellOffsetX   *float64 `json:"cellOffsetX,omitempty"`
	CellOffsetY   *float64 `json:"cellOffsetY,omitempty"`
	DistTop       float64  `json:"distTop,omitzero"`
	DistRight     float64  `json:"distRight,omitzero"`
	DistBottom    float64  `json:"distBottom,omitzero"`
	DistLeft      float64  `json:"distLeft,omitzero"`
}

type Column struct {
	ID           string  `json:"id,omitempty"`
	Width        float64 `json:"width"`
	MinimumWidth float64 `json:"minimumWidth,omitzero"`
}

type TableRow struct {
	ID            string      `json:"id,omitempty"`
	Height        float64     `json:"height"`
	MinHeight     float64     `json:"minHeight,omitzero"`
	MinimumHeight float64     `json:"minimumHeight,omitzero"`
	PagingRepeat  bool        `json:"pagingRepeat,omitzero"`
	TdList        []TableCell `json:"tdList"`
}

type TableCell struct {
	ID              string      `json:"id,omitempty"`
	Colspan         int         `json:"colspan"`
	Rowspan         int         `json:"rowspan"`
	Value           []Element   `json:"value"`
	VerticalAlign   string      `json:"verticalAlign,omitempty"`
	BackgroundColor string      `json:"backgroundColor,omitempty"`
	BorderTypes     []string    `json:"borderTypes,omitzero"`
	BorderColor     string      `json:"borderColor,omitempty"`
	BorderWidth     float64     `json:"borderWidth,omitzero"`
	BorderStyle     string      `json:"borderStyle,omitempty"`
	Padding         *[4]float64 `json:"padding,omitempty"`
}

const (
	a4Width            = 794
	a4Height           = 1123
	normalMargin       = 96
	bandDistance       = 47
	newDocumentFont    = "Calibri"
	newDocumentPoints  = 11
	newDocumentPixels  = newDocumentPoints * pixelsPerPoint
	portraitDirection  = "vertical"
	landscapeDirection = "horizontal"
)

func Empty() Document {
	doc := Document{Version: EditorVersion, Options: Options{Width: a4Width, Height: a4Height, PaperDirection: portraitDirection,
		Margins:     &[4]float64{normalMargin, normalMargin, normalMargin, normalMargin},
		DefaultFont: newDocumentFont, DefaultSize: round(newDocumentPixels),
		Header: &Band{Top: bandDistance}, Footer: &Band{Bottom: bandDistance}}}
	first := Element{Font: newDocumentFont, Size: round(newDocumentPixels)}
	(&paragraphProps{}).applyLines(&first.Paragraph, first.Font, first.Size)
	doc.Data.Main = []Element{first}
	return doc
}
