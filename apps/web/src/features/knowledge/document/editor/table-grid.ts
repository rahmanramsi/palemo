export const MOST_ROWS = 5000;
export const MOST_COLUMNS = 63;

export type Spans = { colspan: number; rowspan: number };

type Placed<Cell> = { cell: Cell | null; column: number; colspan: number; rowspan: number };

function width<Cell>(rows: readonly (readonly Cell[])[], spansOf: (cell: Cell) => Spans): number {
  const below: number[] = [];
  let widest = 1;
  for (const cells of rows) {
    let column = 0;
    const next = below.map((left) => Math.max(0, left - 1));
    for (const cell of cells) {
      while ((below[column] ?? 0) > 0) column++;
      const { colspan, rowspan } = spansOf(cell);
      for (let i = 0; i < colspan; i++) next[column++] = rowspan - 1;
    }
    for (let i = 0; i < next.length; i++) {
      next[i] ??= 0;
      if ((next[i] ?? 0) > 0 || (below[i] ?? 0) > 0) column = Math.max(column, i + 1);
    }
    widest = Math.max(widest, column);
    below.splice(0, below.length, ...next);
  }
  return Math.min(widest, MOST_COLUMNS);
}

export function regularGrid<Cell>(
  source: readonly (readonly Cell[])[],
  spansOf: (cell: Cell) => Spans,
): Placed<Cell>[][] {
  const columns = width(source, spansOf);
  const rows: Placed<Cell>[][] = [];
  let above: (Placed<Cell> | undefined)[] = [];
  let left: number[] = Array.from({ length: columns }, () => 0);
  source.forEach((cells, at) => {
    const row: Placed<Cell>[] = [];
    const taken = left.map((rowsLeft) => rowsLeft > 0);
    const place = (cell: Cell | null, column: number, colspan: number, rowspan: number) => {
      const placed = { cell, column, colspan, rowspan };
      row.push(placed);
      for (let i = column; i < column + colspan; i++) {
        taken[i] = true;
        left[i] = rowspan;
        above[i] = placed;
      }
    };
    let column = 0;
    for (const cell of cells) {
      while (column < columns && taken[column]) column++;
      if (column >= columns) break;
      const spans = spansOf(cell);
      let colspan = 1;
      while (colspan < spans.colspan && column + colspan < columns && !taken[column + colspan]) {
        colspan++;
      }
      place(cell, column, colspan, Math.min(spans.rowspan, source.length - at));
      column += colspan;
    }
    const isCoveredFromAbove = row.length === 0 && taken.every(Boolean);
    if (isCoveredFromAbove) {
      new Set(above).forEach((placed) => placed && (placed.rowspan -= 1));
    } else {
      for (let i = 0; i < columns; i++) if (!taken[i]) place(null, i, 1, 1);
      rows.push(row);
    }
    left = left.map((rowsLeft) => Math.max(0, rowsLeft - 1));
    above = above.map((placed, i) => ((left[i] ?? 0) > 0 ? placed : undefined));
  });
  return rows;
}
