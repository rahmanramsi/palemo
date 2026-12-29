import type {
  CanvasEditorInstance,
  CanvasElement,
  HeadingLevel,
  WordStyle,
  Zone,
} from "@/features/knowledge/canvas/editor-library";
import { lineSpacingOf, rowMarginFor } from "@/features/knowledge/canvas/line-spacing";
import { paperOf, textArea, type Paper } from "@/features/knowledge/canvas/paper";
import { tableAtCaret } from "@/features/knowledge/canvas/editor-state";

const PARAGRAPH_START = "\u200b";

export function putCaretInView({ command, draw }: CanvasEditorInstance, page: number) {
  if (command.getRange().startIndex >= 0) return;
  const start = draw.getPageRowList()[page - 1]?.[0]?.startIndex ?? 0;
  command.executeFocus({ range: { startIndex: start, endIndex: start } });
}

function wholeParagraphsSelected({ command }: CanvasEditorInstance): CanvasElement[] | null {
  const paragraphs = command.getRangeParagraph();
  const { startIndex, endIndex } = command.getRange();
  return paragraphs && endIndex - startIndex >= paragraphs.length - 1 ? paragraphs : null;
}

export function applyFont(editor: CanvasEditorInstance, family: string, previous: string) {
  const { command } = editor;
  const paragraphs = wholeParagraphsSelected(editor);
  const spacings = new Set(paragraphs?.map((element) => element["rowMargin"]));
  const fixed = paragraphs?.some(
    (element) => element["exactLineHeight"] ?? element["minLineHeight"],
  );
  command.executeHistoryBatch(() => {
    command.executeFont(family);
    if (spacings.size !== 1 || fixed) return;
    const [rowMargin] = spacings;
    const multiple = typeof rowMargin === "number" ? lineSpacingOf(previous, rowMargin) : 1;
    command.executeRowMargin(rowMarginFor(family, multiple));
  });
}

function givesTableItsOwnPlace({ command, draw }: CanvasEditorInstance): CanvasElement | null {
  const elements = draw.getElementList();
  const at = command.getRange().startIndex;
  const table = elements[at];
  const before = elements[at - 1];
  if (table?.type !== "table") return null;
  const startsParagraph =
    at > 1 && before?.value === PARAGRAPH_START && before["listId"] === undefined;
  if (startsParagraph) {
    draw.spliceElementList(elements, at + 1, 0, [before]);
    draw.spliceElementList(elements, at - 1, 1);
  } else if (elements[at + 1]?.value !== PARAGRAPH_START) {
    const { id: _, ...start } = elements
      .slice(0, at)
      .findLast(({ value }) => value === PARAGRAPH_START) ?? { value: PARAGRAPH_START };
    draw.spliceElementList(elements, at + 1, 0, [start]);
  } else return table;
  draw.render({ curIndex: at, isSetCursor: false, isSubmitHistory: true });
  return table;
}

export function insertTable(editor: CanvasEditorInstance, rows: number, columns: number) {
  const { command } = editor;
  let table: CanvasElement | null = null;
  command.executeHistoryBatch(() => {
    command.executeInsertTable(rows, columns);
    table = givesTableItsOwnPlace(editor);
  });
  const tableId = (table as CanvasElement | null)?.["id"];
  if (typeof tableId !== "string") return;
  const caret = { startIndex: 0, endIndex: 0 };
  command.executeSetPositionContext({ tableId, startTrIndex: 0, startTdIndex: 0, ...caret });
  command.executeFocus({ range: caret });
}

function startNextWordsAsHeading({ command, draw }: CanvasEditorInstance, level: HeadingLevel) {
  const { startIndex, endIndex } = command.getRange();
  const elements = draw.getElementList();
  const start = elements[startIndex];
  const next = elements[startIndex + 1];
  const isEmptyParagraph =
    startIndex === endIndex &&
    start?.value === PARAGRAPH_START &&
    (next === undefined || next.value === PARAGRAPH_START);
  if (!isEmptyParagraph) return;
  const titleId = crypto.randomUUID();
  const mark = () => {
    start["level"] = level;
    start["titleId"] = titleId;
  };
  mark();
  draw.getHistoryManager().executeDelta({
    applyForward: mark,
    applyBackward: () => {
      delete start["level"];
      delete start["titleId"];
    },
  });
}

