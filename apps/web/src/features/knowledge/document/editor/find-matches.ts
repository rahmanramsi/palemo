import type { Node } from "@tiptap/pm/model";

export type Match = { from: number; to: number };

const LONGEST_QUERY = 200;

export function queryPattern(query: string): RegExp | null {
  const words = query.trim().slice(0, LONGEST_QUERY);
  if (words === "") return null;
  const escaped = words
    .split(/\s+/)
    .map((word) =>
      word.replace(/[.*+?^${}()|[\]\\/-]/g, (char) => `\\u{${char.charCodeAt(0).toString(16)}}`),
    )
    .join("\\s+");
  return new RegExp(escaped, "giu");
}

export type MatchFinder = (doc: Node) => Match[];

export function matchFinder(query: string): MatchFinder {
  const pattern = queryPattern(query);
  const known = new WeakMap<Node, readonly Match[]>();
  const inside = (block: Node): readonly Match[] => {
    const seen = known.get(block);
    if (seen) return seen;
    const text = block.textBetween(0, block.content.size, "\n", "\n");
    const found = pattern
      ? [...text.matchAll(pattern)].map(({ index, 0: hit }) => ({
          from: index,
          to: index + hit.length,
        }))
      : [];
    known.set(block, found);
    return found;
  };
  return (doc) => {
    const all: Match[] = [];
    if (!pattern) return all;
    doc.descendants((node, pos) => {
      if (!node.isTextblock) return true;
      for (const { from, to } of inside(node)) all.push({ from: pos + 1 + from, to: pos + 1 + to });
      return false;
    });
    return all;
  };
}

export function matchAtOrAfter(matches: readonly Match[], pos: number): number {
  let low = 0;
  let high = matches.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if ((matches[middle] as Match).from < pos) low = middle + 1;
    else high = middle;
  }
  return low;
}
