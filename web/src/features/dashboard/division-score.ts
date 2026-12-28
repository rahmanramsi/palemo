import type { DashboardDivisionSummary } from "@/api/generated/model/dashboardDivisionSummary";

export const SCORE_BAR_MAX = 140;

const share = (value: number) =>
  (Math.min(SCORE_BAR_MAX, Math.max(0, value)) / SCORE_BAR_MAX) * 100;

export const HUNDRED_PERCENT_MARK = share(100);

export function scoreBarShares(achievement: number, score: number) {
  const kpi = share(achievement);
  return { kpi, projects: Math.max(0, share(score) - kpi) };
}

export function byScoreThenName(a: DashboardDivisionSummary, b: DashboardDivisionSummary): number {
  if (a.score === b.score) return a.division.name.localeCompare(b.division.name);
  if (a.score === null) return 1;
  if (b.score === null) return -1;
  return b.score - a.score;
}
