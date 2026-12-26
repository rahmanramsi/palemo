import { expect, test } from "bun:test";

import type { CanvasElement, Margins } from "@/features/knowledge/canvas/editor-library";
import {
  LINE_SPACINGS,
  lineSpacingOf,
  rowMarginFor,
} from "@/features/knowledge/canvas/line-spacing";
import {
  marginsFit,
  namedPaper,
  pageWidth,
  shownMargins,
  storedMargins,
  textArea,
} from "@/features/knowledge/canvas/paper";
import { documentStyles } from "@/features/knowledge/canvas/document-styles";
import { countingWords } from "@/features/knowledge/canvas/word-count";

function wordsIn(elements: CanvasElement[]): number {
  const counting = countingWords(elements);
  for (;;) {
    const { done, value } = counting.next();
    if (done) return value;
  }
}

const letters = (text: string): CanvasElement[] => [...text].map((value) => ({ value }));

test("a line spacing survives being stored, for every font", () => {
  for (const font of ["Calibri", "Arial", "Times New Roman", "DM Sans Variable"]) {
    for (const spacing of LINE_SPACINGS) {
      expect(lineSpacingOf(font, rowMarginFor(font, spacing))).toBeCloseTo(spacing, 2);
    }
  }
  expect(lineSpacingOf("Arial", 1.21)).toBe(1);
});

test("margins are shown as the reader sees the page and stored for the upright page", () => {
  const seen: Margins = [1, 2, 3, 4];
  for (const direction of ["vertical", "horizontal"] as const) {
    expect(shownMargins(storedMargins(seen, direction), direction)).toEqual(seen);
  }
  expect(storedMargins([2.54, 0, 0, 0], "horizontal")).toEqual([0, 96, 0, 0]);
});

test("margins must leave room for text", () => {
  const a5 = { width: 559, height: 794 };
  expect(marginsFit([96, 96, 96, 96], a5)).toBe(true);
  expect(marginsFit([96, 240, 96, 240], a5)).toBe(false);
  expect(marginsFit([Number.NaN, 1, 1, 1], a5)).toBe(false);
  expect(marginsFit([-1, 1, 1, 1], a5)).toBe(false);
});

test("paper sizes are recognised with rounding, landscape swaps the sides", () => {
  expect(namedPaper({ width: 793, height: 1122 })?.id).toBe("a4");
  expect(namedPaper({ width: 700, height: 700 })).toBeUndefined();
  const paper = {
    width: 794,
    height: 1123,
    paperDirection: "horizontal" as const,
    margins: [10, 20, 30, 40] as Margins,
  };
  expect(pageWidth(paper)).toBe(1123);
  expect(textArea(paper)).toEqual({ width: 1083, height: 734 });
});

test("words are counted across letters, cells and runs", () => {
  expect(wordsIn([])).toBe(0);
  expect(wordsIn(letters("\u200bsatu dua\u200btiga"))).toBe(3);
  const row = { tdList: [{ value: letters("a b") }, { value: letters("c") }] };
  expect(wordsIn([...letters("x"), { value: "", type: "table", trList: [row] }])).toBe(4);
  const repeated = { ...row, pagingRepeat: true };
  const continued = { value: "", type: "table", pagingIndex: 1, trList: [repeated, row] };
  expect(wordsIn([continued])).toBe(3);
  expect(wordsIn([{ value: "0123.png", type: "image" }])).toBe(0);
});

test("a style looks the way the document uses it most, and headings never grow downwards", () => {
  const paragraph = (text: string, look: object): CanvasElement[] => [
    { value: "\u200b", ...look },
    { value: text, ...look },
  ];
  const styles = documentStyles(
    [
      ...paragraph("Judul", { level: "first", size: 19, bold: true, color: "#205040" }),
      ...paragraph("isi", { size: 15, font: "Arial" }),
      ...paragraph("isi", { size: 15, font: "Arial" }),
      ...paragraph("kecil", { size: 11, font: "Arial" }),
    ],
    { font: "Calibri", size: 16 },
  );
  expect(styles.body).toMatchObject({ heading: null, font: "Arial", size: 15, bold: false });
  expect(styles.first).toMatchObject({ size: 19, color: "#205040" });
  expect(styles.third).toMatchObject({ heading: "third", size: 19, bold: true });
  expect(styles.sixth.size).toBe(16);
});
