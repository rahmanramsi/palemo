import type { Node, Schema } from "@tiptap/pm/model";

import { openMarkdown } from "@/shared/editor/from-markdown";

function writtenLength(doc: Node): number {
  let length = 0;
  doc.descendants((node) => {
    if (node.isInline) length += node.nodeSize;
  });
  return length;
}

export function caretAtOffset(schema: Schema, doc: Node, source: string, offset: number): number {
  const before = openMarkdown(schema, source.slice(0, offset));
  let left = before ? writtenLength(before.doc) : offset;
  let caret: number | null = null;
  let last = 1;
  doc.descendants((node, pos) => {
    if (caret !== null) return false;
    if (!node.isTextblock) return true;
    last = pos + 1 + node.content.size;
    if (left <= node.content.size) caret = pos + 1 + left;
    left -= node.content.size;
    return false;
  });
  return caret ?? last;
}

export function typedTail(source: string): { newLine: boolean; text: string } {
  const tail = source.slice(source.trimEnd().length);
  const line = tail.lastIndexOf("\n");
  const newLine = line >= 0 && source.trim() !== "";
  return { newLine, text: line >= 0 ? tail.slice(line + 1) : tail };
}
