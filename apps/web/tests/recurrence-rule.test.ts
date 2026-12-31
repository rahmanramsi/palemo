import { describe, expect, test } from "bun:test";

import {
  dayOfMonth,
  isoWeekdayOf,
  ruleFromForm,
  weekdayName,
} from "../src/shared/tasks/recurrence-rule";

describe("recurrence rule helpers", () => {
  test("ISO weekday of a date: Monday 1 … Sunday 7", () => {
    expect(isoWeekdayOf("2026-12-14")).toBe(1);
    expect(isoWeekdayOf("2026-12-19")).toBe(6);
    expect(isoWeekdayOf("2026-12-20")).toBe(7);
  });

  test("day of month", () => {
    expect(dayOfMonth("2027-02-28")).toBe(28);
    expect(dayOfMonth("2027-01-31")).toBe(31);
  });

  test("weekday names start on Monday", () => {
    expect(weekdayName("en", 1)).toBe("Mon");
    expect(weekdayName("en", 7, "long")).toBe("Sunday");
  });

  test("form to rule keeps only the fields of the chosen frequency", () => {
    const base = { weekdays: [1, 3], month_day: "31", skip_weekends: true };
    expect(ruleFromForm({ ...base, frequency: "none" })).toBeNull();
    expect(ruleFromForm({ ...base, frequency: "daily" })).toEqual({
      frequency: "daily",
      weekdays: [],
      month_day: null,
      non_working_day_rule: "next_working_day",
    });
    expect(ruleFromForm({ ...base, frequency: "weekly", skip_weekends: false })).toEqual({
      frequency: "weekly",
      weekdays: [1, 3],
      month_day: null,
      non_working_day_rule: "none",
    });
    expect(ruleFromForm({ ...base, frequency: "monthly" })?.month_day).toBe(31);
  });
});
