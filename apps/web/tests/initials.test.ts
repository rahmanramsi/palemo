import { describe, expect, test } from "bun:test";

import { initialsOf } from "../src/shared/lib/initials";

describe("initialsOf", () => {
  test("uses the first and last name", () => {
    expect(initialsOf("Aleksandra Wiśniewska-Kowalczyk")).toBe("AW");
    expect(initialsOf("Raden Mas Muhammad Rizky Pratama Wijayakusuma Hadiningrat")).toBe("RH");
  });

  test("skips academic titles and degrees", () => {
    expect(
      initialsOf(
        "Prof. Dr. Ir. Hj. Siti Nurhaliza Rahmawati Kusumaningtyas Wardhani, S.T., M.T., Ph.D., IPU, ASEAN Eng.",
      ),
    ).toBe("SW");
    expect(initialsOf("Dr Budi Santoso")).toBe("BS");
    expect(initialsOf("Hj Siti Aminah S.T.")).toBe("SA");
  });

  test("skips generational suffixes", () => {
    expect(initialsOf("Christopher Alexander Montgomery III")).toBe("CM");
    expect(initialsOf("Martin Luther King Jr.")).toBe("MK");
  });

  test("handles single names and short names", () => {
    expect(initialsOf("Sukarno")).toBe("S");
    expect(initialsOf("Jo")).toBe("J");
    expect(initialsOf("J")).toBe("J");
  });

  test("keeps whole graphemes and non-Latin scripts", () => {
    expect(initialsOf("Đặng Thị Ngọc Hân")).toBe("ĐH");
    expect(initialsOf("王秀英")).toBe("王");
    expect(initialsOf("نور الهدى عبد الرحمن")).toBe("نا");
    expect(initialsOf("Seán O'Brien-Ó Súilleabháin")).toBe("SS");
  });

  test("ignores words without a letter", () => {
    expect(initialsOf("🦊 Fox")).toBe("F");
  });

  test("falls back when nothing is usable", () => {
    expect(initialsOf("")).toBe("?");
    expect(initialsOf("   ")).toBe("?");
    expect(initialsOf("🦊")).toBe("?");
  });
});
