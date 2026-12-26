package canvasdoc

const (
	MaxTextBytes    = 256 << 10
	MaxBlocks       = 5000
	maxInlines      = 500
	maxInlineRunes  = 10000
	maxReadingRows  = 500
	maxReadingCells = 50
	maxCellRunes    = 4000
)

const (
	StatusOK      = "ok"
	StatusPartial = "partial"
)

const (
	BlockHeading   = "heading"
	BlockParagraph = "paragraph"
	BlockListItem  = "list_item"
	BlockTable     = "table"
	BlockImage     = "image"
)

const (
	NumberDecimal    = "decimal"
	NumberLowerAlpha = "lower_alpha"
	NumberUpperAlpha = "upper_alpha"
	NumberLowerRoman = "lower_roman"
	NumberUpperRoman = "upper_roman"
)

type Inline struct {
	Text   string  `json:"text"`
	Href   *string `json:"href,omitempty"`
	Bold   bool    `json:"bold,omitzero"`
	Italic bool    `json:"italic,omitzero"`
}

type Block struct {
	Type         string       `json:"type"`
	Level        int          `json:"level"`
	Ordered      bool         `json:"ordered"`
	Number       int          `json:"number,omitzero"`
	NumberStyle  string       `json:"number_style,omitzero"`
	Marker       string       `json:"marker,omitzero"`
	Continuation bool         `json:"continuation,omitzero"`
	Inlines      []Inline     `json:"inlines"`
	Rows         [][][]Inline `json:"rows"`
	Image        *Image       `json:"image,omitempty"`
}

type Image struct {
	Name   string  `json:"name"`
	Alt    *string `json:"alt"`
	Width  *int32  `json:"width"`
	Height *int32  `json:"height"`
}

type Reading struct {
	Blocks    []Block `json:"blocks"`
	Truncated bool    `json:"truncated"`
}
