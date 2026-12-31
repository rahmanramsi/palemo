import type { NonWorkingDayRule } from "@/api/generated/model/nonWorkingDayRule";
import type { RecurrenceFrequency } from "@/api/generated/model/recurrenceFrequency";

export type RepeatChoice = "none" | RecurrenceFrequency;

export const ISO_WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const;

export type RecurrenceRule = {
  frequency: RecurrenceFrequency;
  weekdays: number[];
  month_day: number | null;
  non_working_day_rule: NonWorkingDayRule;
};

const MONDAY_2024_01_01_UTC = Date.UTC(2024, 0, 1);

export function weekdayName(locale: string, isoDay: number, style: "short" | "long" = "short") {
  return new Intl.DateTimeFormat(locale, { weekday: style, timeZone: "UTC" }).format(
    new Date(MONDAY_2024_01_01_UTC + (isoDay - 1) * 86_400_000),
  );
}

export function isoWeekdayOf(isoDate: string): number {
  const day = new Date(`${isoDate}T00:00:00Z`).getUTCDay();
  return day === 0 ? 7 : day;
}

export function dayOfMonth(isoDate: string): number {
  return Number(isoDate.slice(8, 10)) || 1;
}

export function ruleFromForm(value: {
  frequency: RepeatChoice;
  weekdays: number[];
  month_day: string;
  skip_weekends: boolean;
}): RecurrenceRule | null {
  if (value.frequency === "none") return null;
  return {
    frequency: value.frequency,
    weekdays: value.frequency === "weekly" ? value.weekdays : [],
    month_day: value.frequency === "monthly" ? Number(value.month_day) || null : null,
    non_working_day_rule: value.skip_weekends ? "next_working_day" : "none",
  };
}
