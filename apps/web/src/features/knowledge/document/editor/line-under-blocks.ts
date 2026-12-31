import { TextSelection } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";

import { lineAfter } from "@/features/knowledge/document/editor/insert-blocks";

export function lineUnderBlocks(view: EditorView, event: MouseEvent) {
  const last = view.dom.lastElementChild;
  const isOutside = event.target === view.dom || event.target === event.currentTarget;
  if (!isOutside || !last || !view.editable || event.button !== 0) return;
  if (event.clientY <= last.getBoundingClientRect().bottom) return;
  const { doc, tr } = view.state;
  if (doc.lastChild?.type.name === "paragraph") {
    tr.setSelection(TextSelection.atEnd(doc));
  } else {
    lineAfter(tr, doc.content.size);
  }
  event.preventDefault();
  view.dispatch(tr);
  view.focus();
}
