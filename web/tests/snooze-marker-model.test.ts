import { describe, expect, test } from "bun:test";

import { markerUntil, readsTaskSnooze } from "@/features/tasks/snooze/snooze-marker-model";

describe("readsTaskSnooze", () => {
  test("reads only for a task in the active division", () => {
    expect(readsTaskSnooze("div-a", "div-a")).toBe(true);
    expect(readsTaskSnooze("div-a", "div-b")).toBe(false);
    expect(readsTaskSnooze("div-a", null)).toBe(false);
  });
});

describe("markerUntil", () => {
  test("shows the return time of an active snooze", () => {
    const until = "2026-12-18T02:00:00Z";
    const state = { snooze: { until } } as unknown as Parameters<typeof markerUntil>[0];
    expect(markerUntil(state)).toBe(until);
  });

  test("hides without a snooze or before the state loads", () => {
    expect(markerUntil({ snooze: null })).toBeNull();
    expect(markerUntil(undefined)).toBeNull();
  });
});
