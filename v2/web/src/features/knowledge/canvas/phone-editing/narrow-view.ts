import type {
  CanvasData,
  CanvasDocument,
  CanvasElement,
  Margins,
} from "@/features/knowledge/canvas/editor-library";
import { textArea, type Paper } from "@/features/knowledge/canvas/paper";

type Sized = { [property: string]: unknown };
type Cell = Sized & { value: CanvasElement[] };
type Row = Sized & { tdList: Cell[] };
type Table = Sized & { colgroup: (Sized & { width: number })[]; trList: Row[] };

type Original =
  | { kind: "column"; width: number }
  | { kind: "row"; height: unknown; minHeight: unknown }
  | { kind: "table"; columns: number; width: unknown; height: unknown; translateX: unknown }
  | {
      kind: "image";
      width: unknown;
      height: unknown;
      imgDisplay: unknown;
      imgFloatPosition: unknown;
    }
  | { kind: "line"; element: CanvasElement };
type Kept = { addedId: boolean; original: Original };

const COLUMN_PX = 88;
const SIDE_PX = 16;
const EDGE_PX = 12;
const TEXT_PX = 16;
const PAGE_PX = 1200;
const STORED_ROW_PX = 18;
const STORED_COLUMN_PX = 40;
const SAME_PX = 0.01;
const BREAKS = new Set(["pageBreak", "sectionBreak", "section"]);

export class ViewLeakError extends Error {}

function isSame(a: unknown, b: unknown): boolean {
  return a === b || (typeof a === "number" && typeof b === "number" && Math.abs(a - b) < SAME_PX);
}

function put(target: Sized, property: string, value: unknown) {
  if (value === undefined) delete target[property];
  else target[property] = value;
}

function copyOf<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function listsIn(data: CanvasData): CanvasElement[][] {
  return Object.values(data).flatMap((part) =>
    Array.isArray(part) ? [part] : Object.values(part ?? {}),
  );
}

export function mostColumns(elements: readonly CanvasElement[]): number {
  let most = 0;
  for (const element of elements) {
    if (element.type === "table") {
      most = Math.max(most, (element as unknown as Table).colgroup.length);
    }
  }
  return most;
}

function usualTextSize(data: CanvasData, defaultSize: number): number {
  const letters = new Map<number, number>();
  const count = (list: readonly CanvasElement[]) => {
    for (const element of list) {
      if (!element.type || element.type === "text") {
        const size = typeof element["size"] === "number" ? element["size"] : defaultSize;
        letters.set(size, (letters.get(size) ?? 0) + element.value.length);
      }
      if (element.valueList) count(element.valueList);
    }
  };
  count(data.main);
  return [...letters].sort(([, a], [, b]) => b - a)[0]?.[0] || defaultSize;
}

function paperIn({ options }: CanvasDocument): Paper {
  return {
    width: Number(options["width"] ?? 794),
    height: Number(options["height"] ?? 1123),
    paperDirection: options["paperDirection"] === "horizontal" ? "horizontal" : "vertical",
    margins: (options["margins"] as Margins | undefined) ?? [96, 96, 96, 96],
  };
}

function widthsAfterNewColumns(columns: (number | null)[], room: number): number[] {
  const widths = columns.map((width) => width ?? 0);
  columns.forEach((known, added) => {
    if (known !== null) return;
    widths[added] = STORED_COLUMN_PX;
    const total = widths.reduce((sum, width) => sum + width, 0);
    if (total <= room) return;
    const wide = widths.filter((width) => width > STORED_COLUMN_PX).length;
    const less = (total - room) / wide;
    widths.forEach((width, i) => {
      if (width - less >= STORED_COLUMN_PX) widths[i] = width - less;
    });
  });
  return widths;
}

export type NarrowPaper = Paper & { scale: number };

