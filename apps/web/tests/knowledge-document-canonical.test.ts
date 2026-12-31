import { describe, expect, test } from "bun:test";
import { getSchema, type JSONContent } from "@tiptap/core";
import { readdirSync, readFileSync } from "node:fs";

import { openStored, storedFrom } from "../src/features/knowledge/document/editor/canonical";
import {
  appPathOf,
  storedHref,
  typedHref,
} from "../src/features/knowledge/document/editor/link-address";
import { holdsMod } from "../src/features/knowledge/document/editor/platform";
import { documentExtensions } from "../src/features/knowledge/document/editor/schema";
import type { StoredDocument } from "../src/features/knowledge/document/editor/types";

const schema = getSchema(documentExtensions({ documentId: "d", mediaBase: "/media/" }));
const fixtures = new URL("../../api/internal/richdoc/testdata/", import.meta.url).pathname;
const names = readdirSync(fixtures).filter((name) => /^valid-.*\.json$/.test(name));

const read = (name: string) =>
  JSON.parse(readFileSync(`${fixtures}${name}`, "utf8")) as StoredDocument;

const withoutBreakMarks = (node: JSONContent): JSONContent => {
  const { marks, content, ...rest } = node;
  return {
    ...rest,
    ...(marks && node.type !== "hardBreak"
      ? { marks: marks.toSorted((a, b) => key(a).localeCompare(key(b))) }
      : {}),
    ...(content ? { content: content.map(withoutBreakMarks) } : {}),
  };
};
const key = (mark: unknown) => JSON.stringify(mark);

const paragraph = (text: string): JSONContent => ({
  type: "paragraph",
  content: [{ type: "text", text }],
});
const stored = (...content: JSONContent[]) =>
  storedFrom(schema.nodeFromJSON({ type: "doc", content })).doc.content ?? [];

describe("shared fixtures", () => {
  test("exist", () => expect(names.length).toBeGreaterThan(0));
  for (const name of names) {
    test(`${name} opens and is stored unchanged`, () => {
      const source = read(name);
      const result = storedFrom(openStored(schema, source));
      expect(withoutBreakMarks(result.doc)).toEqual(withoutBreakMarks(source.doc));
      expect(JSON.stringify(result)).not.toContain("null");
    });
  }
});

describe("stored form", () => {
  test("leaves out defaults and what the editor keeps for itself", () => {
    expect(
      stored(
        {
          type: "orderedList",
          attrs: { start: 1 },
          content: [{ type: "listItem", content: [{ type: "paragraph" }] }],
        },
        { type: "image", attrs: { source: "file:1" } },
        { type: "codeBlock", content: [{ type: "text", text: "a\nb" }] },
      ),
    ).toEqual([
      { type: "orderedList", content: [{ type: "listItem", content: [{ type: "paragraph" }] }] },
      { type: "codeBlock", content: [{ type: "text", text: "a\nb" }] },
    ]);
  });

  test("cleans text and joins what became equal", () => {
    const content = [
      { type: "text", text: "a\u0000\nb\ud800" },
      { type: "text", text: "c", marks: [{ type: "link", attrs: { href: "javascript:x" } }] },
      { type: "text", text: "\u0007", marks: [{ type: "bold" }] },
    ];
    expect(stored({ type: "paragraph", content })).toEqual([paragraph("a b\ufffdc")]);
  });

  test("a document with only a waiting picture keeps an empty paragraph", () => {
    expect(stored({ type: "image", attrs: { source: "file:1" } })).toEqual([{ type: "paragraph" }]);
  });

  test("irregular tables become exact grids", () => {
    const cell = (text: string, attrs = {}) => ({
      type: "tableCell",
      attrs,
      content: [paragraph(text)],
    });
    const [table] = stored({
      type: "table",
      content: [
        { type: "tableRow", content: [cell("a", { rowspan: 2 }), cell("b", { rowspan: 9 })] },
        { type: "tableRow", content: [] },
        { type: "tableRow", content: [cell("c")] },
      ],
    });
    const shape = table?.content?.map((row) =>
      row.content?.map((one) => [one.content?.[0]?.content?.[0]?.text ?? "", one.attrs ?? {}]),
    );
    expect(shape).toEqual([
      [
        ["a", {}],
        ["b", { rowspan: 2 }],
      ],
      [["c", {}]],
    ]);
  });
});

describe("link addresses", () => {
  test("are safe or left out", () => {
    for (const bad of [
      "javascript:alert(1)",
      " java\nscript:x",
      "data:text/html,x",
      "foo/bar",
      "#a",
      "https://",
      "",
    ]) {
      expect(storedHref(bad)).toBeNull();
    }
    expect(storedHref(" https://a.id/x y ")).toBe("https://a.id/x%20y");
    expect(storedHref("//a.id/x")).toBe("https://a.id/x");
    expect(storedHref("/\\evil")).toBe("https://evil/");
    expect(storedHref("https://user:pass@a.id/")).toBe("https://a.id/");
    expect(storedHref("/knowledge/1")).toBe("/knowledge/1");
    expect(typedHref("palemo.id")).toBe("https://palemo.id");
    expect(typedHref("a@b.id")).toBe("mailto:a@b.id");
  });
});

test("addresses of this app open in the app and everything else outside it", () => {
  const origin = "https://palemo.test";
  const path = (href: string) => appPathOf(href, origin);
  expect(path("/tasks/1?tab=a#b")).toBe("/tasks/1?tab=a#b");
  expect(path(`${origin}/tasks/1?tab=a#b`)).toBe("/tasks/1?tab=a#b");
  expect(path(origin)).toBe("/");
  expect(path(`${origin}/apis`)).toBe("/apis");
  for (const href of [
    `${origin}/api/files/1`,
    "/api/files/1",
    "/x/../api",
    "http://palemo.test/tasks/1",
    "https://palemo.test:8443/tasks/1",
    "https://palemo.test.evil.id/tasks/1",
    "//evil.id/tasks/1",
    "mailto:a@palemo.test",
  ]) {
    expect(path(href)).toBeNull();
  }
});

test("links open with Cmd on Apple devices and Ctrl elsewhere", () => {
  const cmd = { metaKey: true, ctrlKey: false };
  const ctrl = { metaKey: false, ctrlKey: true };
  expect([holdsMod(cmd, true), holdsMod(ctrl, true)]).toEqual([true, false]);
  expect([holdsMod(cmd, false), holdsMod(ctrl, false)]).toEqual([false, true]);
});
