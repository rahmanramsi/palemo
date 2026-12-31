import type { Node } from "@tiptap/pm/model";
import type { EditorState, Transaction } from "@tiptap/pm/state";

import { visibleLength } from "@/shared/editor/markdown-content";

export function isBlankDoc(doc: Node): boolean {
  let blank = true;
  doc.descendants((node) => {
    if (node.type.name === "mention" || visibleLength(node.text ?? "") > 0) blank = false;
    return blank;
  });
  return blank;
}

export function replaceDoc(state: EditorState, next: Node): Transaction | null {
  const { doc } = state;
  const from = doc.content.findDiffStart(next.content);
  const end = doc.content.findDiffEnd(next.content);
  if (from === null || !end) return null;
  const overlap = Math.max(0, from - Math.min(end.a, end.b));
  return state.tr
    .replace(from, end.a + overlap, next.slice(from, end.b + overlap))
    .setMeta("addToHistory", false)
    .setMeta("preventUpdate", true);
}
