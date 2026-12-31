import { expect, test } from "bun:test";

import { titleOfFile, wordFileIssue } from "../src/features/knowledge/document/word-file";

test("only Word files of a usable size are sent", () => {
  expect(wordFileIssue({ name: "SOP.DOCX", size: 1 })).toBeNull();
  expect(wordFileIssue({ name: "macro.docm", size: 52_428_800 })).toBeNull();
  expect(wordFileIssue({ name: "big.docx", size: 52_428_801 })?.message).toContain("50 MB");
  expect(wordFileIssue({ name: "empty.docx", size: 0 })?.message).toContain("empty");
  expect(wordFileIssue({ name: "old.doc", size: 1 })?.message).toContain("Not a Word file");
});

test("an imported file names the document", () => {
  expect(titleOfFile("SOP  Pengadaan v2.DOCX")).toBe("SOP Pengadaan v2");
  expect(titleOfFile(".docx")).toBe("");
});
