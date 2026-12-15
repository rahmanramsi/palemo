import { addDays, daysBetween } from "@/shared/lib/org-date";

export const MIN_YEAR = 2000;
export const MAX_YEAR = 2100;

export function yearOptions(selected: number, thisYear: number): number[] {
  const years = new Set<number>([selected]);
  for (let y = Math.min(MAX_YEAR, thisYear + 1); y >= Math.max(MIN_YEAR, thisYear - 5); y--)
    years.add(y);
  return [...years].sort((a, b) => b - a);
}

function isoWeekday(date: string): number {
  return (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;
}

function firstMonday(year: number): string {
  const jan4 = `${String(year).padStart(4, "0")}-01-04`;
  return addDays(jan4, -isoWeekday(jan4));
}

export function isoWeekOf(date: string): string {
  const thursday = addDays(date, 3 - isoWeekday(date));
  const isoYear = Number(thursday.slice(0, 4));
  const week = Math.floor(daysBetween(firstMonday(isoYear), thursday) / 7) + 1;
  return `${isoYear}-W${String(week).padStart(2, "0")}`;
}

export function isoWeekRange(week: string): { start: string; end: string } {
  const year = Number(week.slice(0, 4));
  const n = Number(week.slice(6));
  const start = addDays(firstMonday(year), (n - 1) * 7);
  return { start, end: addDays(start, 6) };
}

export function shiftIsoWeek(week: string, weeks: number): string {
  return isoWeekOf(addDays(isoWeekRange(week).start, weeks * 7));
}

export function weekNumber(week: string): number {
  return Number(week.slice(6));
}
