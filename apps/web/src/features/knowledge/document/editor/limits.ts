import type { Fragment, Node } from "@tiptap/pm/model";
import { TableMap } from "@tiptap/pm/tables";

import { MOST_COLUMNS, MOST_ROWS } from "@/features/knowledge/document/editor/table-grid";

const MOST = {
  nodes: 200_000,
  characters: 5_000_000,
  depth: 40,
  pictures: 1000,
  covered: 200_000,
  comments: 2000,
  bytes: 32 * 1024 * 1024,
};
const BYTES_PER_NODE = 40;
export const DEEPEST_LINE = MOST.depth - 2;

type Size = {
  nodes: number;
  characters: number;
  depth: number;
  pictures: Set<string>;
  covered: number;
  comments: Set<string>;
  bytes: number;
  hasHugeTable: boolean;
};

function addSize(content: Fragment | Node, depth: number, size: Size) {
  content.forEach((node) => {
    size.nodes++;
    size.depth = Math.max(size.depth, depth);
    const text = node.text ?? "";
    size.characters += text.length;
    size.bytes += BYTES_PER_NODE + text.length + node.marks.length * BYTES_PER_NODE;
    for (const mark of node.marks) {
      if (mark.type.name === "comment") size.comments.add(mark.attrs["id"] as string);
    }
    if (node.type.name === "image") {
      size.pictures.add(String(node.attrs["name"] ?? node.attrs["source"]));
    }
    if (node.type.name === "table") {
      const { width, height } = TableMap.get(node);
      size.covered += width * height;
      size.hasHugeTable ||= width > MOST_COLUMNS || height > MOST_ROWS;
    }
    if (!node.isLeaf) addSize(node, depth + 1, size);
  });
}

export function fitsLimits(doc: Node, added: Fragment, depthAtCaret: number): boolean {
  const size: Size = {
    nodes: 1,
    characters: 0,
    depth: 0,
    pictures: new Set(),
    covered: 0,
    comments: new Set(),
    bytes: 0,
    hasHugeTable: false,
  };
  addSize(doc, 2, size);
  const depthBefore = size.depth;
  size.depth = 0;
  addSize(added, 1, size);
  const isDeeper = size.depth + depthAtCaret > Math.max(MOST.depth, depthBefore);
  return (
    !isDeeper &&
    !size.hasHugeTable &&
    size.nodes <= MOST.nodes &&
    size.characters <= MOST.characters &&
    size.pictures.size <= MOST.pictures &&
    size.covered <= MOST.covered &&
    size.comments.size <= MOST.comments &&
    size.bytes <= MOST.bytes
  );
}
