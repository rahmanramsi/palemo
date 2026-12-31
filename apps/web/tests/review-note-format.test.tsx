import { beforeAll, describe, expect, test } from "bun:test";

import { ReviewNote } from "../src/features/reviews/components/review-note";
import { isNoteTooLong, noteOrNull } from "../src/features/reviews/components/review-note-field";
import { safeMarkdownReady } from "../src/shared/lib/lazy-safe-markdown";
import { renderHtml } from "./components/render";

beforeAll(safeMarkdownReady);

const html = (text: string) => renderHtml(<ReviewNote text={text} />);

describe("a shown review note", () => {
  test("formats what the note editor can write", () => {
    const out = html("**Fix** the *total*\n\n- page 2\n- page 3");
    expect(out).toContain("<strong>Fix</strong>");
    expect(out).toContain("<em>total</em>");
    expect(out.match(/<li/g)).toHaveLength(2);
  });

  test("keeps the line breaks of an older plain note", () => {
    expect(html("First line\nSecond line")).toContain("First line\nSecond line");
  });

  test.each([
    ["angle brackets", "Isi <nama> dulu", "Isi &lt;nama&gt; dulu"],
    ["a hash", "# 3 belum lengkap", "# 3 belum lengkap"],
    ["a divider", "Atas\n---\nBawah", "Atas\n---\nBawah"],
    ["a quote", "> dari email", "&gt; dari email"],
    ["a table", "a | b\n--|--\n1 | 2", "a | b\n--|--\n1 | 2"],
    ["boxes", "- [ ] cek", "- [ ] cek"],
  ])("shows an older plain note with %s as typed", (_name, text, shown) => {
    expect(html(text)).toContain(shown);
  });

  test("a link that is not safe has no address", () => {
    expect(html("[x](javascript:alert(1))")).not.toContain("javascript:");
  });
});

describe("a typed review note", () => {
  test("marks without text count as empty", () => {
    for (const text of ["", " \n", "****", "- ", "1. ", "&nbsp;"])
      expect(noteOrNull(text)).toBeNull();
    expect(noteOrNull(" **ok** ")).toBe("**ok**");
  });

  test("the limit counts characters as the server does", () => {
    expect(isNoteTooLong("😀".repeat(4000))).toBe(false);
    expect(isNoteTooLong("a".repeat(4001))).toBe(true);
  });
});
