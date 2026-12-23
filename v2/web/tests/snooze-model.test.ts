import { describe, expect, test } from "bun:test";

import type { Snooze } from "../src/api/generated/model/snooze";
import type { SnoozeList } from "../src/api/generated/model/snoozeList";
import { slotLabel } from "../src/features/collaboration/snooze/labels";
import {
  defaultSnoozeDate,
  pickedUntil,
  presetUntil,
  snoozeDateLimits,
  snoozePresets,
  snoozeTimeSlots,
  snoozeUndoOf,
  withoutSnoozedTasks,
  zonedInstant,
} from "../src/features/collaboration/snooze/snooze-model";

const JAKARTA = "Asia/Jakarta";
const at = (iso: string) => Date.parse(iso);
const iso = (ms: number) => new Date(ms).toISOString();

describe("presets", () => {
  test("order is 1 hour, 3 hours, 1 day, 3 days, 1 week", () => {
    expect(snoozePresets).toEqual(["one_hour", "three_hours", "one_day", "three_days", "one_week"]);
  });

  test("hour presets add hours to now", () => {
    const now = at("2026-12-17T15:20:00Z");
    expect(iso(presetUntil("one_hour", now, JAKARTA))).toBe("2026-12-17T16:20:00.000Z");
    expect(iso(presetUntil("three_hours", now, JAKARTA))).toBe("2026-12-17T18:20:00.000Z");
  });

  test("day presets keep the organization clock time", () => {
    const now = at("2026-12-17T03:30:00Z");
    expect(iso(presetUntil("one_day", now, JAKARTA))).toBe("2026-12-18T03:30:00.000Z");
    expect(iso(presetUntil("three_days", now, JAKARTA))).toBe("2026-12-20T03:30:00.000Z");
    expect(iso(presetUntil("one_week", now, JAKARTA))).toBe("2026-12-24T03:30:00.000Z");
  });

  test("22:00–23:59 local becomes 09:00 the next day", () => {
    const now = at("2026-12-17T15:30:00Z");
    expect(iso(presetUntil("one_day", now, JAKARTA))).toBe("2026-12-19T02:00:00.000Z");
  });

  test("00:00–05:59 local becomes 09:00 the same day", () => {
    const now = at("2026-12-16T20:00:00Z");
    expect(iso(presetUntil("one_day", now, JAKARTA))).toBe("2026-12-18T02:00:00.000Z");
  });

  test("06:00 local is kept", () => {
    const now = at("2026-12-16T23:00:00Z");
    expect(iso(presetUntil("one_day", now, JAKARTA))).toBe("2026-12-17T23:00:00.000Z");
  });

  test("uses the organization zone, not UTC", () => {
    const now = at("2026-12-17T16:00:00Z");
    expect(iso(presetUntil("one_day", now, "UTC"))).toBe("2026-12-18T16:00:00.000Z");
    expect(iso(presetUntil("one_day", now, JAKARTA))).toBe("2026-12-19T02:00:00.000Z");
  });
});

describe("zoned time", () => {
  test("wall clock in a zone becomes an instant", () => {
    expect(iso(zonedInstant("2026-12-18", 9, 0, JAKARTA))).toBe("2026-12-18T02:00:00.000Z");
    expect(iso(zonedInstant("2026-07-01", 9, 0, "Europe/Berlin"))).toBe("2026-07-01T07:00:00.000Z");
    expect(iso(zonedInstant("2026-01-01", 9, 0, "Europe/Berlin"))).toBe("2026-01-01T08:00:00.000Z");
  });
});

describe("picked date and time", () => {
  const now = at("2026-12-17T03:00:00Z");

  test("slots cover the day every 15 minutes", () => {
    expect(snoozeTimeSlots).toHaveLength(96);
    expect(snoozeTimeSlots[0]).toBe("00:00");
    expect(snoozeTimeSlots[37]).toBe("09:15");
    expect(snoozeTimeSlots.at(-1)).toBe("23:45");
  });

  test("slot labels follow the locale", () => {
    expect(slotLabel("en", "09:30")).toBe("09:30");
    expect(slotLabel("id", "09:30")).toBe("09.30");
  });

  test("defaults to tomorrow in the organization zone", () => {
    expect(defaultSnoozeDate(at("2026-12-17T18:00:00Z"), JAKARTA)).toBe("2026-12-19");
    expect(defaultSnoozeDate(now, JAKARTA)).toBe("2026-12-18");
  });

  test("date limits are today to 366 days ahead", () => {
    expect(snoozeDateLimits(now, JAKARTA)).toEqual({ min: "2026-12-17", max: "2027-12-18" });
  });

  test("future date and time gives the instant", () => {
    expect(pickedUntil("2026-12-18", "09:00", now, JAKARTA)).toEqual({
      ok: true,
      until: "2026-12-18T02:00:00.000Z",
    });
  });

  test("past or now is rejected", () => {
    expect(pickedUntil("2026-12-17", "10:00", now, JAKARTA)).toEqual({ ok: false, reason: "past" });
    expect(pickedUntil("2026-12-17", "09:00", now, JAKARTA)).toEqual({ ok: false, reason: "past" });
  });

  test("more than 366 days ahead is rejected", () => {
    expect(pickedUntil("2027-12-18", "10:00", now, JAKARTA)).toEqual({
      ok: true,
      until: "2027-12-18T03:00:00.000Z",
    });
    expect(pickedUntil("2027-12-18", "10:15", now, JAKARTA)).toEqual({
      ok: false,
      reason: "too_far",
    });
  });

  test("missing parts are incomplete", () => {
    expect(pickedUntil("", "09:00", now, JAKARTA)).toEqual({ ok: false, reason: "incomplete" });
    expect(pickedUntil("2026-12-18", "", now, JAKARTA)).toEqual({
      ok: false,
      reason: "incomplete",
    });
    expect(pickedUntil("2026-12-18", "25:00", now, JAKARTA)).toEqual({
      ok: false,
      reason: "incomplete",
    });
  });
});

const snooze = (taskId: string): Snooze => ({
  task_id: taskId,
  task: { id: taskId, title: taskId, key: "T-1", status: "todo" },
  until: "2026-12-18T02:00:00Z",
  created_at: "2026-12-17T02:00:00Z",
  reminder: false,
  latest: null,
  unread_count: 0,
  total_count: 1,
});

const list = (items: Snooze[]): SnoozeList => ({ items, next_cursor: null, prev_cursor: null });

describe("undo", () => {
  test("a new snooze is undone by removing it", () => {
    expect(snoozeUndoOf({ snooze: snooze("a"), previous_until: null })).toEqual({
      kind: "delete",
    });
  });

  test("a changed time is undone by restoring the previous time", () => {
    expect(snoozeUndoOf({ snooze: snooze("a"), previous_until: "2026-12-20T02:00:00Z" })).toEqual({
      kind: "restore",
      input: { until: "2026-12-20T02:00:00Z" },
    });
  });
});

describe("snoozed list cache", () => {
  test("removes ended snoozes on every page", () => {
    const data = {
      pages: [list([snooze("a"), snooze("b")]), list([snooze("c")])],
      pageParams: [undefined, "x"],
    };
    const next = withoutSnoozedTasks(data, new Set(["a", "c"]));
    expect(
      next && "pages" in next ? next.pages.map((p) => p.items.map((s) => s.task_id)) : null,
    ).toEqual([["b"], []]);
  });

  test("empty cache stays empty", () => {
    expect(withoutSnoozedTasks(undefined, new Set(["a"]))).toBeUndefined();
  });
});
