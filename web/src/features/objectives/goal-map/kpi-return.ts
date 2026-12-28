import type { HistoryState } from "@tanstack/react-router";

import { isRecordId } from "@/shared/detail/detail-nav";

export type AddedKpi = { objectiveId: string; kpiId: string };

declare module "@tanstack/react-router" {
  interface HistoryState {
    goalMapYear?: number | undefined;
    goalMapAddedKpi?: AddedKpi | undefined;
  }
}

export function goalMapYearFrom(state: HistoryState): number | null {
  const year: unknown = state.goalMapYear;
  return typeof year === "number" && Number.isInteger(year) ? year : null;
}

export function addedKpiFrom(state: HistoryState): AddedKpi | null {
  const added: unknown = state.goalMapAddedKpi;
  if (typeof added !== "object" || added === null) return null;
  const { objectiveId, kpiId } = added as Record<string, unknown>;
  if (typeof objectiveId !== "string" || typeof kpiId !== "string") return null;
  return isRecordId(objectiveId) && isRecordId(kpiId) ? { objectiveId, kpiId } : null;
}
