// Division missions (owner decision 2026-12-12): a numbered list per division, archived instead of
// deleted; every objective points at one. Contract: `Division.missions` (active, in order, ≤ 20),
// `Objective.mission` (always set, may be archived), GET /divisions/{id}/mission-summary?year=.
import type { I18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { useQuery, type QueryClient } from "@tanstack/react-query";

import {
  getDivisionMissionSummary,
  getGetDivisionMissionSummaryQueryKey,
} from "@/api/generated/endpoints/organization/organization";
import type { Mission } from "@/api/generated/model/mission";

/** Contract limits: at most 20 active missions; text 1–1000 characters on one line. */
export const MISSIONS_MAX = 20;
export const MISSION_TEXT_MAX = 1000;

export function isArchivedMission(mission: Pick<Mission, "archived_at">): boolean {
  return mission.archived_at !== null;
}

/** "2 · Grow regional sales" for an active mission; "Archived · …" for an archived one. */
export function missionLabel(i18n: I18n, mission: Mission): string {
  const text = mission.text;
  if (mission.number === null) return i18n._(msg`Archived · ${text}`);
  const number = mission.number;
  return `${number} · ${text}`;
}

export function missionSummaryQueryOptions(divisionId: string, year: number) {
  const params = { year };
  return {
    queryKey: getGetDivisionMissionSummaryQueryKey(divisionId, params),
    queryFn: ({ signal }: { signal: AbortSignal }) =>
      getDivisionMissionSummary(divisionId, params, { signal }),
  };
}

/** Objective count, achievement and risk per mission of one division and year (one request). */
export function useMissionSummary(divisionId: string | undefined, year: number) {
  return useQuery({
    ...missionSummaryQueryOptions(divisionId ?? "", year),
    enabled: Boolean(divisionId),
  });
}

/** Every cached mission summary (all divisions and years): counts follow objective and KPI changes. */
export function invalidateMissionSummaries(queryClient: QueryClient) {
  return queryClient.invalidateQueries({
    predicate: (query) => {
      const key = query.queryKey[0];
      return typeof key === "string" && key.endsWith("/mission-summary");
    },
  });
}
