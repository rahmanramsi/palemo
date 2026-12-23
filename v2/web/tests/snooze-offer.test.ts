import { describe, expect, test } from "bun:test";

import type { SnoozeResult } from "../src/api/generated/model/snoozeResult";
import { SNOOZE_UNDO_MS, snoozeThenOffer } from "../src/features/collaboration/snooze/snooze-model";

const result = { until: "2026-12-20T02:00:00Z", previous_until: null } as unknown as SnoozeResult;

describe("snoozeThenOffer", () => {
  test("undo stays offered for 10 seconds", () => {
    expect(SNOOZE_UNDO_MS).toBe(10_000);
  });

  test("offers undo from the request promise, not from a component callback", async () => {
    const offered: SnoozeResult[] = [];
    const errors: unknown[] = [];
    await snoozeThenOffer(
      () => Promise.resolve(result),
      (r) => offered.push(r),
      (e) => errors.push(e),
    );
    expect(offered).toEqual([result]);
    expect(errors).toEqual([]);
  });

  test("a failed snooze reports the error and offers no undo", async () => {
    const offered: SnoozeResult[] = [];
    const errors: unknown[] = [];
    const failure = new Error("boom");
    await snoozeThenOffer(
      () => Promise.reject(failure),
      (r) => offered.push(r),
      (e) => errors.push(e),
    );
    expect(offered).toEqual([]);
    expect(errors).toEqual([failure]);
  });
});
