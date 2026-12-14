import { keepPreviousData } from "@tanstack/react-query";

import { useListMyReviews } from "@/api/generated/endpoints/me/me";
import { useGetReview } from "@/api/generated/endpoints/reviews/reviews";
import { useGetTask } from "@/api/generated/endpoints/tasks/tasks";
import type { ListMyReviewsStatus } from "@/api/generated/model/listMyReviewsStatus";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A malformed id can never exist: show "not found" without a request. */
export function isUuid(value: string): boolean {
  return UUID_RE.test(value);
}

export type QueueSearch = {
  status?: ListMyReviewsStatus | undefined;
  cursor?: string | undefined;
  limit?: number | undefined;
};

/**
 * GET /me/reviews. `pending` = reviews I may decide now (oldest first, includes shared queues);
 * `decided` = reviews I decided (newest first).
 */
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

/** GET /reviews/{id}: the review with its task summary (404 when not readable / other tenant). */
export function useReview(reviewId: string) {
  return useGetReview(reviewId, { query: { enabled: isUuid(reviewId) } });
}

/**
 * GET /tasks/{id} for the review page: checklist, description and full review history. Optional
 * context: when the reviewer can't read the task (403/404) the page still shows the review.
 */
export function useReviewedTask(taskId: string | undefined) {
  return useGetTask(taskId ?? "", { query: { enabled: Boolean(taskId) } });
}
