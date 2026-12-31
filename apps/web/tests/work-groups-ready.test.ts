import { describe, expect, test } from "bun:test";

import { firstLoadSettled } from "../src/app/shell/work-groups-ready";

describe("work panel first load", () => {
  test("waits while the first answer is on its way", () => {
    expect(firstLoadSettled({ status: "pending", fetchStatus: "fetching", failureCount: 0 })).toBe(
      false,
    );
  });

  test("does not wait for retries, for a connection or after an answer", () => {
    expect(firstLoadSettled({ status: "pending", fetchStatus: "fetching", failureCount: 1 })).toBe(
      true,
    );
    expect(firstLoadSettled({ status: "pending", fetchStatus: "paused", failureCount: 0 })).toBe(
      true,
    );
    expect(firstLoadSettled({ status: "success", fetchStatus: "idle", failureCount: 0 })).toBe(
      true,
    );
    expect(firstLoadSettled({ status: "error", fetchStatus: "idle", failureCount: 3 })).toBe(true);
  });
});
