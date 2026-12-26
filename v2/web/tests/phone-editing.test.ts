import { describe, expect, test } from "bun:test";

import type {
  CanvasDocument,
  CanvasElement,
} from "../src/features/knowledge/canvas/editor-library";
import { keyMissedByKeyboard } from "../src/features/knowledge/canvas/phone-editing/keyboard";
import {
  NarrowView,
  ViewLeakError,
} from "../src/features/knowledge/canvas/phone-editing/narrow-view";
import { shownIndex, storedIndex } from "../src/features/knowledge/canvas/phone-editing/text-place";

type Row = { [property: string]: unknown; tdList: unknown[] };
type Table = CanvasElement & { colgroup: { width: number }[]; trList: Row[] };

const cell = (value: string) => ({ colspan: 1, rowspan: 1, value: [{ value }] });

function table(widths: number[], minHeight = 60): CanvasElement {
  return {
    type: "table",
    value: "",
    translateX: 0.067,
    colgroup: widths.map((width) => ({ width })),
    trList: [{ height: minHeight, minHeight, tdList: widths.map(() => cell("isi")) }],
  } as unknown as CanvasElement;
}

function content(main: CanvasElement[]): CanvasDocument {
  return {
    version: "1.3.6",
    options: {
      width: 794,
      height: 1123,
      margins: [96, 96, 96, 96],
      defaultSize: 14,
      header: { top: 48 },
    },
    data: { main, header: [{ value: "Kepala" }] },
  } as CanvasDocument;
}

const everything = () =>
  content([
    { value: "Judul", id: "kept-by-source" },
    { value: "\n" },
    table([120.933, 80, 120, 140, 141]),
    { type: "pageBreak", value: "" },
    { type: "image", value: "a.png", width: 900, height: 400 },
    {
      type: "image",
      value: "b.png",
      width: 200,
      height: 100,
      imgDisplay: "surround",
      imgFloatPosition: { x: 10, y: 20 },
    },
    { type: "separator", value: "", dashArray: [3, 3] },
  ]);

function editorValue(view: NarrowView) {
  const value = structuredClone(view.document);
  for (const element of value.data.main) {
    if (element.type !== "table") continue;
    for (const row of (element as Table).trList) {
      row["id"] = "made-by-editor";
      row["minHeight"] = 18;
      row["height"] = 77;
    }
  }
  return value;
}

const tableIn = (document: CanvasDocument) =>
  document.data.main.find((element) => element.type === "table") as Table;

describe("narrow view", () => {
  test("gives back the stored document unchanged", () => {
    const source = everything();
    const view = new NarrowView(source, 360);
    expect(view.stored(editorValue(view))).toEqual(everything());
    expect(source).toEqual(everything());
  });

  test("is as wide as the screen and widens only for many columns", () => {
    const view = new NarrowView(everything(), 360);
    const paper = view.paper(360);
    expect(paper.width).toBe(5 * 88 + 32);
    const { scale, width, margins } = view.paper(360, 0);
    expect(width).toBe(Math.floor(360 / scale));
    expect(margins).toEqual([12, 16, 12, 16]);
    expect(paper.width - paper.margins[1] - paper.margins[3]).toBe(width - margins[1] - margins[3]);
  });

  test("changes no view values into stored ones", () => {
    const view = new NarrowView(everything(), 360);
    const { options, data } = view.document;
    expect(options["header"]).toEqual({ top: 48, disabled: true });
    expect(options["height"]).toBe(1200);
    expect(options["justifyDisabled"]).toBe(true);
    expect(data.main.some((element) => element.type === "pageBreak")).toBe(false);
    expect(view.stored(editorValue(view)).options).toEqual(everything().options);
  });

  test("shows justified text with usual spaces and stores it justified", () => {
    const view = new NarrowView(content([{ value: "Teks", rowFlex: "justify" }]), 360);
    const stored = view.stored(editorValue(view));
    expect(stored.data.main).toEqual([{ value: "Teks", rowFlex: "justify" }]);
    expect(JSON.stringify(stored)).not.toContain("justifyDisabled");
  });

  test("keeps typed text and drops ids of the editor", () => {
    const view = new NarrowView(everything(), 360);
    const value = editorValue(view);
    value.data.main.splice(1, 0, { value: "baru", id: "made-by-editor" });
    const { main } = view.stored(value).data;
    expect(main[0]).toEqual({ value: "Judul", id: "kept-by-source" });
    expect(main[1]).toEqual({ value: "baru" });
  });

  test("refuses a column width of the view", () => {
    const view = new NarrowView(everything(), 360);
    const value = editorValue(view);
    const column = tableIn(value).colgroup[1];
    if (column) column.width = 88;
    expect(() => view.stored(value)).toThrow(ViewLeakError);
  });

  test("refuses a picture size of the view", () => {
    const view = new NarrowView(everything(), 360);
    const value = editorValue(view);
    const picture = value.data.main.find((element) => element.value === "a.png");
    if (picture) picture["width"] = 328;
    expect(() => view.stored(value)).toThrow(ViewLeakError);
  });

  test("a new table fills the stored text width", () => {
    const view = new NarrowView(content([{ value: "Teks" }]), 360);
    const value = structuredClone(view.document);
    value.data.main.push(table([109, 109, 109], 18));
    const widths = tableIn(view.stored(value)).colgroup.map((column) => column.width);
    expect(widths).toEqual([602 / 3, 602 / 3, 602 / 3]);
  });

  test("a new column keeps the table inside the stored text width", () => {
    const view = new NarrowView(content([table([301, 301])]), 360);
    const value = editorValue(view);
    tableIn(value).colgroup.push({ width: 88 });
    const widths = tableIn(view.stored(value)).colgroup.map((column) => column.width);
    expect(widths).toEqual([281, 281, 40]);
  });

  test("new rows get the usual height, known rows keep theirs", () => {
    const view = new NarrowView(content([table([301, 301], 60)]), 360);
    const value = editorValue(view);
    tableIn(value).trList.push({ height: 40, minHeight: 40, tdList: [cell("a"), cell("b")] });
    const rows = tableIn(view.stored(value)).trList;
    expect(rows.map((row) => row["minHeight"])).toEqual([60, 18]);
  });
});

test("a table split over view pages counts once", () => {
  const elements = [
    { value: "a" },
    { type: "table", value: "" },
    { type: "table", value: "", pagingIndex: 1 },
    { type: "table", value: "", pagingIndex: 2 },
    { value: "b" },
  ] as CanvasElement[];
  expect(storedIndex(elements, 4)).toBe(2);
  expect(shownIndex(elements, 2)).toBe(4);
  expect(storedIndex(elements, 3)).toBe(1);
  expect(shownIndex(elements, 1)).toBe(1);
});

test("keys that a phone keyboard does not name", () => {
  const input = (inputType: string, isComposing = false) => ({ inputType, isComposing });
  expect(keyMissedByKeyboard("Unidentified", input("insertLineBreak"))).toBe("Enter");
  expect(keyMissedByKeyboard(null, input("deleteContentBackward"))).toBe("Backspace");
  expect(keyMissedByKeyboard("Backspace", input("deleteContentBackward"))).toBeNull();
  expect(keyMissedByKeyboard("Unidentified", input("insertText"))).toBeNull();
  expect(keyMissedByKeyboard("Process", input("deleteContentBackward", true))).toBeNull();
});