export class NarrowView {
  readonly document: CanvasDocument;
  readonly room: { width: number; height: number };
  readonly scale: number;
  private readonly kept = new Map<string, Kept>();
  private readonly mark = `view-${crypto.randomUUID()}-`;
  private readonly source: CanvasDocument;
  private readonly sourceIds = new Set<unknown>();
  private columns = 0;

  constructor(source: CanvasDocument, screen: number) {
    this.source = source;
    this.room = textArea(paperIn(source));
    const size = usualTextSize(source.data, Number(source.options["defaultSize"] ?? TEXT_PX));
    this.scale = Math.round(Math.max(1, TEXT_PX / size) * 100) / 100;
    const data = copyOf(source.data);
    for (const list of listsIn(data)) this.enter(list);
    const { scale: _, ...paper } = this.paper(screen);
    this.document = {
      version: source.version,
      data,
      options: {
        ...source.options,
        ...paper,
        pageGap: 0,
        pageMode: "paging",
        justifyDisabled: true,
        header: { ...(source.options["header"] as object | undefined), disabled: true },
        footer: { ...(source.options["footer"] as object | undefined), disabled: true },
      },
    };
  }

  paper(screen: number, columns = this.columns): NarrowPaper {
    const text = Math.floor(screen / this.scale);
    const width = Math.max(text, columns * COLUMN_PX + 2 * SIDE_PX);
    return {
      width,
      height: PAGE_PX,
      paperDirection: "vertical",
      margins: [EDGE_PX, width - text + SIDE_PX, EDGE_PX, SIDE_PX],
      scale: this.scale,
    };
  }

  tableOptions() {
    return {
      defaultTrMinHeight: STORED_ROW_PX,
      tdPadding: [0, 7, 0, 7],
      defaultColMinWidth: COLUMN_PX,
    };
  }

  stored(value: Pick<CanvasDocument, "version" | "data">): CanvasDocument {
    const data = copyOf(value.data);
    for (const list of listsIn(data)) this.leave(list);
    if (JSON.stringify(data).includes(`:"${this.mark}`)) throw new ViewLeakError("view mark");
    return { version: value.version, data, options: this.source.options };
  }

  private keep(target: Sized, original: Original) {
    const addedId = !target["id"];
    if (addedId) target["id"] = `${this.mark}${this.kept.size}`;
    this.kept.set(String(target["id"]), { addedId, original });
  }

  private take(target: Sized): Original | null {
    const id = target["id"];
    const kept = this.kept.get(String(id));
    const isAdded = kept ? kept.addedId : !this.sourceIds.has(id);
    if (id !== undefined && isAdded) delete target["id"];
    return kept?.original ?? null;
  }

  private enter(list: CanvasElement[]) {
    for (const element of list) {
      if (element["id"] !== undefined) this.sourceIds.add(element["id"]);
      if (element.type === "table") this.enterTable(element as unknown as Table);
      else if (element.type === "image") this.enterImage(element);
      else if (element.type === "separator" || BREAKS.has(element.type ?? "")) {
        this.enterLine(element);
      }
      if (element.valueList) this.enter(element.valueList);
    }
  }

  private enterTable(table: Table) {
    this.columns = Math.max(this.columns, table.colgroup.length);
    this.keep(table, {
      kind: "table",
      columns: table.colgroup.length,
      width: table["width"],
      height: table["height"],
      translateX: table["translateX"],
    });
    for (const column of table.colgroup) {
      this.keep(column, { kind: "column", width: column.width });
    }
    for (const row of table.trList) {
      const view = `${this.mark}${this.kept.size}`;
      const original = { height: row["height"], minHeight: row["minHeight"] };
      this.kept.set(view, { addedId: true, original: { kind: "row", ...original } });
      row["view"] = view;
      for (const cell of row.tdList) {
        this.enter(cell.value);
      }
    }
  }

