import { createContext, use, useSyncExternalStore } from "react";

import { hasTextSelected } from "@/features/knowledge/canvas/comments/passages";
import type {
  CanvasEditorInstance,
  EditorTableCell,
  RangeStyle,
  Zone,
} from "@/features/knowledge/canvas/editor-library";
import { pageWidth, paperOf, type Paper } from "@/features/knowledge/canvas/paper";

export type ZoomChoice = "auto" | "fit" | number;

export type EditorState = Omit<
  RangeStyle,
  "type" | "exactLineHeight" | "minLineHeight" | "groupIds"
> & {
  textSelected: boolean;
  groupsAtCaret: string;
  fixedLineHeight: boolean;
  inLink: boolean;
  zone: Zone;
  inTable: boolean;
  cellsSelected: boolean;
  cellMerged: boolean;
  cellColor: string | null;
  cellAlign: string;
  headerRow: boolean;
  paper: Paper;
  landscape: boolean;
  page: number;
  pages: number;
  words: number | null;
  scale: number;
  zoom: ZoomChoice;
  addingPicture: boolean;
};

export type EditorStore = {
  get: () => EditorState;
  set: (change: Partial<EditorState>) => void;
  subscribe: (listener: () => void) => () => void;
};

export function createEditorStore(initial: EditorState): EditorStore {
  let state = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => state,
    set: (change) => {
      const keys = Object.keys(change) as (keyof EditorState)[];
      if (keys.every((key) => Object.is(state[key], change[key]))) return;
      state = { ...state, ...change };
      for (const listener of listeners) listener();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export function initialState(paper: Paper, font: string, size: number): EditorState {
  return {
    undo: false,
    redo: false,
    font,
    size,
    bold: false,
    italic: false,
    underline: false,
    strikeout: false,
    color: null,
    highlight: null,
    rowFlex: null,
    rowMargin: 1.21,
    fixedLineHeight: false,
    level: null,
    listType: null,
    textSelected: false,
    groupsAtCaret: "",
    inLink: false,
    zone: "main",
    inTable: false,
    cellsSelected: false,
    cellMerged: false,
    cellColor: null,
    cellAlign: "top",
    headerRow: false,
    paper,
    landscape: paper.paperDirection === "horizontal",
    page: 1,
    pages: 1,
    words: null,
    scale: 1,
    zoom: "auto",
    addingPicture: false,
  };
}

export function tableAtCaret({ draw }: CanvasEditorInstance) {
  const { isTable, index, trIndex, tdIndex } = draw.getPosition().getPositionContext();
  if (!isTable || index === undefined) return null;
  const table = draw.getOriginalElementList()[index];
  const cell = table?.trList?.[trIndex ?? 0]?.tdList[tdIndex ?? 0] as EditorTableCell | undefined;
  return table && cell ? { table, index, cell } : null;
}

export function tableState(editor: CanvasEditorInstance): Partial<EditorState> {
  const found = tableAtCaret(editor);
  if (!found) {
    return { inTable: false, cellsSelected: false, cellMerged: false, headerRow: false };
  }
  const { cell, table } = found;
  return {
    inTable: true,
    cellsSelected: editor.command.getRange().isCrossRowCol === true,
    cellMerged: cell.colspan > 1 || cell.rowspan > 1,
    cellColor: cell.backgroundColor || null,
    cellAlign: cell.verticalAlign ?? "top",
    headerRow: table.trList?.[0]?.pagingRepeat === true,
  };
}

export function stateAtCaret(
  editor: CanvasEditorInstance,
  style: RangeStyle,
  { zone, hasTurnedSections }: { zone: Zone; hasTurnedSections: boolean },
): Partial<EditorState> {
  const { draw, command } = editor;
  const { type, exactLineHeight, minLineHeight, ...shown } = style;
  const { startIndex } = command.getRange();
  const caretPage =
    zone === "main" ? draw.getPosition().getCursorPosition()?.pageNo : draw.getPageNo();
  const direction =
    hasTurnedSections && startIndex >= 0
      ? draw.getPaperDirectionAtIndex(startIndex)
      : command.getOptions().paperDirection;
  return {
    undo: shown.undo,
    redo: shown.redo,
    font: shown.font,
    size: shown.size,
    bold: shown.bold,
    italic: shown.italic,
    underline: shown.underline,
    strikeout: shown.strikeout,
    color: shown.color,
    highlight: shown.highlight,
    rowFlex: shown.rowFlex,
    rowMargin: shown.rowMargin,
    level: shown.level,
    listType: shown.listType,
    textSelected: zone === "main" && hasTextSelected(editor),
    groupsAtCaret: (style.groupIds ?? []).join(" "),
    fixedLineHeight: exactLineHeight !== undefined || minLineHeight !== undefined,
    inLink: type === "hyperlink",
    landscape: direction === "horizontal",
    ...(caretPage === undefined ? {} : { page: caretPage + 1 }),
    ...tableState(editor),
  };
}

export function shownPageWidth(editor: CanvasEditorInstance): number {
  return pageWidth(paperOf(editor.command.getOptions()));
}

export type EditorTools = {
  store: EditorStore;
  editor: CanvasEditorInstance;
  run: (action: (editor: CanvasEditorInstance) => void) => void;
  focusText: () => void;
  textInput: () => HTMLElement | true;
  chooseFont: (family: string) => void;
  insertTable: (rows: number, columns: number) => void;
  insertPicture: (file: File) => void;
  insertPageNumber: (place: Zone | "caret") => void;
  changePaper: (change: Partial<Paper>) => void;
};

export const EditorContext = createContext<EditorTools | null>(null);

export function useEditorTools(): EditorTools {
  const tools = use(EditorContext);
  if (!tools) throw new Error("editor tools outside the document editor");
  return tools;
}

export function useStoreValue<T>(store: EditorStore, read: (state: EditorState) => T): T {
  return useSyncExternalStore(store.subscribe, () => read(store.get()));
}

export function useEditorValue<T>(read: (state: EditorState) => T): T {
  return useStoreValue(useEditorTools().store, read);
}
