import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";

import { createIdempotencyKey } from "@/api/client";
import { getListMyReviewsQueryKey } from "@/api/generated/endpoints/me/me";
import { decideReview, getGetReviewQueryKey } from "@/api/generated/endpoints/reviews/reviews";
import { moveTask } from "@/api/generated/endpoints/tasks/tasks";
import type { TaskDetail } from "@/api/generated/model/taskDetail";
import type { TaskMove } from "@/api/generated/model/taskMove";
import { useOfferDecisionUndo } from "@/features/reviews/mutations";
import { fetchLatestTask, storeTask } from "@/features/tasks/queries";

const ignoreRefusedPlacement = () => null;

export function useReviewApproval() {
  const { t } = useLingui();
  const queryClient = useQueryClient();
  const offerUndo = useOfferDecisionUndo();

  const refreshReview = (reviewId: string) =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: getListMyReviewsQueryKey() }),
      queryClient.invalidateQueries({ queryKey: getGetReviewQueryKey(reviewId) }),
    ]);

  const approve = async (
    task: TaskDetail,
    reviewId: string,
    place: TaskMove | null = null,
  ): Promise<TaskDetail> => {
    await decideReview(
      reviewId,
      { decision: "approve" },
      { "Idempotency-Key": createIdempotencyKey() },
    );
    const placed = place
      ? await moveTask(task.id, place, { "Idempotency-Key": createIdempotencyKey() }).catch(
          ignoreRefusedPlacement,
        )
      : null;
    if (placed) storeTask(queryClient, placed);
    void refreshReview(reviewId);
    const title = task.title;
    offerUndo({ task, reviewId, title: t`Approved “${title}”` });
    return placed ?? fetchLatestTask(queryClient, task.id);
  };

  return { approve };
}
