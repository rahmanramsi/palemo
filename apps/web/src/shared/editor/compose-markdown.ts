import type { Node } from "@tiptap/pm/model";

import { openMarkdown, type OpenedMarkdown } from "@/shared/editor/from-markdown";
import { isEmptyParagraph } from "@/shared/editor/inline-to-markdown";
import { blockToMarkdown, childrenOf, docToMarkdown } from "@/shared/editor/to-markdown";

type Piece = { text: string; expected: readonly Node[]; origin: number | null };

function matchBlocks(opened: OpenedMarkdown, doc: Node): (number | null)[] {
  const current = childrenOf(doc);
  const origins = current.map((): number | null => null);
  const used = new Set<number>();
  const claim = (at: number, origin: number): boolean => {
    const source = opened.blocks[origin];
    const node = current[at];
    if (!source || !node || used.has(origin) || !source.node.eq(node)) return false;
    origins[at] = origin;
    used.add(origin);
    return true;
  };
  let start = 0;
  while (start < current.length && claim(start, start)) start++;
  let back = 1;
  while (
    current.length - back >= start &&
    claim(current.length - back, opened.blocks.length - back)
  ) {
    back++;
  }
  for (let at = start; at <= current.length - back; at++) {
    for (let origin = start; origin < opened.blocks.length; origin++) if (claim(at, origin)) break;
  }
  return origins;
}

function piecesOf(opened: OpenedMarkdown, doc: Node): Piece[] | null {
  const pieces: Piece[] = [];
  const origins = matchBlocks(opened, doc);
  for (const [i, node] of childrenOf(doc).entries()) {
    const origin = origins[i] ?? null;
    const source = origin === null ? undefined : opened.blocks[origin];
    if (source) {
      const text = opened.source.slice(source.start, source.end);
      pieces.push({ text, expected: [source.node], origin });
      continue;
    }
    if (isEmptyParagraph(node)) continue;
    const text = blockToMarkdown(node);
    const parsed = openMarkdown(doc.type.schema, text);
    if (!parsed) return null;
    pieces.push({ text, expected: parsed.blocks.map((b) => b.node), origin: null });
  }
  return pieces;
}

function joinPieces(opened: OpenedMarkdown, pieces: readonly Piece[]): string {
  let text = "";
  for (const [i, piece] of pieces.entries()) {
    const previous = pieces[i - 1];
    const source = piece.origin === null ? undefined : opened.blocks[piece.origin];
    const before = piece.origin === null ? undefined : opened.blocks[piece.origin - 1];
    if (previous) {
      const adjacent = source && before && previous.origin === (piece.origin ?? 0) - 1;
      text += adjacent ? opened.source.slice(before.end, source.start) : "\n\n";
    } else if (source && piece.origin === 0) {
      text += opened.source.slice(0, source.start);
    }
    text += piece.text;
  }
  const last = pieces.at(-1)?.origin;
  if (last !== undefined && last !== null && last === opened.blocks.length - 1) {
    text += opened.source.slice(opened.blocks[last]?.end);
  }
  return text;
}

function reads(doc: Node, text: string, pieces: readonly Piece[]): boolean {
  const parsed = openMarkdown(doc.type.schema, text);
  const expected = pieces.flatMap((p) => p.expected);
  return (
    parsed !== null &&
    parsed.blocks.length === expected.length &&
    parsed.blocks.every((b, i) => expected[i]?.eq(b.node))
  );
}

export function composeMarkdown(opened: OpenedMarkdown, doc: Node): string {
  if (doc.eq(opened.doc)) return opened.source;
  const pieces = piecesOf(opened, doc);
  if (pieces) {
    const text = joinPieces(opened, pieces);
    if (reads(doc, text, pieces)) return text;
  }
  return docToMarkdown(doc);
}
