package canvasdoc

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
	LossNestedTable     = "nested_table"
	LossTableStyle      = "conditional_table_style"
	LossTableSize       = "table_size"
	LossTablePosition   = "table_position"
	LossCellBorder      = "cell_border_style"
	LossCellDirection   = "cell_text_direction"
	LossInternalLink    = "internal_link"
	LossUnsafeLink      = "unsafe_link"
	LossLinkContent     = "link_content"
	LossTrackedChanges  = "tracked_changes_accepted"
	LossSectionLayout   = "section_margins_or_header"
	LossColumns         = "text_columns"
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
	{LossNestedTable, Changed},
	{LossTableStyle, Changed},
	{LossTableSize, Changed},
	{LossTablePosition, Lost},
	{LossCellBorder, Changed},
	{LossCellDirection, Lost},
	{LossInternalLink, Lost},
	{LossUnsafeLink, Lost},
	{LossLinkContent, Changed},
	{LossTrackedChanges, Changed},
	{LossSectionLayout, Lost},
	{LossColumns, Lost},
	{LossParagraphLine, Changed},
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
