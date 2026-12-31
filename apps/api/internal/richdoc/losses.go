package richdoc

type LossEffect string

const (
	Changed LossEffect = "changed"
	Lost    LossEffect = "lost"
)

const (
	LossTextBox         = "text_box"
	LossDrawing         = "drawing"
	LossEquation        = "equation_layout"
	LossRemoteImage     = "remote_image"
	LossImageFormat     = "image_format"
	LossImageEffect     = "image_effect"
	LossImageLink       = "image_link"
	LossNestedTable     = "nested_table"
	LossTableSize       = "table_size"
	LossListLabel       = "list_label"
	LossListLevel       = "list_level"
	LossInternalLink    = "internal_link"
	LossUnsafeLink      = "unsafe_link"
	LossTrackedChanges  = "tracked_changes_accepted"
	LossHeaderFooter    = "header_footer"
	LossParagraphLine   = "paragraph_border"
	LossTextEffect      = "text_effect"
	LossField           = "field_frozen"
	LossNote            = "note_reference"
	LossCommentPosition = "comment_position"
	LossEmbedded        = "embedded_content"
	LossMacros          = "macros"
	LossUnknownMarkup   = "unknown_markup"
	LossHiddenText      = "hidden_text"
	LossUnreadPart      = "unread_part"
	LossMissingText     = "missing_text"
)

type LossKind struct {
	Name   string
	Effect LossEffect
}

var LossKinds = []LossKind{
	{LossTextBox, Changed},
	{LossDrawing, Lost},
	{LossEquation, Changed},
	{LossRemoteImage, Lost},
	{LossImageFormat, Lost},
	{LossImageEffect, Lost},
	{LossImageLink, Lost},
	{LossNestedTable, Changed},
	{LossTableSize, Changed},
	{LossListLabel, Changed},
	{LossListLevel, Changed},
	{LossInternalLink, Lost},
	{LossUnsafeLink, Lost},
	{LossTrackedChanges, Changed},
	{LossHeaderFooter, Lost},
	{LossParagraphLine, Lost},
	{LossTextEffect, Lost},
	{LossField, Changed},
	{LossNote, Changed},
	{LossCommentPosition, Lost},
	{LossEmbedded, Lost},
	{LossMacros, Lost},
	{LossUnknownMarkup, Changed},
	{LossHiddenText, Lost},
	{LossUnreadPart, Lost},
	{LossMissingText, Lost},
}
