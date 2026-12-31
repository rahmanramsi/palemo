import type { Editor } from "@tiptap/core";
import { NodeSelection, type EditorState } from "@tiptap/pm/state";

import { moveUnitBy, unitOf, type Unit } from "@/shared/editor/blocks";

export function blockAtCaret({
  doc,
  selection,
}: Pick<EditorState, "doc" | "selection">): Unit | null {
  const { $from } = selection;
  if ($from.depth === 0) {
    return selection instanceof NodeSelection ? unitOf(doc, selection.from) : null;
  }
  return unitOf(doc, $from.before(1));
}

export function moveBlockAtCaret(editor: Editor, step: -1 | 1): boolean {
  const unit = blockAtCaret(editor.state);
  const tr = unit ? moveUnitBy(editor.state, unit, step) : null;
  if (tr) editor.view.dispatch(tr);
  return true;
}
