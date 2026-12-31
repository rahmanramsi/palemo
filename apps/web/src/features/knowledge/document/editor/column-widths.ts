export const NARROWEST_COLUMN = 72;

const CHARACTER_PX = 9.5;
const CAPITAL_PX = 12.5;
const CELL_EDGE_PX = 20;
const LONGEST_WORD = 18;

const sumOf = (widths: readonly number[]) => widths.reduce((sum, width) => sum + width, 0);

function wordPx(word: string): number {
  const shown = word.slice(0, LONGEST_WORD);
  const capitals = shown.match(/\p{Lu}/gu)?.length ?? 0;
  return (shown.length - capitals) * CHARACTER_PX + capitals * CAPITAL_PX;
}

export function widthForWords(text: string): number {
  const longest = text.split(/\s+/u).reduce((most, word) => Math.max(most, wordPx(word)), 0);
  return longest === 0 ? 0 : longest + CELL_EDGE_PX;
}

export function fittedColumns(
  widths: readonly number[],
  room: number,
  words: readonly number[] = [],
): number[] {
  const least = widths.map((width, i) =>
    Math.max(words[i] ?? 0, width === 0 ? NARROWEST_COLUMN : Math.min(width, NARROWEST_COLUMN)),
  );
  const wanted = widths.map((width, i) => Math.max(width, least[i] ?? 0));
  const spare = room - sumOf(wanted);
  const open = widths.flatMap((width, i) => (width === 0 ? [i] : []));
  if (spare >= 0) return shared(wanted, open, room);
  const slack = wanted.map((width, i) => width - (least[i] ?? 0));
  const total = sumOf(slack);
  const excess = Math.min(total, -spare);
  if (excess <= 0) return wanted;
  return wanted.map((width, i) => width - ((slack[i] ?? 0) / total) * excess);
}

function shared(wanted: readonly number[], open: readonly number[], room: number): number[] {
  const widths = [...wanted];
  let rest = room - sumOf(widths.filter((_, i) => !open.includes(i)));
  const byWidth = open.toSorted((a, b) => (widths[b] ?? 0) - (widths[a] ?? 0));
  byWidth.forEach((column, done) => {
    const share = Math.max(widths[column] ?? 0, rest / (byWidth.length - done));
    widths[column] = share;
    rest -= share;
  });
  return widths;
}
