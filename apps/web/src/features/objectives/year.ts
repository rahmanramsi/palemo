import { todayInZone } from "@/shared/lib/org-date";

export const MIN_YEAR = 2000;
export const MAX_YEAR = 2100;

export function currentYear(now: Date = new Date()): number {
  return Number(todayInZone(undefined, now).slice(0, 4));
}

export function yearOptions(selected: number, now: Date = new Date()): number[] {
  const thisYear = currentYear(now);
  const years = new Set<number>();
  for (let y = Math.min(MAX_YEAR, thisYear + 1); y >= Math.max(MIN_YEAR, thisYear - 5); y--)
    years.add(y);
  years.add(selected);
  return [...years].sort((a, b) => b - a);
}
