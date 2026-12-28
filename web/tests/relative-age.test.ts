import { describe, expect, test } from "bun:test";

import { durationParts, formatDuration, relativeAge } from "../src/shared/lib/relative-age";

const zone = "Asia/Jakarta";
const now = Date.parse("2026-12-15T10:00:00+07:00");
const ago = (ms: number) => new Date(now - ms).toISOString();
const second = 1000;
const minute = 60 * second;
const hour = 60 * minute;

describe("relativeAge", () => {
  test("under one minute is just now", () => {
    expect(relativeAge("id", ago(0), now, zone)).toEqual({ kind: "just_now" });
    expect(relativeAge("id", ago(59 * second), now, zone)).toEqual({ kind: "just_now" });
  });

  test("one minute switches to minutes", () => {
    expect(relativeAge("id", ago(minute), now, zone)).toEqual({ kind: "minutes", count: 1 });
    expect(relativeAge("id", ago(59 * minute + 59 * second), now, zone)).toEqual({
      kind: "minutes",
      count: 59,
    });
  });

  test("one hour switches to hours", () => {
    expect(relativeAge("id", ago(hour), now, zone)).toEqual({ kind: "hours", count: 1 });
    expect(relativeAge("id", ago(23 * hour + 59 * minute), now, zone)).toEqual({
      kind: "hours",
      count: 23,
    });
  });

  test("one day switches to calendar days in the organization time zone", () => {
    expect(relativeAge("id", ago(24 * hour), now, zone)).toEqual({ kind: "yesterday" });
    expect(relativeAge("id", "2026-12-13T23:59:00+07:00", now, zone)).toEqual({
      kind: "days",
      count: 2,
    });
    expect(relativeAge("id", "2026-12-13T23:59:00+07:00", now, "UTC")).toEqual({
      kind: "days",
      count: 2,
    });
  });

  test("never yields the day-before-yesterday wording", () => {
    for (let h = 24; h <= 6 * 24 + 10; h++) {
      const age = relativeAge("id", ago(h * hour), now, zone);
      expect(age?.kind === "yesterday" || age?.kind === "days").toBe(true);
      if (age?.kind === "days") expect(age.count).toBeGreaterThanOrEqual(2);
    }
  });

  test("seven days switches to a date without the year in the same year", () => {
    expect(relativeAge("id", "2026-12-09T08:00:00+07:00", now, zone)).toEqual({
      kind: "days",
      count: 6,
    });
    expect(relativeAge("id", "2026-12-08T08:00:00+07:00", now, zone)).toEqual({
      kind: "date",
      text: "8 Des",
    });
    expect(relativeAge("en", "2026-12-08T08:00:00+07:00", now, zone)).toEqual({
      kind: "date",
      text: "Dec 8",
    });
  });

  test("a date in another year shows the year", () => {
    expect(relativeAge("id", "2025-12-13T08:00:00+07:00", now, zone)).toEqual({
      kind: "date",
      text: "13 Des 2025",
    });
    expect(relativeAge("en", "2025-12-13T08:00:00+07:00", now, zone)).toEqual({
      kind: "date",
      text: "Dec 13, 2025",
    });
  });

  test("the year boundary follows the organization time zone", () => {
    const newYear = Date.parse("2027-01-01T03:00:00+07:00");
    expect(relativeAge("id", "2026-12-20T08:00:00+07:00", newYear, zone)).toEqual({
      kind: "date",
      text: "20 Des 2026",
    });
  });

  test("a time more than a minute in the future shows its date", () => {
    expect(relativeAge("id", new Date(now + 30 * second).toISOString(), now, zone)).toEqual({
      kind: "just_now",
    });
    expect(relativeAge("id", new Date(now + 2 * hour).toISOString(), now, zone)).toEqual({
      kind: "date",
      text: "15 Des",
    });
  });

  test("an invalid timestamp yields nothing", () => {
    expect(relativeAge("id", "not a time", now, zone)).toBeNull();
  });
});

describe("durationParts", () => {
  test("whole units, rounded down like relativeAge", () => {
    expect(durationParts(0)).toEqual({ unit: "minute", value: 1 });
    expect(durationParts(59 * minute + 59 * second)).toEqual({ unit: "minute", value: 59 });
    expect(durationParts(hour)).toEqual({ unit: "hour", value: 1 });
    expect(durationParts(hour + 40 * minute)).toEqual({ unit: "hour", value: 1 });
    expect(durationParts(23 * hour + 59 * minute)).toEqual({ unit: "hour", value: 23 });
    expect(durationParts(24 * hour)).toEqual({ unit: "day", value: 1 });
    expect(durationParts(6 * 24 * hour + 23 * hour)).toEqual({ unit: "day", value: 6 });
    expect(durationParts(7 * 24 * hour)).toEqual({ unit: "week", value: 1 });
    expect(durationParts(40 * 24 * hour)).toEqual({ unit: "month", value: 1 });
    expect(durationParts(400 * 24 * hour)).toEqual({ unit: "year", value: 1 });
  });

  test("negative durations count as the smallest unit", () => {
    expect(durationParts(-5 * minute)).toEqual({ unit: "minute", value: 1 });
  });

  test("relativeAge and durationParts agree below one day", () => {
    for (const ms of [minute, 59 * minute, hour + 40 * minute, 23 * hour + 59 * minute]) {
      const age = relativeAge("id", ago(ms), now, zone);
      const parts = durationParts(ms);
      expect(age).toEqual(
        parts.unit === "minute"
          ? { kind: "minutes", count: parts.value }
          : { kind: "hours", count: parts.value },
      );
    }
  });
});

describe("formatDuration", () => {
  test("uses the long unit name of the locale", () => {
    expect(formatDuration("en", 3 * hour)).toBe("3 hours");
    expect(formatDuration("id", 3 * hour)).toBe("3 jam");
    expect(formatDuration("id", 2 * 24 * hour)).toBe("2 hari");
  });
});
