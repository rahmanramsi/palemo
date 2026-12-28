import { keepPreviousData, useQueryClient } from "@tanstack/react-query";

import {
  checkPersonalScore,
  getGetPersonalScoreQueryKey,
  getPersonalScore,
  setPersonalScore,
  unlockPersonalScore,
  useGetPersonalScore,
  useListDivisionPersonalScores,
} from "@/api/generated/endpoints/dashboard/dashboard";
import type { PersonalScore } from "@/api/generated/model/personalScore";
import type { PersonalScoreCheckInput } from "@/api/generated/model/personalScoreCheckInput";
import type { PersonalScoreSetInput } from "@/api/generated/model/personalScoreSetInput";
import type { PersonalScoreUnlockInput } from "@/api/generated/model/personalScoreUnlockInput";
import { useIdempotentAction } from "@/shared/forms/use-idempotency-key";

const STALE_MS_WITHIN_EXPENSIVE_RATE_LIMIT = 60_000;

export function useDivisionPeopleScores(divisionId: string, year: number) {
  return useListDivisionPersonalScores(
    divisionId,
    { year },
    {
      query: { staleTime: STALE_MS_WITHIN_EXPENSIVE_RATE_LIMIT, placeholderData: keepPreviousData },
    },
  );
}

export function usePersonalScore(userId: string | undefined, year: number) {
  return useGetPersonalScore(
    userId ?? "",
    { year },
    { query: { placeholderData: keepPreviousData, enabled: userId !== undefined } },
  );
}

const isPeopleList = (key: unknown) => typeof key === "string" && key.endsWith("/people");

export function usePersonalScoreActions(userId: string, year: number) {
  const queryClient = useQueryClient();
  const queryKey = getGetPersonalScoreQueryKey(userId, { year });
  const store = async (score: PersonalScore) => {
    await queryClient.cancelQueries({ queryKey });
    queryClient.setQueryData(queryKey, score);
    void queryClient.invalidateQueries({ predicate: (query) => isPeopleList(query.queryKey[0]) });
    return score;
  };
  const withKey = (key: string) => ({ "Idempotency-Key": key });
  return {
    set: useIdempotentAction(async (body: PersonalScoreSetInput, key: string) =>
      store(await setPersonalScore(userId, body, withKey(key))),
    ),
    unlock: useIdempotentAction(async (body: PersonalScoreUnlockInput, key: string) =>
      store(await unlockPersonalScore(userId, body, withKey(key))),
    ),
    check: useIdempotentAction(async (body: PersonalScoreCheckInput, key: string) =>
      store(await checkPersonalScore(userId, body, withKey(key))),
    ),
    loadLatest: async () => store(await getPersonalScore(userId, { year })),
  };
}
