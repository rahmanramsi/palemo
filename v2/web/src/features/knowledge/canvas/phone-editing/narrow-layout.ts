import type {
  CanvasEditorInstance,
  CanvasElement,
} from "@/features/knowledge/canvas/editor-library";
import {
  mostColumns,
  type NarrowView,
} from "@/features/knowledge/canvas/phone-editing/narrow-view";
import {
  caretPlace,
  firstPlaceBelow,
  placeEdges,
  putCaret,
  type TextPlace,
} from "@/features/knowledge/canvas/phone-editing/text-place";
import { marksInEditor, markEdges } from "@/features/knowledge/canvas/page/page-position";
import type { KnowledgeReadingBlock } from "@/api/generated/model/knowledgeReadingBlock";
import {
  READING_LINE,
  readingPositionAt,
  readingScrollDelta,
  type ReadingPosition,
} from "@/features/knowledge/phone/reading-position";

const CLEAR_PX = 12;

export function showPlace(editor: CanvasEditorInstance, scroller: HTMLElement, place: TextPlace) {
  const edges = placeEdges(editor, scroller, place);
  if (!edges) return;
  const view = scroller.getBoundingClientRect();
  const below = edges.bottom + CLEAR_PX - view.bottom;
  const above = edges.top - CLEAR_PX - view.top;
  if (above < 0) scroller.scrollTop += above;
  else if (below > 0) scroller.scrollTop += Math.min(below, above);
  const right = edges.right + CLEAR_PX - view.right;
  const left = edges.left - CLEAR_PX - view.left;
  if (left < 0) scroller.scrollLeft += left;
  else if (right > 0) scroller.scrollLeft += Math.min(right, left);
}

export function showCaretLine(editor: CanvasEditorInstance, scroller: HTMLElement) {
  const caret = caretPlace(editor);
  if (caret) showPlace(editor, scroller, caret);
}

export function isShown(
  editor: CanvasEditorInstance,
  scroller: HTMLElement,
  place: TextPlace,
): boolean {
  const edges = placeEdges(editor, scroller, place);
  const view = scroller.getBoundingClientRect();
  return edges !== null && edges.top >= view.top && edges.bottom <= view.bottom;
}

function readingLine(scroller: HTMLElement): number {
  return scroller.getBoundingClientRect().top + READING_LINE;
}

export function topPlace(editor: CanvasEditorInstance, scroller: HTMLElement): TextPlace | null {
  return firstPlaceBelow(editor, scroller, scroller.getBoundingClientRect().top);
}

export function readingPositionIn(
  editor: CanvasEditorInstance,
  scroller: HTMLElement,
  blocks: readonly KnowledgeReadingBlock[],
): ReadingPosition | null {
  const marks = marksInEditor(editor, blocks);
  return readingPositionAt(marks, markEdges(scroller, marks), readingLine(scroller));
}

export function showReadingPosition(
  editor: CanvasEditorInstance,
  scroller: HTMLElement,
  blocks: readonly KnowledgeReadingBlock[],
  position: ReadingPosition,
): boolean {
  const marks = marksInEditor(editor, blocks);
  const last = marks.at(-1);
  if (!last || last.block < position.block) return false;
  const delta = readingScrollDelta(
    marks,
    markEdges(scroller, marks),
    position,
    readingLine(scroller),
  );
  const wanted = scroller.scrollTop + delta;
  scroller.scrollTop = wanted;
  return wanted <= scroller.scrollHeight - scroller.clientHeight;
}

export function columnsShown(editor: CanvasEditorInstance): number {
  return mostColumns(editor.draw.getOriginalMainElementList() as CanvasElement[]);
}

export function fitPaper(
  editor: CanvasEditorInstance,
  scroller: HTMLElement,
  view: NarrowView,
): boolean {
  const { command, draw } = editor;
  const next = view.paper(scroller.clientWidth, columnsShown(editor));
  const now = command.getOptions();
  if (now.width === next.width && now.margins.join() === next.margins.join()) return false;
  draw.flushTypingBatch();
  const caret = caretPlace(editor);
  const anchor =
    caret && isShown(editor, scroller, caret) ? caret : (topPlace(editor, scroller) ?? caret);
  const { top } = scroller.getBoundingClientRect();
  const before = anchor ? placeEdges(editor, scroller, anchor) : null;
  if (now.width !== next.width) draw.setPaperSize(next.width, next.height);
  draw.setPaperMargin(next.margins);
  if (caret) putCaret(editor, caret);
  scroller.scrollLeft = 0;
  const after = anchor ? placeEdges(editor, scroller, anchor) : null;
  if (anchor && before && after) {
    const from = Math.min(before.top - top, scroller.clientHeight / 2);
    scroller.scrollTop += after.top - top - from;
    showPlace(editor, scroller, anchor);
  }
  return true;
}
