import { expect, test } from "bun:test";

import { fontsUsed } from "@/features/knowledge/canvas/document-fonts";

test("each font and variant in a document is listed once", () => {
  const uses = fontsUsed(
    {
      main: [
        { value: "plain" },
        { value: "b", font: "Calibri", bold: true },
        { value: "b", font: "Calibri", bold: true },
        { value: "0123.png", type: "image" },
        {
          value: "",
          type: "table",
          trList: [{ tdList: [{ value: [{ value: "Łódź", font: "Arial", italic: true }] }] }],
        },
      ],
      footnotes: { a: [{ value: "note", font: "Times New Roman" }] },
    },
    "DM Sans Variable",
  );
  expect(uses).toEqual([
    { family: "DM Sans Variable", bold: false, italic: false, extended: false },
    { family: "Calibri", bold: true, italic: false, extended: false },
    { family: "Arial", bold: false, italic: true, extended: true },
    { family: "Times New Roman", bold: false, italic: false, extended: false },
  ]);
});

test("an empty line keeps its font, so typing on it finds the font loaded", () => {
  expect(fontsUsed({ main: [{ value: "\u200b", font: "Calibri" }] }, "Arial")).toEqual([
    { family: "Calibri", bold: false, italic: false, extended: false },
  ]);
});
