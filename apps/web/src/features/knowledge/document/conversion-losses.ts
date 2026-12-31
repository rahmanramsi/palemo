import { msg } from "@lingui/core/macro";
import type { MessageDescriptor } from "@lingui/core";

const lossLabels: Record<string, MessageDescriptor> = {
  text_box: msg`Text boxes`,
  drawing: msg`Drawings and charts`,
  equation_layout: msg`Equations`,
  remote_image: msg`Pictures from the internet`,
  image_format: msg`Pictures in an unsupported format`,
  image_effect: msg`Picture effects`,
  nested_table: msg`Tables inside tables`,
  conditional_table_style: msg`Table styles`,
  table_size: msg`Large tables`,
  table_position: msg`Table positions`,
  cell_border_style: msg`Cell border styles`,
  cell_text_direction: msg`Rotated text in cells`,
  internal_link: msg`Links inside the document`,
  unsafe_link: msg`Unsafe links`,
  link_content: msg`Pictures and objects in links`,
  tracked_changes_accepted: msg`Tracked changes`,
  section_margins_or_header: msg`Margins and headers per section`,
  text_columns: msg`Text columns`,
  paragraph_border: msg`Paragraph borders`,
  text_effect: msg`Text effects`,
  field_frozen: msg`Automatic fields`,
  note_reference: msg`Footnote references`,
  comment_position: msg`Comment positions`,
  embedded_content: msg`Embedded files`,
  macros: msg`Macros`,
  unknown_markup: msg`Unsupported elements`,
  hidden_text: msg`Hidden text`,
  unread_part: msg`Unreadable parts`,
  missing_text: msg`Missing characters`,
};

const OTHER_LOSS = msg`Other content`;

export const knownLossCodes = Object.keys(lossLabels);

export function lossLabel(code: string): MessageDescriptor {
  return lossLabels[code] ?? OTHER_LOSS;
}
