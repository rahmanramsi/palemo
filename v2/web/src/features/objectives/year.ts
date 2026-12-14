// Calendar-year helpers for objectives (PLAN §2b: objectives are yearly; risk uses "time elapsed"
// = day n ÷ days in the objective's year, PLAN Q3). Display only; the API computes risk itself.
// "Today" is the calendar day in the organization time zone (`/me.tenant.timezone`), like the API.
import { daysBetween, todayInZone } from "@/shared/lib/org-date";

export const MIN_YEAR = 2000;
export const MAX_YEAR = 2100;

export function currentYear(now: Date = new Date()): number {
  return Number(todayInZone(undefined, now).slice(0, 4));
}

function isLeap(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/** Share of the year that has passed (0..100), using the organization's calendar day. */
export function yearElapsedPercent(year: number, now: Date = new Date()): number {
  const today = todayInZone(undefined, now);
  const thisYear = Number(today.slice(0, 4));
  if (year < thisYear) return 100;
  if (year > thisYear) return 0;
  const dayOfYear = daysBetween(`${year}-01-01`, today) + 1;
  return Math.min(100, (dayOfYear / (isLeap(year) ? 366 : 365)) * 100);
}

/** Years offered in the year picker: next year back to five years ago, plus `selected`. */
export function yearOptions(selected: number, now: Date = new Date()): number[] {
  const thisYear = currentYear(now);
  const years = new Set<number>();
  for (let y = Math.min(MAX_YEAR, thisYear + 1); y >= Math.max(MIN_YEAR, thisYear - 5); y--)
    years.add(y);
  years.add(selected);
  return [...years].sort((a, b) => b - a);
}
