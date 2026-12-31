import type { Node } from "@tiptap/pm/model";

export function markedRange(doc: Node, id: string): { from: number; to: number } | null {
  let from: number | null = null;
  let to = 0;
  doc.descendants((node, pos) => {
    if (!node.marks.some((mark) => mark.type.name === "comment" && mark.attrs["id"] === id)) return;
    from ??= pos;
    to = pos + node.nodeSize;
  });
  return from === null ? null : { from, to };
}