  private enterImage(image: CanvasElement) {
    this.keep(image, {
      kind: "image",
      width: image["width"],
      height: image["height"],
      imgDisplay: image["imgDisplay"],
      imgFloatPosition: image["imgFloatPosition"],
    });
    if (image["imgDisplay"] && image["imgDisplay"] !== "inline") {
      image["imgDisplay"] = "block";
      delete image["imgFloatPosition"];
    }
  }

  private enterLine(line: CanvasElement) {
    const view = `${this.mark}${this.kept.size}`;
    this.kept.set(view, { addedId: true, original: { kind: "line", element: { ...line } } });
    const extension = { ...(line["extension"] as object | undefined), view };
    if (!BREAKS.has(line.type ?? "")) {
      line["extension"] = extension;
      return;
    }
    for (const property of Object.keys(line)) delete line[property];
    Object.assign(line, {
      value: "\n",
      type: "separator",
      dashArray: [2, 6],
      lineWidth: 1,
      extension,
    });
  }

  private leave(list: CanvasElement[]) {
    list.forEach((element, i) => {
      const view = (element["extension"] as { view?: string } | undefined)?.view;
      if (element.type === "table") this.leaveTable(element as unknown as Table);
      else if (element.type === "image") this.leaveImage(element);
      else if (view !== undefined) {
        const line = this.kept.get(view)?.original;
        if (line?.kind !== "line") throw new ViewLeakError("unknown line");
        list[i] = line.element;
        return;
      } else if (element["id"] !== undefined) this.take(element);
      if (element.valueList) this.leave(element.valueList);
    });
  }

  private leaveTable(table: Table) {
    const original = this.take(table);
    const columns = table.colgroup.map((column) => {
      const known = this.take(column);
      return known?.kind === "column" ? known.width : null;
    });
    if (original?.kind === "table") {
      const unchanged =
        columns.length === original.columns && columns.every((width) => width !== null);
      if (unchanged) this.refuseChangedTable(table, columns, original.translateX);
      const widths = widthsAfterNewColumns(columns, this.room.width);
      table.colgroup.forEach((column, i) => {
        column.width = widths[i] ?? column.width;
      });
      put(table, "translateX", original.translateX);
      put(table, "width", original.width);
      put(table, "height", original.height);
    } else {
      this.leaveNewTable(table);
    }
    for (const row of table.trList) {
      const known = this.kept.get(String(row["view"]))?.original;
      const kept = known?.kind === "row" ? known : null;
      delete row["view"];
      delete row["id"];
      put(row, "height", kept ? kept.height : STORED_ROW_PX);
      put(row, "minHeight", kept ? kept.minHeight : STORED_ROW_PX);
      for (const cell of row.tdList) {
        delete cell["id"];
        this.leave(cell.value);
      }
    }
  }

  private refuseChangedTable(table: Table, columns: (number | null)[], translateX: unknown) {
    if (!table.colgroup.every((column, i) => isSame(column.width, columns[i]))) {
      throw new ViewLeakError("table width");
    }
    if (!isSame(table["translateX"] ?? 0, translateX ?? 0)) throw new ViewLeakError("table offset");
  }

  private leaveNewTable(table: Table) {
    const total = table.colgroup.reduce((sum, column) => sum + column.width, 0);
    const equal = table.colgroup.every((column) => isSame(column.width, table.colgroup[0]?.width));
    for (const column of table.colgroup) {
      column.width = equal
        ? Math.max(this.room.width / table.colgroup.length, STORED_COLUMN_PX)
        : (column.width / total) * this.room.width;
    }
    for (const property of ["translateX", "width", "height"]) delete table[property];
  }

  private leaveImage(image: CanvasElement) {
    const original = this.take(image);
    if (original?.kind !== "image") return;
    if (!isSame(image["width"], original.width) || !isSame(image["height"], original.height)) {
      throw new ViewLeakError("image size");
    }
    put(image, "width", original.width);
    put(image, "height", original.height);
    put(image, "imgDisplay", original.imgDisplay);
    put(image, "imgFloatPosition", original.imgFloatPosition);
  }
}
