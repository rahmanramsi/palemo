import { keepPreviousData, queryOptions, useQuery } from "@tanstack/react-query";

import { getListPeopleQueryKey, listPeople } from "@/api/generated/endpoints/users/users";
import type { UserSummary } from "@/api/generated/model/userSummary";

const STALE_MS = 60_000;
const MEMBER_PAGE = 100;
const MEMBER_PAGES_MAX = 5;
const MEMBERS_IN_ONE_LIST = "every-page";

export type DivisionMembers = {
  divisionId: string;
  members: readonly UserSummary[];
};

async function listMembers(divisionId: string, signal: AbortSignal): Promise<DivisionMembers> {
  const members: UserSummary[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < MEMBER_PAGES_MAX; page++) {
    const list = await listPeople(
      { division_id: divisionId, limit: MEMBER_PAGE, ...(cursor ? { cursor } : {}) },
      { signal },
    );
    members.push(...list.items);
    cursor = list.next_cursor;
    if (!cursor) break;
  }
  return { divisionId, members };
}

export const divisionMembersOptions = (divisionId: string) =>
  queryOptions({
    queryKey: [
      ...getListPeopleQueryKey({ division_id: divisionId, limit: MEMBER_PAGE }),
      MEMBERS_IN_ONE_LIST,
    ] as const,
    queryFn: ({ signal }) => listMembers(divisionId, signal),
    staleTime: STALE_MS,
  });

export function useDivisionMembers(divisionId: string | undefined) {
  return useQuery({
    ...divisionMembersOptions(divisionId ?? ""),
    enabled: divisionId !== undefined,
    placeholderData: keepPreviousData,
  });
}

export function useOpenTaskCount(
  divisionId: string | undefined,
): (personId: string) => number | undefined {
  const { data } = useQuery({
    ...divisionMembersOptions(divisionId ?? ""),
    enabled: Boolean(divisionId),
  });
  return (personId) => data?.members.find((person) => person.id === personId)?.open_task_count;
}
