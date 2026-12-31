import { describe, expect, test } from "bun:test";

import { readingSchema } from "../src/shared/editor/block-set";
import { textBlocks, textSlice } from "../src/shared/editor/clipboard";
import { openMarkdown } from "../src/shared/editor/from-markdown";
import { isNestedTooDeep } from "../src/shared/editor/markdown-content";
import { hasOnlyNoteFormats } from "../src/features/reviews/components/note-format";

const compact = readingSchema("compact", true);
const full = readingSchema("full", false);

function pasteAfter(source: string, text: string) {
  const doc = openMarkdown(full, source)?.doc;
  if (!doc) throw new Error(source);
  return textSlice(textBlocks(full, text, false), doc.resolve(doc.content.size - 1));
}

describe("pasted plain text", () => {
  test("keeps the spaces around it", () => {
    for (const text of [" dunia", "halo ", "  a **b** ", " "]) {
      const [only, ...others] = textBlocks(compact, text, false);
      expect(others).toHaveLength(0);
      expect(only?.textContent).toBe(text.replaceAll("**", ""));
    }
  });

  test("keeps multiplication signs and still reads Markdown", () => {
    expect(textBlocks(compact, "5 * 3 * 2", false)[0]?.toString()).toBe('paragraph("5 * 3 * 2")');
    expect(textBlocks(compact, "**a** b", false)[0]?.toString()).toBe('paragraph(bold("a"), " b")');
  });

  test("text joins the line, other blocks stay whole", () => {
    const depths = (text: string, source = "Awal") => {
      const { openStart, openEnd } = pasteAfter(source, text);
      return [openStart, openEnd];
    };
    expect(depths("a\n\nb")).toEqual([1, 1]);
    expect(depths("- [ ] a\n- [x] b")).toEqual([0, 0]);
    expect(depths("```\na\n```")).toEqual([0, 0]);
    expect(depths("a\n\n- b")).toEqual([1, 0]);
  });

  test("a divider is followed by a line to type in", () => {
    const slice = pasteAfter("Awal", "---");
    expect(slice.content.toString()).toBe("<horizontalRule, paragraph>");
    expect([slice.openStart, slice.openEnd]).toEqual([0, 1]);
  });
});

describe("nesting limit", () => {
  test("deep quotes and lists are not parsed", () => {
    for (const mark of [">", "- ", "1. ", "> - "]) {
      const source = `a\n${mark.repeat(2000)}a`;
      expect(isNestedTooDeep(source)).toBe(true);
      expect(openMarkdown(full, source)).toBeNull();
      expect(hasOnlyNoteFormats(source)).toBe(false);
    }
  });

  test("ordinary text and long dividers are", () => {
    for (const source of [
      ">".repeat(50) + "a",
      "* ".repeat(80),
      "-".repeat(200),
      "- a\n".repeat(200),
    ]) {
      expect(isNestedTooDeep(source)).toBe(false);
    }
  });
});
