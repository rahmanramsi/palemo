import { selectionCell, isInTable } from "@tiptap/pm/tables";
import type { EditorView } from "@tiptap/pm/view";

import { blockAtCaret } from "@/features/knowledge/document/editor/move-block";
import { unitOf, type Unit } from "@/shared/editor/blocks";

const NEAR_TOP_PX = 4;
const NEAR_BOTTOM_PX = 5;

export type Box = { top: number; left: number; width: number; height: number };

export function boxIn(root: HTMLElement, element: Element): Box {
  const own = element.getBoundingClientRect();
  const base = root.getBoundingClientRect();
  return {
    top: own.top - base.top,
    left: own.left - base.left,
    width: own.width,
    height: own.height,
  };
}

export function blockElements(view: EditorView): Element[] {
  return [...view.dom.children].filter(
    (element) => !element.classList.contains("ProseMirror-gapcursor"),
  );
}

function firstEndingAfter(blocks: readonly Element[], y: number): number {
  let low = 0;
  let high = blocks.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if ((blocks[middle] as Element).getBoundingClientRect().bottom < y) low = middle + 1;
    else high = middle;
  }
  return low;
}

export function blockIndexAt(blocks: readonly Element[], y: number): number | null {
  const index = firstEndingAfter(blocks, y - NEAR_BOTTOM_PX);
  const block = blocks[index];
  return block && block.getBoundingClientRect().top - NEAR_TOP_PX <= y ? index : null;
}

export function dropIndexAt(blocks: readonly Element[], y: number): number {
  let low = 0;
  let high = blocks.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    const { top, height } = (blocks[middle] as Element).getBoundingClientRect();
    if (top + height / 2 <= y) low = middle + 1;
    else high = middle;
  }
  return low;
}

export function unitAt(view: EditorView, index: number): Unit | null {
  const { doc } = view.state;
  if (index >= doc.childCount) return null;
  let pos = 0;
  for (let i = 0; i < index; i++) pos += doc.child(i).nodeSize;
  return unitOf(doc, pos);
}

export const isBlankUnit = ({ node }: Unit) =>
  node.type.name === "paragraph" && node.content.size === 0;

export type CaretSpots = { blank: Box | null; cell: Box | null; table: Box | null };
export const noSpots: CaretSpots = { blank: null, cell: null, table: null };

export function caretSpots(view: EditorView, root: HTMLElement): CaretSpots {
  const { state } = view;
  if (isInTable(state)) {
    const cell = view.nodeDOM(selectionCell(state).pos);
    const table = cell instanceof HTMLElement ? cell.closest(".doc-table") : null;
    if (!(cell instanceof HTMLElement) || !table) return noSpots;
    return { blank: null, cell: boxIn(root, cell), table: boxIn(root, table) };
  }
  const unit = state.selection.empty ? blockAtCaret(state) : null;
  const dom = unit && isBlankUnit(unit) ? view.nodeDOM(unit.pos) : null;
  return dom instanceof HTMLElement ? { ...noSpots, blank: boxIn(root, dom) } : noSpots;
}

const areSameBoxes = (a: Box | null, b: Box | null) =>
  a === b ||
  (a !== null &&
    b !== null &&
    a.top === b.top &&
    a.left === b.left &&
    a.width === b.width &&
    a.height === b.height);

export const areSameSpots = (a: CaretSpots, b: CaretSpots) =>
  areSameBoxes(a.blank, b.blank) && areSameBoxes(a.cell, b.cell) && areSameBoxes(a.table, b.table);
