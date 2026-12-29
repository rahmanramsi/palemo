import type {
  CanvasEditorInstance,
  CanvasElement,
} from "@/features/knowledge/canvas/editor-library";
import type { LaidOutPosition } from "@/features/knowledge/canvas/page/page-position";

type CellPlace = { row: number; column: number; at: number; end: number };
export type TextPlace = { at: number; end: number; cell?: CellPlace };

type Row = {
  id?: string;
  pagingRepeat?: boolean;
  tdList: { value: CanvasElement[]; positionList?: LaidOutPosition[] }[];
};
type Edges = { top: number; bottom: number; left: number; right: number };

const PARAGRAPH_START = "\u200b";
const LINE_GAP_PX = 1;

function positionsOf(editor: CanvasEditorInstance): LaidOutPosition[] {
  const position = editor.draw.getPosition() as unknown as {
    getOriginalMainPositionList: () => LaidOutPosition[];
  };
  return position.getOriginalMainPositionList();
}

function isContinued(element: CanvasElement | undefined): boolean {
  return Number(element?.["pagingIndex"] ?? 0) > 0;
}

export function storedIndex(elements: readonly CanvasElement[], shown: number): number {
  let index = -1;
  for (let i = 0; i <= shown && i < elements.length; i++) {
    if (!isContinued(elements[i])) index++;
  }
  return Math.max(0, index);
}

export function shownIndex(elements: readonly CanvasElement[], stored: number): number {
  let index = -1;
  for (let i = 0; i < elements.length; i++) {
    if (!isContinued(elements[i])) index++;
    if (index === stored) return i;
  }
  return Math.max(0, elements.length - 1);
}

type ShownRow = { fragment: number; row: number; content: Row };

function rowsFrom(elements: readonly CanvasElement[], first: number): ShownRow[] {
  const rows: ShownRow[] = [];
  for (let i = first; i === first || isContinued(elements[i]); i++) {
    (elements[i]?.trList as Row[] | undefined)?.forEach((content, row) => {
      if (i === first || !content.pagingRepeat) rows.push({ fragment: i, row, content });
    });
  }
  return rows;
}

function headOf(elements: readonly CanvasElement[], fragment: number): number {
  let head = fragment;
  while (head > 0 && isContinued(elements[head])) head--;
  return head;
}

export function caretPlace(editor: CanvasEditorInstance): TextPlace | null {
  const { command, draw } = editor;
  const { startIndex, endIndex } = command.getRange();
  const elements = draw.getOriginalMainElementList();
  if (startIndex < 0 || draw.getOriginalElementList() !== elements) return null;
  const { isTable, index, trIndex = 0, tdIndex = 0 } = draw.getPosition().getPositionContext();
  if (!isTable || index === undefined) {
    const at = storedIndex(elements, startIndex);
    return { at, end: at + endIndex - startIndex };
  }
  const row = rowsFrom(elements, headOf(elements, index)).findIndex(
    (shown) => shown.fragment === index && shown.row === trIndex,
  );
  const at = storedIndex(elements, index);
  const cell = { row: Math.max(0, row), column: tdIndex, at: startIndex, end: endIndex };
  return { at, end: at, cell };
}

function shownCell(elements: readonly CanvasElement[], place: TextPlace) {
  if (!place.cell) return null;
  const shown = rowsFrom(elements, shownIndex(elements, place.at))[place.cell.row];
  const cell = shown?.content.tdList[place.cell.column];
  return shown && cell ? { ...shown, cell } : null;
}

export function putCaret(editor: CanvasEditorInstance, place: TextPlace) {
  const { command, draw } = editor;
  const elements = draw.getOriginalMainElementList();
  const shown = shownCell(elements, place);
  const tableId = shown ? elements[shown.fragment]?.["id"] : undefined;
  if (shown && place.cell && typeof tableId === "string") {
    const last = shown.cell.value.length - 1;
    const range = {
      startIndex: Math.min(place.cell.at, last),
      endIndex: Math.min(place.cell.end, last),
    };
    command.executeSetPositionContext({
      tableId,
      startTrIndex: shown.row,
      startTdIndex: place.cell.column,
      ...range,
    });
    command.executeFocus({ range });
    return;
  }
  const startIndex = shownIndex(elements, place.at);
  const endIndex = Math.min(elements.length - 1, startIndex + place.end - place.at);
  (
    command as unknown as { executeSetPositionContext: (at: object) => void }
  ).executeSetPositionContext({});
  command.executeFocus({ range: { startIndex, endIndex } });
}

function pageOf(scroller: HTMLElement, pageNo: number): DOMRect | null {
  return scroller.querySelector(`[data-index="${pageNo}"]`)?.getBoundingClientRect() ?? null;
}

function edgesOf(scroller: HTMLElement, position: LaidOutPosition | undefined): Edges | null {
  const page = position ? pageOf(scroller, position.pageNo) : null;
  if (!position || !page) return null;
  const { leftTop, leftBottom } = position.coordinate;
  const right = (position.coordinate as unknown as { rightTop: number[] }).rightTop;
  return {
    top: page.top + (leftTop[1] ?? 0),
    bottom: page.top + (leftBottom[1] ?? 0),
    left: page.left + (leftTop[0] ?? 0),
    right: page.left + (right[0] ?? 0),
  };
}

export function placeEdges(
  editor: CanvasEditorInstance,
  scroller: HTMLElement,
  place: TextPlace,
): Edges | null {
  const elements = editor.draw.getOriginalMainElementList();
  const shown = shownCell(elements, place);
  const position =
    shown && place.cell
      ? shown.cell.positionList?.[Math.min(place.cell.end, shown.cell.value.length - 1)]
      : positionsOf(editor)[shownIndex(elements, place.at) + place.end - place.at];
  return edgesOf(scroller, position);
}

function startOfWord(
  elements: readonly CanvasElement[],
  positions: readonly LaidOutPosition[],
  first: number,
): number {
  const line = positions[first]?.coordinate.leftBottom[1];
  for (let i = first; positions[i]?.coordinate.leftBottom[1] === line; i++) {
    const value = elements[i]?.value;
    if (value === PARAGRAPH_START || value === " ") return i;
  }
  return first;
}

export function firstPlaceBelow(
  editor: CanvasEditorInstance,
  scroller: HTMLElement,
  line: number,
): TextPlace | null {
  const elements = editor.draw.getOriginalMainElementList();
  const positions = positionsOf(editor);
  const isBelow = (position: LaidOutPosition | undefined, pageTop: number, pageNo: number) =>
    position !== undefined &&
    (position.pageNo > pageNo ||
      (position.pageNo === pageNo &&
        pageTop + (position.coordinate.leftTop[1] ?? 0) >= line - LINE_GAP_PX));
  let pageNo = 0;
  let page = pageOf(scroller, 0);
  while (page && page.bottom <= line) page = pageOf(scroller, ++pageNo);
  if (!page) return null;
  for (let i = 0; i < elements.length; i++) {
    const position = positions[i];
    if (!position || position.pageNo < pageNo) continue;
    if (elements[i]?.type === "table") {
      const { top } = page;
      const row = rowsFrom(elements, headOf(elements, i)).findIndex(
        ({ fragment, content }) =>
          fragment === i && isBelow(content.tdList[0]?.positionList?.[0], top, pageNo),
      );
      if (row >= 0) {
        const at = storedIndex(elements, i);
        return { at, end: at, cell: { row, column: 0, at: 0, end: 0 } };
      }
    } else if (isBelow(position, page.top, pageNo)) {
      const at = storedIndex(elements, startOfWord(elements, positions, i));
      return { at, end: at };
    }
  }
  return null;
}
