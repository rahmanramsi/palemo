export type CanvasElement = {
  value: string;
  type?: string;
  url?: string;
  groupIds?: string[];
  valueList?: CanvasElement[];
  trList?: { pagingRepeat?: boolean; tdList: { value: CanvasElement[] }[] }[];
  [property: string]: unknown;
};

export type CanvasData = {
  main: CanvasElement[];
  footnotes?: Record<string, CanvasElement[]>;
  endnotes?: Record<string, CanvasElement[]>;
  [band: string]: CanvasElement[] | Record<string, CanvasElement[]> | undefined;
};

export type CanvasDocument = {
  version: string;
  data: CanvasData;
  options: Record<string, unknown>;
};

export type HeadingLevel = "first" | "second" | "third" | "fourth" | "fifth" | "sixth";
export type Alignment = "left" | "center" | "right" | "alignment";
export type ListKind = "ul" | "ol";
export type Zone = "header" | "main" | "footer";
export type PaperDirection = "vertical" | "horizontal";
export type Margins = [top: number, right: number, bottom: number, left: number];
export type CellBorders = "all" | "empty" | "external" | "internal";
export type VerticalAlign = "top" | "middle" | "bottom";

export type RangeStyle = {
  type: string | null;
  undo: boolean;
  redo: boolean;
  font: string;
  size: number;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strikeout: boolean;
  color: string | null;
  highlight: string | null;
  rowFlex: string | null;
  rowMargin: number;
  exactLineHeight?: number;
  minLineHeight?: number;
  level: HeadingLevel | null;
  listType: ListKind | null;
  groupIds: string[] | null;
};

export type WordStyle = {
  heading: HeadingLevel | null;
  font: string;
  size: number;
  bold: boolean;
  italic: boolean;
  color: string | null;
  spaceBefore: number;
  spaceAfter: number;
  lineSpacing?: number | null;
};

export type EditorRange = {
  startIndex: number;
  endIndex: number;
  isCrossRowCol?: boolean;
};

export type EditorOptions = {
  width: number;
  height: number;
  scale: number;
  paperDirection: PaperDirection;
  margins: Margins;
};

export type CanvasCommand = {
  executeMode: (mode: "edit" | "readonly") => void;
  executeUpdateOptions: (options: Record<string, unknown>) => void;
  executeUndo: () => void;
  executeRedo: () => void;
  executeHistoryBatch: (actions: () => void) => void;
  executeWordStyle: (style: WordStyle) => void;
  executeFont: (family: string) => void;
  executeSize: (px: number) => void;
  executeBold: () => void;
  executeItalic: () => void;
  executeUnderline: () => void;
  executeStrikeout: () => void;
  executeColor: (color: string | null) => void;
  executeHighlight: (color: string | null) => void;
  executeRowFlex: (align: Alignment) => void;
  executeRowMargin: (multiple: number) => void;
  executeList: (kind: ListKind | null, style?: string) => void;
  executeListIndent: () => void;
  executeListOutdent: () => void;
  executeIncreaseIndent: () => void;
  executeDecreaseIndent: () => void;
  executeHyperlink: (link: { url: string; valueList: CanvasElement[] }) => void;
  executeEditHyperlink: (url: string) => void;
  executeCancelHyperlink: () => void;
  executeImage: (image: { value: string; width: number; height: number }) => void;
  executePageBreak: () => void;
  executeInsertPageNumberElement: (kind: "pageNo" | "pageCount") => void;
  executeInsertTable: (rows: number, columns: number) => void;
  executeInsertTableTopRow: () => void;
  executeInsertTableBottomRow: () => void;
  executeInsertTableLeftCol: () => void;
  executeInsertTableRightCol: () => void;
  executeDeleteTableRow: () => void;
  executeDeleteTableCol: () => void;
  executeDeleteTable: () => void;
  executeMergeTableCell: () => void;
  executeCancelMergeTableCell: () => void;
  executeTableBorderType: (borders: CellBorders) => void;
  executeTableTdBackgroundColor: (color: string) => void;
  executeTableTdVerticalAlign: (align: VerticalAlign) => void;
  executeSetZone: (zone: Zone) => void;
  executePageScale: (scale: number) => void;
  executePaperDirection: (direction: PaperDirection) => void;
  executeInsertElementList: (elements: CanvasElement[]) => void;
  executeSetPositionContext: (cell: {
    tableId: string;
    startTrIndex: number;
    startTdIndex: number;
    startIndex: number;
    endIndex: number;
  }) => void;
  executeFocus: (at: {
    range?: { startIndex: number; endIndex: number };
    position?: "before" | "after";
  }) => void;
  getOptions: () => EditorOptions;
  getRange: () => EditorRange;
  getRangeText: () => string;
  getRangeContext: () => { isTable: boolean; startElement: CanvasElement } | null;
  getRangeParagraph: () => CanvasElement[] | null;
  getElementList: () => CanvasElement[];
  getIsEditorClipboardText: (text: string) => boolean;
  getValue: () => { version: string; data: CanvasData };
  getValueAsync: () => Promise<{ version: string; data: CanvasData }>;
};

