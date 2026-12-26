import type { KnowledgeReadingBlock } from "@/api/generated/model/knowledgeReadingBlock";
import type { KnowledgeReadingNumberStyle } from "@/api/generated/model/knowledgeReadingNumberStyle";

export type ListEntry = { block: KnowledgeReadingBlock; index: number };
export type ListItemNode = ListEntry & {
  value: number | undefined;
  more: ListEntry[];
  children: ListNode[];
};
export type ListNode = {
  ordered: boolean;
  numberStyle: KnowledgeReadingNumberStyle | undefined;
  start: number | undefined;
  items: ListItemNode[];
};

function lastNumber(list: ListNode): number | undefined {
  return list.items.at(-1)?.block.number;
}

function goesOn(list: ListNode, block: KnowledgeReadingBlock): boolean {
  if (list.ordered !== block.ordered || list.numberStyle !== block.number_style) return false;
  return block.number === undefined || block.number > (lastNumber(list) ?? 0);
}

export function listTree(entries: readonly ListEntry[]): ListNode[] {
  const root: ListNode[] = [];
  const open: { level: number; lists: ListNode[] }[] = [];
  let previous: ListItemNode | undefined;
  for (const entry of entries) {
    const { level, ordered, number, number_style: numberStyle, continuation } = entry.block;
    if (continuation && previous) {
      previous.more.push(entry);
      continue;
    }
    while (open.length > 1 && level < (open.at(-1)?.level ?? 0)) open.pop();
    let current = open.at(-1);
    if (!current) {
      current = { level, lists: root };
      open.push(current);
    } else if (level < current.level) {
      current.level = level;
    } else if (level > current.level) {
      const parent = current.lists.at(-1)?.items.at(-1);
      if (parent) {
        current = { level, lists: parent.children };
        open.push(current);
      }
    }
    const last = current.lists.at(-1);
    const item: ListItemNode = { ...entry, value: undefined, more: [], children: [] };
    if (last && goesOn(last, entry.block)) {
      if (number !== undefined && number !== (lastNumber(last) ?? Number.NaN) + 1)
        item.value = number;
      last.items.push(item);
    } else {
      current.lists.push({ ordered, numberStyle, start: number, items: [item] });
    }
    previous = item;
  }
  return root;
}

const ROMAN: readonly (readonly [number, string])[] = [
  [1000, "m"],
  [900, "cm"],
  [500, "d"],
  [400, "cd"],
  [100, "c"],
  [90, "xc"],
  [50, "l"],
  [40, "xl"],
  [10, "x"],
  [9, "ix"],
  [5, "v"],
  [4, "iv"],
  [1, "i"],
];

function roman(number: number): string {
  let rest = number;
  let text = "";
  for (const [value, digits] of ROMAN) {
    text += digits.repeat(Math.floor(rest / value));
    rest %= value;
  }
  return text;
}

function shownMarker(block: KnowledgeReadingBlock): string {
  if (block.marker) return block.marker;
  if (!block.number) return "";
  const isRoman = block.number_style?.endsWith("_roman") ?? false;
  return `${isRoman ? roman(block.number) : block.number}.`;
}

const NARROW = /[\s.,:;()[\]ijl|'-]/u;
const WIDE = /[\p{Lu}mw]/u;
const GAP = 0.6;

export function markerWidth(list: ListNode): number {
  let widest = 0;
  for (const { block } of list.items) {
    let width = GAP;
    for (const character of shownMarker(block)) {
      width += NARROW.test(character) ? 0.4 : WIDE.test(character) ? 1.3 : 1;
    }
    widest = Math.max(widest, width);
  }
  return Math.round(widest * 10) / 10;
}
