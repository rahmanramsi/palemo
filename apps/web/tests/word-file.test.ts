import { QueryClient } from "@tanstack/react-query";
import { expect, test } from "bun:test";

import {
  forgetNewImport,
  newImportLosses,
  rememberNewImport,
  wordFileIssue,
} from "../src/features/knowledge/editor/word-file";

test("only Word files of a usable size are sent", () => {
  expect(wordFileIssue({ name: "SOP.DOCX", size: 1 })).toBeNull();
  expect(wordFileIssue({ name: "macro.docm", size: 52_428_800 })).toBeNull();
  expect(wordFileIssue({ name: "big.docx", size: 52_428_801 })?.message).toContain("50 MB");
  expect(wordFileIssue({ name: "empty.docx", size: 0 })?.message).toContain("empty");
  expect(wordFileIssue({ name: "old.doc", size: 1 })?.message).toContain("Not a Word file");
});

test("losses of a new import are shown once and only for that document", () => {
  const client = new QueryClient();
  const losses = [{ code: "watermark", effect: "lost", count: 1 }] as never;
  rememberNewImport(client, "a", losses);
  expect(newImportLosses(client, "b")).toEqual([]);
  expect(newImportLosses(client, "a")).toEqual(losses);
  forgetNewImport(client, "a");
  expect(newImportLosses(client, "a")).toEqual([]);
});
