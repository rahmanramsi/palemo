import { describe, expect, test } from "bun:test";

import { readEntryNumber, readPaste } from "../src/features/my-kpis/entry-number";

const value = (locale: string, text: string, unit?: string) => {
  const read = readEntryNumber(locale, text, unit);
  return read.kind === "number" ? read.value : read.kind === "problem" ? read.problem : read.kind;
};
const ambiguous = (locale: string, text: string) => {
  const read = readEntryNumber(locale, text);
  return read.kind === "number" && read.ambiguous;
};

describe("KPI entry numbers", () => {
  test("one separator before three digits follows the app language and is marked", () => {
    expect(value("id", "1.234")).toBe(1234);
    expect(value("en", "1.234")).toBe(1.234);
    expect(value("id", "1,234")).toBe(1.234);
    expect(value("en", "1,234")).toBe(1234);
    for (const locale of ["id", "en"])
      for (const text of ["1.234", "1,234", "-12.500"]) expect(ambiguous(locale, text)).toBe(true);
  });

  test.each([
    ["82", 82],
    ["4,1", 4.1],
    ["4.1", 4.1],
    ["0,125", 0.125],
    ["0.125", 0.125],
    ["1234.567", 1234.567],
    ["1.234.567", 1234567],
    ["1,234,567", 1234567],
    ["1.234,56", 1234.56],
    ["1,234.56", 1234.56],
    ["1.234,567", 1234.567],
    ["1 234 567", 1234567],
    ["1\u00a0234,5", 1234.5],
    [",5", 0.5],
    ["-5", -5],
    ["\u22125,5", -5.5],
    ["+7", 7],
    ["  12 ", 12],
  ])("%s has one reading in both languages", (text, expected) => {
    for (const locale of ["id", "en"]) {
      expect(value(locale, text)).toBe(expected);
      expect(ambiguous(locale, text)).toBe(false);
    }
  });

  test.each([
    "abc",
    "1.23.4",
    "1,2,3",
    "12 34",
    "5,",
    "1.2345.678",
    "1,23.45,6",
    "--5",
    "1e5",
    "-",
    ".",
    "(12)",
  ])("%s has no sensible reading", (text) => {
    for (const locale of ["id", "en"]) expect(value(locale, text)).toBe("format");
  });

  test("the KPI unit may be typed or pasted along, another unit may not", () => {
    expect(value("id", "82%", "%")).toBe(82);
    expect(value("id", "82 %", "%")).toBe(82);
    expect(value("id", "Rp 1.500.000", "Rp")).toBe(1500000);
    expect(value("id", "9 Inspeksi", "inspeksi")).toBe(9);
    expect(value("id", "82%", "skor")).toBe("format");
  });

  test("limits and empty input", () => {
    expect(value("id", "1000000000000")).toBe(1e12);
    expect(value("id", "1000000000001")).toBe("range");
    expect(value("id", "-1000000000001")).toBe("range");
    expect(value("id", "  ")).toBe("empty");
    expect(Object.is(value("id", "-0"), 0)).toBe(true);
  });
});

describe("pasting", () => {
  test("a spreadsheet column keeps its blank cells and drops the trailing line break", () => {
    expect(readPaste("82\r\n\r\n4,1\r\n")).toEqual({ kind: "column", cells: ["82", "", "4,1"] });
  });
  test("one cell is an ordinary paste", () => {
    expect(readPaste("82\n")).toEqual({ kind: "single" });
  });
  test("several columns are not guessed", () => {
    expect(readPaste("Nov\t82\nDes\t85")).toEqual({ kind: "columns" });
  });
});