export function applyStyle(editor: CanvasEditorInstance, style: WordStyle) {
  const { command } = editor;
  command.executeHistoryBatch(() => {
    command.executeWordStyle(style);
    if (style.heading) startNextWordsAsHeading(editor, style.heading);
  });
}

export function toggleHeaderRow(editor: CanvasEditorInstance) {
  const found = tableAtCaret(editor);
  if (!found) return;
  const { draw } = editor;
  const elements = draw.getOriginalElementList();
  const pagingId = found.table["pagingId"];
  const index =
    pagingId === undefined
      ? found.index
      : elements.findIndex((element) => element["pagingId"] === pagingId);
  const first = elements[index]?.trList?.[0];
  if (!first) return;
  first.pagingRepeat = first.pagingRepeat !== true;
  draw.markDirty(index, index);
  draw.render({ isSetCursor: false, isSubmitHistory: true });
}

export function insertPageNumber({ command, draw }: CanvasEditorInstance, place: Zone | "caret") {
  if (place !== "caret") {
    command.executeSetZone(place);
    const elements = draw.getElementList();
    const end = Math.max(0, elements.length - 1);
    command.executeFocus({ range: { startIndex: end, endIndex: end } });
    if (
      elements.some((element) => element.value.trim() !== "" && element.value !== PARAGRAPH_START)
    ) {
      command.executeInsertElementList([{ value: "\n" }]);
    }
  }
  command.executeInsertPageNumberElement("pageNo");
}

function applyPaper({ command, draw }: CanvasEditorInstance, next: Paper) {
  const now = paperOf(command.getOptions());
  if (now.width !== next.width || now.height !== next.height) {
    draw.setPaperSize(next.width, next.height);
  }
  if (now.margins.join() !== next.margins.join()) draw.setPaperMargin(next.margins);
  if (now.paperDirection !== next.paperDirection) draw.setPaperDirection(next.paperDirection);
}

export function changePaper(
  editor: CanvasEditorInstance,
  { paperDirection, ...change }: Partial<Paper>,
  onApplied: () => void,
) {
  const { command, draw } = editor;
  draw.flushTypingBatch();
  const before = paperOf(command.getOptions());
  if (paperDirection) command.executePaperDirection(paperDirection);
  const after = { ...paperOf(command.getOptions()), ...change };
  applyPaper(editor, after);
  onApplied();
  if (JSON.stringify(before) === JSON.stringify(after)) return;
  const goTo = (paper: Paper) => () => {
    applyPaper(editor, paper);
    onApplied();
  };
  draw
    .getHistoryManager()
    .executeDelta(
      { applyForward: goTo(after), applyBackward: goTo(before) },
      { isMainUnchanged: true },
    );
}

export function fittedPicture(
  { command }: CanvasEditorInstance,
  { width, height }: { width: number; height: number },
): { width: number; height: number } {
  const room = textArea(paperOf(command.getOptions()));
  const ratio = Math.min(1, room.width / width, room.height / height);
  return { width: Math.round(width * ratio), height: Math.round(height * ratio) };
}

export function visiblePage({ draw }: CanvasEditorInstance, view: DOMRect): number {
  const pages = draw.getPageList();
  const middle = view.top + view.height / 2;
  let low = 0;
  let high = pages.length - 1;
  while (low < high) {
    const probe = (low + high + 1) >> 1;
    const top = pages[probe]?.getBoundingClientRect().top ?? Infinity;
    if (top <= middle) low = probe;
    else high = probe - 1;
  }
  return low + 1;
}
