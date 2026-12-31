import { describe, expect, test } from "bun:test";

import { completionPercent, formatPercent } from "../src/shared/lib/format";

describe("formatPercent", () => {
  test("rounds achievement to a whole percent in every locale", () => {
    expect(formatPercent("en", 65.4)).toBe("65%");
    expect(formatPercent("id", 65.4)).toBe("65%");
    expect(formatPercent("id", 52.5)).toBe("53%");
    expect(formatPercent("en", 120)).toBe("120%");
  });

  test("never shows a negative zero", () => {
    expect(formatPercent("en", -0.4)).toBe("0%");
    expect(formatPercent("id", -0.04, true)).toBe("0%");
  });

  test("exact keeps one decimal with the locale separator", () => {
    expect(formatPercent("en", 65.43, true)).toBe("65.4%");
    expect(formatPercent("id", 65.43, true)).toBe("65,4%");
  });
});

describe("completionPercent", () => {
  test("returns 0 without countable tasks", () => {
    expect(completionPercent(0, 0)).toBe(0);
  });

  test("rounds down and clamps", () => {
    expect(completionPercent(2, 3)).toBe(66);
    expect(completionPercent(5, 3)).toBe(100);
  });
});
