import type { HistoryState } from "@tanstack/react-router";

import { isRecordId } from "@/shared/detail/detail-nav";

export type AddedToList = { objectiveId: string; kpiId: string | null };

declare module "@tanstack/react-router" {
  interface HistoryState {
    divisionListYear?: number | undefined;
    divisionListAdded?: AddedToList | undefined;
  }
}

export function divisionListYearFrom(state: HistoryState): number | null {
  const year: unknown = state.divisionListYear;
  return typeof year === "number" && Number.isInteger(year) ? year : null;
}

export function addedToListFrom(state: HistoryState): AddedToList | null {
  const added: unknown = state.divisionListAdded;
  if (typeof added !== "object" || added === null) return null;
  const { objectiveId, kpiId } = added as Record<string, unknown>;
  if (typeof objectiveId !== "string" || !isRecordId(objectiveId)) return null;
  if (kpiId === null || kpiId === undefined) return { objectiveId, kpiId: null };
  return typeof kpiId === "string" && isRecordId(kpiId) ? { objectiveId, kpiId } : null;
}
