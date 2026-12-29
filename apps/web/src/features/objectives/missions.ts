import type { I18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { useQuery, type QueryClient } from "@tanstack/react-query";

import {
  getDivisionMissionSummary,
  getGetDivisionMissionSummaryQueryKey,
} from "@/api/generated/endpoints/organization/organization";
import type { Mission } from "@/api/generated/model/mission";

export const MISSIONS_MAX = 20;
export const MISSION_TEXT_MAX = 1000;

export function isArchivedMission(mission: Pick<Mission, "archived_at">): boolean {
  return mission.archived_at !== null;
}

export function missionLabel(i18n: I18n, mission: Mission): string {
  const text = mission.text;
  if (mission.number === null) return i18n._(msg`Archived · ${text}`);
  const number = mission.number;
  return `${number} · ${text}`;
}

export function useMissionSummary(divisionId: string | undefined, year: number) {
  const params = { year };
  return useQuery({
    queryKey: getGetDivisionMissionSummaryQueryKey(divisionId ?? "", params),
    queryFn: ({ signal }) => getDivisionMissionSummary(divisionId ?? "", params, { signal }),
    enabled: Boolean(divisionId),
  });
}

export function invalidateMissionSummaries(queryClient: QueryClient) {
  return queryClient.invalidateQueries({
    predicate: (query) => {
      const key = query.queryKey[0];
      return typeof key === "string" && key.endsWith("/mission-summary");
    },
  });
}
