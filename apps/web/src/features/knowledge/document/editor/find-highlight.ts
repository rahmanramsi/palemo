import type { EditorView } from "@tiptap/pm/view";

import { matchAtOrAfter, type Match } from "@/features/knowledge/document/editor/find-matches";
import { scrollParentOf } from "@/shared/editor/scroll-edge";

const ALL = "doc-find";
const NOW = "doc-find-now";
const MOST_PAINTED = 600;
const PAST_EDGE_PX = 400;

export const canHighlight = () => typeof CSS !== "undefined" && "highlights" in CSS;

function rangeOf(view: EditorView, { from, to }: Match): Range | null {
  if (to > view.state.doc.content.size) return null;
  const start = view.domAtPos(from, 1);
  const end = view.domAtPos(to, -1);
  const range = document.createRange();
  range.setStart(start.node, start.offset);
  range.setEnd(end.node, end.offset);
  return range;
}

function scrollBox(view: EditorView): {
  parent: HTMLElement | Window;
  top: number;
  bottom: number;
} {
  const parent = scrollParentOf(view.dom);
  if (parent instanceof Window) return { parent, top: 0, bottom: parent.innerHeight };
  const { top, bottom } = parent.getBoundingClientRect();
  return { parent, top, bottom };
}

function posNear(view: EditorView, y: number): number {
  const blocks = view.dom.children;
  let low = 0;
  let high = blocks.length - 1;
  while (low < high) {
    const middle = (low + high) >> 1;
    if ((blocks[middle] as Element).getBoundingClientRect().bottom < y) low = middle + 1;
    else high = middle;
  }
  const block = blocks[low];
  return block ? view.posAtDOM(block, 0) : 0;
}

export function paintMatches(view: EditorView, matches: readonly Match[], current: number) {
  if (!canHighlight()) return;
  const { top, bottom } = scrollBox(view);
  const all = new Highlight();
  const lastPos = posNear(view, bottom + PAST_EDGE_PX);
  const first = Math.max(0, matchAtOrAfter(matches, posNear(view, top - PAST_EDGE_PX)));
  const lastBlockEnd = view.state.doc.resolve(lastPos).after(1);
  for (let i = first; i < matches.length && i < first + MOST_PAINTED; i++) {
    const match = matches[i] as Match;
    if (match.from > lastBlockEnd) break;
    const range = i === current ? null : rangeOf(view, match);
    if (range) all.add(range);
  }
  CSS.highlights.set(ALL, all);
  const now = matches[current];
  const range = now ? rangeOf(view, now) : null;
  if (range) CSS.highlights.set(NOW, new Highlight(range));
  else CSS.highlights.delete(NOW);
}

export function clearMatches() {
  if (!canHighlight()) return;
  CSS.highlights.delete(ALL);
  CSS.highlights.delete(NOW);
}

export function scrollToMatch(view: EditorView, match: Match) {
  const rect = rangeOf(view, match)?.getBoundingClientRect();
  if (!rect) return;
  const { parent, top, bottom } = scrollBox(view);
  const room = (bottom - top) / 4;
  if (rect.top < top + 60 || rect.bottom > bottom - 60) {
    parent.scrollBy({ top: rect.top - top - room });
  }
}
