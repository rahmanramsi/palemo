import { daysBetween, todayInZone } from "@/shared/lib/org-date";

export function waitingDays(submittedAt: string, now: number, timeZone: string): number {
  const submitted = new Date(submittedAt);
  if (Number.isNaN(submitted.getTime())) return 0;
  return Math.max(
    0,
    daysBetween(todayInZone(timeZone, submitted), todayInZone(timeZone, new Date(now))),
  );
}

const LONG_WAIT_DAYS = 2;

export function isLongWait(days: number): boolean {
  return days >= LONG_WAIT_DAYS;
}

export function formatNameList(locale: string, names: readonly string[]): string {
  try {
    return new Intl.ListFormat(locale, { type: "disjunction" }).format(names);
  } catch {
    return names.join(", ");
  }
}
