import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useState } from "react";

import {
  deleteDivisionMember,
  getGetDivisionQueryKey,
  getListDivisionMembersQueryKey,
  getListDivisionsQueryKey,
  getListTeamsQueryKey,
  putDivisionMember,
} from "@/api/generated/endpoints/organization/organization";
import { getListKpisQueryKey } from "@/api/generated/endpoints/kpis/kpis";
import { getListObjectivesQueryKey } from "@/api/generated/endpoints/objectives/objectives";
import { getListProjectsQueryKey } from "@/api/generated/endpoints/projects/projects";
import { getListTasksQueryKey } from "@/api/generated/endpoints/tasks/tasks";
import { getListPeopleQueryKey, getListUsersQueryKey } from "@/api/generated/endpoints/users/users";
import type { DivisionRole } from "@/api/generated/model/divisionRole";
import { meQueryOptions } from "@/app/session";
import { useIdempotentAction } from "@/shared/forms/use-idempotency-key";
import { refreshScoresInBackground } from "@/shared/lib/score-cache";

function refreshMembers(queryClient: QueryClient, divisionId: string) {
  refreshScoresInBackground(queryClient);
  return Promise.all(
    [
      getListDivisionMembersQueryKey(divisionId),
      getGetDivisionQueryKey(divisionId),
      getListDivisionsQueryKey(),
      getListPeopleQueryKey(),
      getListUsersQueryKey(),
      getListTeamsQueryKey(),
      meQueryOptions.queryKey,
    ].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
  );
}

export type MemberChange = { userId: string; role: DivisionRole };

export function usePutDivisionMember(divisionId: string) {
  const queryClient = useQueryClient();
  const [isPending, setPending] = useState(false);
  const run = useIdempotentAction(async (change: MemberChange, key: string) => {
    const member = await putDivisionMember(
      divisionId,
      change.userId,
      { role: change.role },
      { "Idempotency-Key": key },
    );
    await refreshMembers(queryClient, divisionId);
    return member;
  });
  return {
    save: async (change: MemberChange) => {
      setPending(true);
      try {
        return await run(change);
      } finally {
        setPending(false);
      }
    },
    isPending,
  };
}

export function useRemoveDivisionMember(divisionId: string) {
  const queryClient = useQueryClient();
  const [isPending, setPending] = useState(false);
  return {
    remove: async (userId: string) => {
      setPending(true);
      try {
        await deleteDivisionMember(divisionId, userId);
        await Promise.all([
          refreshMembers(queryClient, divisionId),
          ...[
            getListTasksQueryKey(),
            getListKpisQueryKey(),
            getListObjectivesQueryKey(),
            getListProjectsQueryKey(),
          ].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
        ]);
      } finally {
        setPending(false);
      }
    },
    isPending,
  };
}
