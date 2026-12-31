import { describe, expect, test } from "bun:test";

import { isLongWait, waitingDays } from "../src/features/reviews/format";
import { formatDuration } from "../src/shared/lib/relative-age";

const zone = "Asia/Jakarta";
const now = Date.parse("2026-12-31T01:00:00Z");

describe("waitingDays", () => {
  test("is zero for a submission earlier the same day", () => {
    expect(waitingDays("2026-12-30T17:00:00Z", now, zone)).toBe(0);
  });

  test("counts calendar days in the organization time zone", () => {
    expect(waitingDays("2026-12-30T16:59:00Z", now, zone)).toBe(1);
    expect(waitingDays("2026-12-27T05:00:00Z", now, zone)).toBe(4);
  });

  test("is never negative or invalid", () => {
    expect(waitingDays("2027-01-02T00:00:00Z", now, zone)).toBe(0);
    expect(waitingDays("not a time", now, zone)).toBe(0);
  });
});

describe("isLongWait", () => {
  test("starts when the shown wait reaches 2 days", () => {
    expect(isLongWait(1)).toBe(false);
    expect(isLongWait(2)).toBe(true);
    expect(formatDuration("en", 2 * 86_400_000)).toBe("2 days");
  });
});
