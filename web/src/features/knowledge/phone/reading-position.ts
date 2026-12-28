import { useCallback, useRef } from "react";

export type ReadingPosition = {
  block: number;
  row: number | null;
  offset: number;
};

export type ReadingMark = { block: number; row: number | null };
export type MarkEdges = { top: number; bottom: number };

export const READING_LINE = 16;
const ROUNDING = 1;
const READER_INPUT = ["pointerdown", "touchstart", "wheel", "keydown"] as const;

function clampShare(value: number): number {
  return Math.min(1, Math.max(0, Math.round(value * 10_000) / 10_000));
}

export function readingPositionAt(
  marks: readonly ReadingMark[],
  edgesOf: (index: number) => MarkEdges,
  line: number,
): ReadingPosition | null {
  let low = 0;
  let high = marks.length - 1;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (edgesOf(middle).bottom > line + ROUNDING) high = middle;
    else low = middle + 1;
  }
  const mark = marks[low];
  if (!mark) return null;
  const { top, bottom } = edgesOf(low);
  const passed = line - top;
  const offset = passed <= ROUNDING || bottom <= top ? 0 : clampShare(passed / (bottom - top));
  return { block: mark.block, row: mark.row, offset };
}

function nearestMark(
  marks: readonly ReadingMark[],
  position: ReadingPosition,
): { index: number; exact: boolean } | null {
  const first = marks.findIndex((mark) => mark.block >= position.block);
  if (first === -1) return marks.length > 0 ? { index: marks.length - 1, exact: false } : null;
  if (marks[first]?.block !== position.block) return { index: first, exact: false };
  const wanted = position.row ?? 0;
  let index = first;
  while (marks[index + 1]?.block === position.block && (marks[index]?.row ?? 0) < wanted) index++;
  return { index, exact: (marks[index]?.row ?? null) === position.row };
}

export function readingScrollDelta(
  marks: readonly ReadingMark[],
  edgesOf: (index: number) => MarkEdges,
  position: ReadingPosition,
  line: number,
): number {
  const found = nearestMark(marks, position);
  if (!found) return 0;
  const { top, bottom } = edgesOf(found.index);
  return top + (found.exact ? clampShare(position.offset) * (bottom - top) : 0) - line;
}

function marksIn(scroller: HTMLElement) {
  const elements = [...scroller.querySelectorAll<HTMLElement>("[data-block]")];
  return {
    marks: elements.map(({ dataset }) => ({
      block: Number(dataset["block"]),
      row: dataset["row"] === undefined ? null : Number(dataset["row"]),
    })),
    edgesOf: (index: number): MarkEdges =>
      elements[index]?.getBoundingClientRect() ?? { top: 0, bottom: 0 },
    line: scroller.getBoundingClientRect().top + READING_LINE,
  };
}

export function useReadingPosition() {
  const scrollerRef = useRef<HTMLElement>(null);
  const read = useCallback((): ReadingPosition | null => {
    if (!scrollerRef.current) return null;
    const { marks, edgesOf, line } = marksIn(scrollerRef.current);
    return readingPositionAt(marks, edgesOf, line);
  }, []);
  const scrollTo = useCallback((position: ReadingPosition) => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const { marks, edgesOf, line } = marksIn(scroller);
    scroller.scrollTop += readingScrollDelta(marks, edgesOf, position, line);
  }, []);
  const restore = useCallback(
    (position: ReadingPosition) => {
      scrollTo(position);
      const readerTookOver = new AbortController();
      const { signal } = readerTookOver;
      for (const type of READER_INPUT) {
        window.addEventListener(type, () => readerTookOver.abort(), { signal, passive: true });
      }
      requestAnimationFrame(() => {
        void document.fonts.ready.then(() => {
          if (!signal.aborted) scrollTo(position);
          readerTookOver.abort();
        });
      });
      return () => readerTookOver.abort();
    },
    [scrollTo],
  );
  return { scrollerRef, read, scrollTo, restore };
}
