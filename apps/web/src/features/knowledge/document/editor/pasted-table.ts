import type { Node, Schema } from "@tiptap/pm/model";

import { backgroundOf, cssOf, pixels } from "@/features/knowledge/document/editor/pasted-look";
import {
  MOST_COLUMNS,
  MOST_ROWS,
  regularGrid,
} from "@/features/knowledge/document/editor/table-grid";

const WIDEST_COLUMN = 2000;

type PastedCell = {
  element: Element;
  isHeader: boolean;
  colspan: number;
  rowspan: number;
  width: number | null;
};

const childrenNamed = (parent: Element, ...names: string[]) =>
  [...parent.children].filter((child) => names.includes(child.tagName));

function spanOf(element: Element, name: string, most: number): number {
  const span = Number.parseInt(element.getAttribute(name) ?? "1", 10);
  return span > 0 ? Math.min(span, most) : 1;
}

function widthOf(element: Element): number | null {
  const own = pixels(cssOf(element).get("width")) ?? pixels(element.getAttribute("width"));
  return own === null ? null : Math.min(own, WIDEST_COLUMN);
}

function rowsOf(table: Element): PastedCell[][] {
  const sections = [table, ...childrenNamed(table, "THEAD", "TBODY", "TFOOT")];
  return sections.flatMap((section) =>
    childrenNamed(section, "TR").map((row) =>
      childrenNamed(row, "TD", "TH").map((element) => ({
        element,
        isHeader: element.tagName === "TH" || section.tagName === "THEAD",
        colspan: spanOf(element, "colspan", MOST_COLUMNS + 1),
        rowspan: spanOf(element, "rowspan", MOST_ROWS),
        width: widthOf(element),
      })),
    ),
  );
}

function declaredWidths(table: Element): (number | null)[] {
  const groups = childrenNamed(table, "COLGROUP");
  return [table, ...groups]
    .flatMap((parent) => childrenNamed(parent, "COL"))
    .flatMap((column) =>
      Array.from({ length: spanOf(column, "span", MOST_COLUMNS) }, () => widthOf(column)),
    );
}

export type ReadTable = { table: Node | null; isTooBig: boolean };

export function readTable(
  schema: Schema,
  source: Element,
  readCell: (cell: Element) => Node[],
): ReadTable {
  const rows = rowsOf(source).filter((row) => row.length > 0);
  const isTooWide = rows.some(
    (row) => row.reduce((sum, cell) => sum + cell.colspan, 0) > MOST_COLUMNS,
  );
  if (isTooWide || rows.length > MOST_ROWS) return { table: null, isTooBig: true };
  if (rows.length === 0) return { table: null, isTooBig: false };
  const grid = regularGrid(rows, (cell) => cell);
  const widths = declaredWidths(source);
  for (const { cell, column, colspan } of grid.flat()) {
    if (cell && colspan === 1) widths[column] ??= cell.width;
  }
  const content = grid.map((row) =>
    schema.node(
      "tableRow",
      null,
      row.map(({ cell, column, colspan, rowspan }) => {
        const own = Array.from({ length: colspan }, (_, i) => widths[column + i] ?? 0);
        const attrs = {
          colspan,
          rowspan,
          colwidth: own.some((width) => width > 0) ? own : null,
          background: cell ? backgroundOf(cell.element, cssOf(cell.element)) : null,
        };
        const type = cell?.isHeader ? "tableHeader" : "tableCell";
        return schema.node(type, attrs, cell ? readCell(cell.element) : [schema.node("paragraph")]);
      }),
    ),
  );
  return { table: schema.node("table", null, content), isTooBig: false };
}
