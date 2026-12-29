import { describe, expect, test } from "bun:test";

import { isLongWait } from "../src/features/reviews/format";
import { formatDuration } from "../src/shared/lib/relative-age";

const day = 86_400;

describe("isLongWait", () => {
  test("starts when the shown wait reaches 2 days", () => {
    expect(isLongWait(2 * day - 1)).toBe(false);
    expect(formatDuration("en", (2 * day - 1) * 1000)).toBe("1 day");
    expect(isLongWait(2 * day)).toBe(true);
    expect(formatDuration("en", 2 * day * 1000)).toBe("2 days");
  });
});
