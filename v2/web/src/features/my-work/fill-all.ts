import type { Kpi } from "@/api/generated/model/kpi";
import { daysBetween } from "@/shared/lib/org-date";

const DAYS_BEFORE_PERIOD_END_WHEN_VALUE_IS_DUE = 6;

export function periodsToFillCount(kpi: Kpi): number {
  if (!kpi.needs_checkin) return 0;
  const currentPeriodDue =
    kpi.checkin_due &&
    kpi.due_period_start !== null &&
    kpi.due_period_start === kpi.current_period?.start;
  return Math.max(kpi.missing_checkin_count + (currentPeriodDue ? 1 : 0), 1);
}

export function periodsToFill(kpi: Kpi, today: string): string[] {
  if (!kpi.needs_checkin) return [];
  const periods = kpi.periods ?? [];
  const endedWithoutValue = periods
    .filter((p) => p.completed && p.checkin === null)
    .map((p) => p.period.start);
  const missingSinceCountStart =
    kpi.missing_checkin_count > 0 ? endedWithoutValue.slice(-kpi.missing_checkin_count) : [];
  const starts = new Set(missingSinceCountStart);
  const current = periods.find((p) => p.period.start === kpi.current_period?.start);
  if (
    current &&
    !current.completed &&
    current.checkin === null &&
    daysBetween(today, current.period.end) <= DAYS_BEFORE_PERIOD_END_WHEN_VALUE_IS_DUE
  ) {
    starts.add(current.period.start);
  }
  if (kpi.due_period_start) {
    const due = periods.find((p) => p.period.start === kpi.due_period_start);
    if (due && due.checkin === null) starts.add(due.period.start);
  }
  return [...starts].toSorted();
}

export type FillRun = {
  kpiIds: readonly string[];
  total: number;
  handled: readonly string[];
};

export function handledKey(kpiId: string, periodStart: string) {
  return `${kpiId}|${periodStart}`;
}

export function nextPeriodOf(kpi: Kpi, today: string, handled: ReadonlySet<string>) {
  return periodsToFill(kpi, today).find((start) => !handled.has(handledKey(kpi.id, start)));
}
