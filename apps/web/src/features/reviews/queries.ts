import type { Query } from "@tanstack/react-query";

import { useListMyReviews } from "@/api/generated/endpoints/me/me";
import { useGetReview } from "@/api/generated/endpoints/reviews/reviews";
import { useActiveDivisionId } from "@/app/active-division";
import type { ListMyReviewsStatus } from "@/api/generated/model/listMyReviewsStatus";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string): boolean {
  return UUID_RE.test(value);
}

export type QueueSearch = {
  status?: ListMyReviewsStatus | undefined;
  cursor?: string | undefined;
  limit?: number | undefined;
};

export function sameQueuePlaceholder<T, E>(status: ListMyReviewsStatus) {
  return (
    previous: T | undefined,
    previousQuery: Query<T, E, T, readonly unknown[]> | undefined,
  ) => {
    const params = previousQuery?.queryKey[1] as { status?: ListMyReviewsStatus } | undefined;
    return params?.status === status ? previous : undefined;
  };
}

export function useReviewQueue(search: QueueSearch) {
  const divisionId = useActiveDivisionId() ?? "";
  const status = search.status ?? "pending";
  return useListMyReviews(
    {
      division_id: divisionId,
      status,
      ...(search.cursor ? { cursor: search.cursor } : {}),
      ...(search.limit ? { limit: search.limit } : {}),
    },
    { query: { placeholderData: sameQueuePlaceholder(status), enabled: Boolean(divisionId) } },
  );
}

export function useReview(reviewId: string) {
  return useGetReview(reviewId, { query: { enabled: isUuid(reviewId) } });
}
