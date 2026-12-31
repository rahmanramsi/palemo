import { describe, expect, test } from "bun:test";

import { withWrittenLineBreaks } from "../src/features/projects/description-lines";

describe("line breaks of an older project description", () => {
  test("become breaks the editor shows", () => {
    expect(withWrittenLineBreaks("satu\ndua\n\ntiga")).toBe("satu\\\ndua\n\ntiga");
    expect(withWrittenLineBreaks("- a\n  b\n- c")).toBe("- a\\\n  b\n- c");
    expect(withWrittenLineBreaks("**a**\r\nb")).toBe("**a**\\\r\nb");
  });

  test("text that already has them is unchanged", () => {
    for (const text of ["satu", "a\\\nb", "a  \nb", "```\na\nb\n```", "> [!NOTE]\n> b", "a\n---"]) {
      expect(withWrittenLineBreaks(text)).toBe(text);
    }
  });
});
