export const NARROWEST_COLUMN = 72;

const sumOf = (widths: readonly number[]) => widths.reduce((sum, width) => sum + width, 0);

function narrowed(widths: readonly number[], room: number): number[] {
  const slack = widths.map((width) => Math.max(0, width - NARROWEST_COLUMN));
  const total = sumOf(slack);
  const excess = Math.min(total, sumOf(widths) - room);
  if (excess <= 0) return [...widths];
  return widths.map((width, i) => width - ((slack[i] ?? 0) / total) * excess);
}

export function fittedColumns(widths: readonly number[], room: number): number[] {
  const open = widths.filter((width) => width === 0).length;
  if (open === 0) return narrowed(widths, room);
  const kept = narrowed(widths.filter(Boolean), room - open * NARROWEST_COLUMN);
  const share = Math.max(NARROWEST_COLUMN, (room - sumOf(kept)) / open);
  let next = 0;
  return widths.map((width) => (width === 0 ? share : (kept[next++] ?? share)));
}