export type CanvasEvents = {
  rangeStyleChange: (style: RangeStyle) => void;
  contentChange: () => void;
  zoneChange: (zone: Zone) => void;
  pageSizeChange: (pages: number) => void;
  pageScaleChange: (scale: number) => void;
};

export type EditorTableCell = {
  value: CanvasElement[];
  colspan: number;
  rowspan: number;
  verticalAlign?: VerticalAlign;
  backgroundColor?: string;
};

type EditorTableRow = { tdList: EditorTableCell[]; pagingRepeat?: boolean };

export type PositionContext = {
  isTable: boolean;
  isImage?: boolean;
  isDirectHit?: boolean;
  index?: number;
  trIndex?: number;
  tdIndex?: number;
};

export type GroupPainter = {
  recordFillInfo: (
    element: CanvasElement,
    x: number,
    y: number,
    width: number,
    height: number,
  ) => void;
  render: (context: CanvasRenderingContext2D) => void;
  clearFillInfo: () => void;
};

export type EditorDraw = {
  invalidateSurroundLayout: () => void;
  render: (options: {
    isCompute?: boolean;
    isSetCursor?: boolean;
    isFocusCursor?: boolean;
    isSubmitHistory?: boolean;
    curIndex?: number;
  }) => void;
  spliceElementList: (
    list: CanvasElement[],
    start: number,
    deleteCount: number,
    items?: CanvasElement[],
  ) => void;
  markDirty: (start: number, end: number) => void;
  flushTypingBatch: () => void;
  getPageList: () => HTMLCanvasElement[];
  getPageNo: () => number;
  getPageRowList: () => { startIndex: number }[][];
  getMainHistoryEpoch: () => number;
  getOriginalElementList: () => CanvasElement[];
  getOriginalMainElementList: () => CanvasElement[];
  getElementList: () => CanvasElement[];
  getPaperDirectionAtIndex: (index: number) => PaperDirection;
  setPaperSize: (width: number, height: number) => void;
  setPaperDirection: (direction: PaperDirection) => void;
  setPaperMargin: (margins: Margins) => void;
  getCursor: () => { drawCursor: (options?: { isFocus?: boolean }) => void };
  getPosition: () => {
    getPositionContext: () => PositionContext;
    getCursorPosition: () => { pageNo: number } | null;
  };
  getGroup: () => GroupPainter;
  getHistoryManager: () => {
    executeDelta: (
      change: { applyForward: () => void; applyBackward: () => void },
      options?: { isMainUnchanged?: boolean },
    ) => void;
  };
  getTextParticle: () => {
    cacheMeasureText: { clear: () => void };
    cacheMeasureBasis: { clear: () => void };
  };
};

export type CanvasEditorInstance = {
  command: CanvasCommand;
  eventBus: {
    on: <K extends keyof CanvasEvents>(event: K, listener: CanvasEvents[K]) => void;
  };
  override: {
    paste?: (event?: ClipboardEvent) => { preventDefault: boolean };
    pasteImage?: (file: Blob) => { preventDefault: boolean };
    drop?: (event: DragEvent) => { preventDefault: boolean };
  };
  draw: EditorDraw;
  register: { langMap: (locale: string, texts: object) => void };
  destroy: () => void;
};

export type CanvasEditorConstructor = new (
  container: HTMLDivElement,
  data: CanvasData,
  options: Record<string, unknown>,
) => CanvasEditorInstance;

type Manifest = { version: string; entry: string; style: string };

const EDITOR_BASE = "/canvas-editor/";
const FILE_NAME = /^[A-Za-z0-9._-]+$/;

export class EditorNotInstalledError extends Error {}

export async function readManifest(fetchFile: typeof fetch = fetch): Promise<Manifest> {
  const response = await fetchFile(`${EDITOR_BASE}manifest.json`);
  const isJson = response.headers.get("Content-Type")?.includes("json") === true;
  if (response.status === 404 || (response.ok && !isJson)) throw new EditorNotInstalledError();
  if (!response.ok) throw new Error(`editor manifest: ${response.status}`);
  const manifest = (await response.json()) as Manifest;
  const names = [manifest.entry, manifest.style].map((path) => path.replace(/^assets\//, ""));
  if (!names.every((name) => FILE_NAME.test(name))) throw new Error("editor manifest: file name");
  return manifest;
}

function addStylesheet(href: string): Promise<void> {
  if (document.querySelector(`link[href="${href}"]`)) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = href;
    link.onload = () => resolve();
    link.onerror = () => {
      link.remove();
      reject(new Error("editor stylesheet"));
    };
    document.head.append(link);
  });
}

let loading: Promise<CanvasEditorConstructor> | null = null;

export function loadCanvasEditor(): Promise<CanvasEditorConstructor> {
  loading ??= (async () => {
    const manifest = await readManifest();
    const entry = EDITOR_BASE + manifest.entry;
    const [library] = await Promise.all([
      import(entry) as Promise<{ default: CanvasEditorConstructor }>,
      addStylesheet(EDITOR_BASE + manifest.style),
    ]);
    return library.default;
  })().catch((error: unknown) => {
    loading = null;
    throw error;
  });
  return loading;
}
