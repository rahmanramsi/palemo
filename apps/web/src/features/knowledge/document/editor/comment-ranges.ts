import { Fragment, Slice, type Node } from "@tiptap/pm/model";

export type CommentRange = { id: string; from: number; to: number };

const known = new WeakMap<Node, readonly CommentRange[]>();
const none: readonly CommentRange[] = [];

function rangesInside(block: Node): readonly CommentRange[] {
  const seen = known.get(block);
  if (seen) return seen;
  const found: CommentRange[] = [];
  block.descendants((node, pos) => {
    for (const mark of node.marks) {
      if (mark.type.name !== "comment") continue;
      const id = mark.attrs["id"] as string;
      const open = found.findLast((range) => range.id === id);
      if (open?.to === pos) open.to = pos + node.nodeSize;
      else found.push({ id, from: pos, to: pos + node.nodeSize });
    }
  });
  const ranges = found.length > 0 ? found : none;
  known.set(block, ranges);
  return ranges;
}

export function commentRanges(doc: Node): CommentRange[] {
  const all: CommentRange[] = [];
  doc.forEach((block, offset) => {
    for (const { id, from, to } of rangesInside(block)) {
      all.push({ id, from: offset + 1 + from, to: offset + 1 + to });
    }
  });
  return all;
}

export function commentIdsIn(parent: Node | Fragment): Set<string> {
  const ids = new Set<string>();
  parent.forEach((block) => {
    block.marks.forEach((mark) => {
      if (mark.type.name === "comment") ids.add(mark.attrs["id"] as string);
    });
    rangesInside(block).forEach(({ id }) => ids.add(id));
  });
  return ids;
}

function without(content: Fragment, isKept: (id: string) => boolean): Fragment {
  const nodes: Node[] = [];
  content.forEach((node) => {
    const marks = node.marks.filter(
      (mark) => mark.type.name !== "comment" || isKept(mark.attrs["id"] as string),
    );
    nodes.push(
      node.isText ? node.mark(marks) : node.copy(without(node.content, isKept)).mark(marks),
    );
  });
  return Fragment.fromArray(nodes);
}

export function keepComments(slice: Slice, isKept: (id: string) => boolean): Slice {
  if ([...commentIdsIn(slice.content)].every(isKept)) return slice;
  return new Slice(without(slice.content, isKept), slice.openStart, slice.openEnd);
}
