import type { CanvasElement } from "@/features/knowledge/canvas/editor-library";

const ELEMENTS_PER_SLICE = 20_000;
const BLANK = /[\s\u200b]/;

export function* countingWords(list: CanvasElement[]): Generator<undefined, number> {
  let words = 0;
  let seen = 0;
  let inWord = false;
  const pending: { list: CanvasElement[]; next: number }[] = [{ list, next: 0 }];
  for (let level = pending.at(-1); level; level = pending.at(-1)) {
    const element = level.list[level.next++];
    if (!element) {
      pending.pop();
      inWord = false;
      continue;
    }
    if (++seen % ELEMENTS_PER_SLICE === 0) yield;
    if (element.trList) {
      inWord = false;
      const continued = Number(element["pagingIndex"] ?? 0) > 0;
      const cells = element.trList
        .filter((row) => !(continued && row.pagingRepeat))
        .flatMap((row) => row.tdList);
      for (const cell of cells) pending.push({ list: cell.value, next: 0 });
      continue;
    }
    if (element.type === "tab" || element.type === "pageBreak") inWord = false;
    if (element.type === "image" || element.type === "noteRef") continue;
    for (const character of element.value) {
      const blank = BLANK.test(character);
      if (!blank && !inWord) words++;
      inWord = !blank;
    }
  }
  return words;
}

const whenIdle: (work: () => void) => void =
  typeof requestIdleCallback === "function"
    ? (work) => requestIdleCallback(work, { timeout: 2000 })
    : (work) => setTimeout(work, 50);

export function countWordsWhenIdle(
  elements: () => CanvasElement[],
  onCounted: (words: number) => void,
): () => void {
  let stopped = false;
  let counting: Generator<undefined, number> | null = null;
  const step = () => {
    if (stopped) return;
    counting ??= countingWords(elements());
    const { done, value } = counting.next();
    if (done) onCounted(value);
    else whenIdle(step);
  };
  whenIdle(step);
  return () => {
    stopped = true;
  };
}
