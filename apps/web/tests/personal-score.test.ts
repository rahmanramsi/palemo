import { describe, expect, test } from "bun:test";

import { parseScore } from "@/features/scores/components/score-dialogs";

describe("parseScore", () => {
  test("accepts 0 to 120 with one decimal in the chosen language", () => {
    expect(parseScore("en", "72.5")).toBe(72.5);
    expect(parseScore("id", "72,5")).toBe(72.5);
    expect(parseScore("en", "0")).toBe(0);
    expect(parseScore("en", "120")).toBe(120);
  });

  test("refuses anything else", () => {
    for (const text of ["", "abc", "-1", "120.1", "72.55"])
      expect(parseScore("en", text)).toBeNull();
  });
});
