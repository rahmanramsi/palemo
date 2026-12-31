import { setupI18n } from "@lingui/core";
import { describe, expect, test } from "bun:test";

import { openDocumentIdOf } from "../src/app/shell/pins-section/model";
import { saveStatusOf } from "../src/features/knowledge/document/save-state";
import { documentTemplates, templateDocument } from "../src/features/knowledge/document/templates";
import { cleanTitle, isUntitled, shownTitle } from "../src/features/knowledge/document/title-text";
import { withWide } from "../src/features/knowledge/document/wide-view";

const id = "0193b5e2-7c1a-7d2e-9f00-1a2b3c4d5e6f";

describe("title", () => {
  test("the default title in either language shows as empty", () => {
    expect(shownTitle("Untitled document")).toBe("");
    expect(shownTitle("Dokumen tanpa judul")).toBe("");
    expect(shownTitle("SOP")).toBe("SOP");
    expect(isUntitled("SOP")).toBe(false);
  });

  test("is one trimmed line within the limit", () => {
    expect(cleanTitle("  SOP\n Pengadaan ")).toBe("SOP Pengadaan");
    expect([...cleanTitle("a".repeat(250))]).toHaveLength(200);
  });
});

test("templates only hold headings and empty paragraphs", () => {
  const i18n = setupI18n({ locale: "en", messages: { en: {} } });
  for (const template of documentTemplates) {
    const { schema, doc } = templateDocument(i18n, template);
    expect(schema).toBe(1);
    expect(doc.content?.length).toBeGreaterThan(6);
    for (const [index, node] of (doc.content ?? []).entries()) {
      if (index % 2 === 0) {
        expect(node.attrs).toEqual({ level: 2 });
        expect(node.content?.[0]?.text).toBeTruthy();
      } else expect(node).toEqual({ type: "paragraph" });
    }
  }
});

test("wide view is remembered per document, up to 200", () => {
  expect(withWide(["a"], "b", true)).toEqual(["b", "a"]);
  expect(withWide(["a", "b"], "a", false)).toEqual(["b"]);
  const many = Array.from({ length: 200 }, (_, i) => `d${i}`);
  expect(withWide(many, "new", true)).toHaveLength(200);
});

test("a failed title or text is never reported as saved", () => {
  expect(saveStatusOf({ kind: "saved", at: 1 }, "failed")).toBe("failed");
  expect(saveStatusOf({ kind: "failed", error: null }, "idle")).toBe("failed");
  expect(saveStatusOf({ kind: "saved", at: 1 }, "pending")).toBe("saving");
  expect(saveStatusOf({ kind: "saved", at: 1 }, "idle")).toBe("saved");
});

test("the open document is read from its address", () => {
  expect(openDocumentIdOf(`/knowledge/${id.toUpperCase()}`)).toBe(id);
  expect(openDocumentIdOf("/knowledge")).toBeNull();
  expect(openDocumentIdOf(`/tasks/${id}`)).toBeNull();
});
