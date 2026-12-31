import { Extension, type Editor } from "@tiptap/core";

import { moveUnitBy, unitAtSelection } from "@/shared/editor/blocks";

function moveBlock(step: -1 | 1) {
  return ({ editor }: { editor: Editor }): boolean => {
    const unit = unitAtSelection(editor.state);
    const tr = unit ? moveUnitBy(editor.state, unit, step) : null;
    if (tr) editor.view.dispatch(tr);
    return true;
  };
}

export const blockShortcuts = Extension.create({
  name: "blockShortcuts",
  addKeyboardShortcuts: () => ({
    "Alt-Shift-ArrowUp": moveBlock(-1),
    "Alt-Shift-ArrowDown": moveBlock(1),
  }),
});
