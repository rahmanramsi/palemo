import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";

import { createIdempotencyKey } from "@/api/client";
import { moveTask } from "@/api/generated/endpoints/tasks/tasks";
import type { TaskDetail } from "@/api/generated/model/taskDetail";
import type { TaskMove } from "@/api/generated/model/taskMove";
import {
  refreshDecision,
  useOfferDecisionUndo,
  useSendDecision,
} from "@/features/reviews/mutations";
import { fetchLatestTask, storeTask } from "@/features/tasks/queries";

const ignoreRefusedPlacement = () => null;

export function useReviewApproval() {
  const { t } = useLingui();
  const queryClient = useQueryClient();
  const offerUndo = useOfferDecisionUndo();
  const sendDecision = useSendDecision();

  const approve = async (
    task: TaskDetail,
    reviewId: string,
    place: TaskMove | null = null,
  ): Promise<TaskDetail> => {
    await sendDecision(reviewId, { decision: "approve", notes: null }, createIdempotencyKey());
    const placed = place
      ? await moveTask(task.id, place, { "Idempotency-Key": createIdempotencyKey() }).catch(
          ignoreRefusedPlacement,
        )
      : null;
    if (placed) storeTask(queryClient, placed);
    const title = task.title;
    offerUndo({ task, reviewId, title: t`Approved “${title}”` });
    const approved = placed ?? (await fetchLatestTask(queryClient, task.id).catch(() => task));
    void refreshDecision(queryClient, task, reviewId);
    return approved;
  };

  return { approve };
}
