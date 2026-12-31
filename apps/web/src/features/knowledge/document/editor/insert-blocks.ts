import { Fragment, type Node, type ResolvedPos } from "@tiptap/pm/model";
import { NodeSelection, Selection, TextSelection, type Transaction } from "@tiptap/pm/state";

type Spot = { from: number; to: number };

const isBlank = (node: Node) => node.type.name === "paragraph" && node.content.size === 0;

function spotAt($pos: ResolvedPos, blocks: Fragment, topOnly: boolean): Spot {
  for (let depth = topOnly ? Math.min(1, $pos.depth) : $pos.depth; depth > 0; depth--) {
    const parent = $pos.node(depth - 1);
    const index = $pos.index(depth - 1);
    const spot = { from: $pos.before(depth), to: $pos.after(depth) };
    if (isBlank($pos.node(depth)) && parent.canReplace(index, index + 1, blocks)) return spot;
    if (parent.canReplace(index + 1, index + 1, blocks)) return { from: spot.to, to: spot.to };
  }
  return { from: $pos.pos, to: $pos.pos };
}

export function insertBlocks(
  tr: Transaction,
  nodes: readonly Node[],
  { at, topOnly = false }: { at?: number; topOnly?: boolean } = {},
): number {
  const { selection } = tr;
  const isNode = selection instanceof NodeSelection && selection.node.isBlock;
  const blocks = Fragment.fromArray([...nodes]);
  const $pos = at === undefined ? selection.$to : tr.doc.resolve(at);
  const isBetween =
    !$pos.parent.isTextblock && $pos.parent.canReplace($pos.index(), $pos.index(), blocks);
  const spot =
    (isNode || at !== undefined) && isBetween
      ? { from: $pos.pos, to: $pos.pos }
      : spotAt($pos, blocks, topOnly);
  tr.replaceWith(spot.from, spot.to, blocks);
  return spot.from;
}

export function lineAfter(tr: Transaction, end: number) {
  const next = tr.doc.resolve(end).nodeAfter;
  if (!next?.isTextblock) {
    const paragraph = tr.doc.type.schema.nodes["paragraph"]?.create();
    if (paragraph) tr.insert(end, paragraph);
  }
  tr.setSelection(TextSelection.create(tr.doc, end + 1));
}

export function caretInside(tr: Transaction, pos: number) {
  tr.setSelection(Selection.near(tr.doc.resolve(pos + 1), 1));
}
