import { keepPreviousData } from "@tanstack/react-query";

import { useListMyReviews } from "@/api/generated/endpoints/me/me";
import { useGetReview } from "@/api/generated/endpoints/reviews/reviews";
import { useGetTask } from "@/api/generated/endpoints/tasks/tasks";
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

export function useReviewQueue(search: QueueSearch) {
  return useListMyReviews(
    {
      status: search.status ?? "pending",
      ...(search.cursor ? { cursor: search.cursor } : {}),
      ...(search.limit ? { limit: search.limit } : {}),
    },
    { query: { placeholderData: keepPreviousData } },
  );
}

export function useReview(reviewId: string) {
  return useGetReview(reviewId, { query: { enabled: isUuid(reviewId) } });
}

export function useReviewedTask(taskId: string | undefined) {
  return useGetTask(taskId ?? "", { query: { enabled: Boolean(taskId) } });
}
