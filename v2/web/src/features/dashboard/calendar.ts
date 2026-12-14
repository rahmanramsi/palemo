// Calendar helpers for the dashboard pickers (navigation state only; every displayed number comes
// from the API). "Today" is the organization's calendar day (`todayInZone`), like the API.
import { addDays, daysBetween } from "@/shared/lib/org-date";

export const MIN_YEAR = 2000;
export const MAX_YEAR = 2100;

/** Years offered in the dashboard year picker: next year back to five years ago, plus `selected`. */
export function yearOptions(selected: number, thisYear: number): number[] {
  const years = new Set<number>([selected]);
  for (let y = Math.min(MAX_YEAR, thisYear + 1); y >= Math.max(MIN_YEAR, thisYear - 5); y--)
    years.add(y);
  return [...years].sort((a, b) => b - a);
}

/** Day of week of a `YYYY-MM-DD` date, Monday = 0 … Sunday = 6. */
function isoWeekday(date: string): number {
  return (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;
}

/** Monday of ISO week 1 of `year` (the week that contains January 4). */
function firstMonday(year: number): string {
  const jan4 = `${String(year).padStart(4, "0")}-01-04`;
  return addDays(jan4, -isoWeekday(jan4));
}

/** ISO week (`YYYY-Www`) that contains the calendar day `date` (`YYYY-MM-DD`). */
export function isoWeekOf(date: string): string {
  // The ISO year is the year of the week's Thursday.
  const thursday = addDays(date, 3 - isoWeekday(date));
  const year = Number(thursday.slice(0, 4));
  const week = Math.floor(daysBetween(firstMonday(year), thursday) / 7) + 1;
  return `${year}-W${String(week).padStart(2, "0")}`;
}

/** Monday and Sunday (`YYYY-MM-DD`) of an ISO week `YYYY-Www`. */
export function isoWeekRange(week: string): { start: string; end: string } {
  const year = Number(week.slice(0, 4));
  const n = Number(week.slice(6));
  const start = addDays(firstMonday(year), (n - 1) * 7);
  return { start, end: addDays(start, 6) };
}

/** The ISO week `weeks` weeks before (negative) or after `week`; normalizes W53 of short years. */
export function shiftIsoWeek(week: string, weeks: number): string {
  return isoWeekOf(addDays(isoWeekRange(week).start, weeks * 7));
}

/** Week number part of `YYYY-Www` (for labels). */
export function weekNumber(week: string): number {
  return Number(week.slice(6));
}
