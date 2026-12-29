import { keepPreviousData } from "@tanstack/react-query";

import { useListTeams } from "@/api/generated/endpoints/organization/organization";
import type { TeamList } from "@/api/generated/model/teamList";
import { LOOKUP_LIMIT } from "@/shared/lookups/divisions";

const STALE_MS = 5 * 60_000;

export type TeamOption = { id: string; name: string; division_id: string };
export type TeamLookup = { options: TeamOption[]; truncated: boolean };

function selectLookup(page: TeamList): TeamLookup {
  return {
    options: page.items.map((t) => ({ id: t.id, name: t.name, division_id: t.division_id })),
    truncated: page.next_cursor !== null,
  };
}

export function useTeamLookup({
  divisionId,
  enabled = true,
}: { divisionId?: string | undefined; enabled?: boolean } = {}) {
  return useListTeams(
    { limit: LOOKUP_LIMIT, ...(divisionId ? { division_id: divisionId } : {}) },
    { query: { enabled, staleTime: STALE_MS, select: selectLookup } },
  );
}

export function useTeamSearch(q: string, enabled: boolean, limit: number) {
  return useListTeams(
    { limit, ...(q ? { q } : {}) },
    {
      query: {
        enabled,
        staleTime: STALE_MS,
        placeholderData: keepPreviousData,
        select: selectOptions,
      },
    },
  );
}

function selectOptions(page: TeamList): TeamOption[] {
  return selectLookup(page).options;
}
