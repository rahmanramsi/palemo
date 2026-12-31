import { useLingui } from "@lingui/react/macro";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";

import { createIdempotencyKey, ifMatch } from "@/api/client";
import { meQueryKey } from "@/api/me-session";
import { getListMyReviewsQueryKey } from "@/api/generated/endpoints/me/me";
import {
  getGetReviewQueryKey,
  undoReviewDecision,
  useDecideReview,
} from "@/api/generated/endpoints/reviews/reviews";
import {
  getGetTaskQueryKey,
  getGetTaskQueryOptions,
  useSubmitTask,
} from "@/api/generated/endpoints/tasks/tasks";
import type { ReviewDecision } from "@/api/generated/model/reviewDecision";
import type { TaskDetail } from "@/api/generated/model/taskDetail";
import { toast } from "@/components/ui/toast-manager";
import { rememberUndoToast } from "@/features/tasks/undo/undo-toasts";
import { settlePendingText } from "@/features/tasks/description/pending-text";
import { whileTaskSaving } from "@/features/tasks/mutations";
import { useActionErrorToast } from "@/shared/async/action-error-toast";
import { useIdempotentAction } from "@/shared/forms/use-idempotency-key";
import { invalidateAfterTaskChange } from "@/shared/lib/task-cache";

export function fetchLatestTask(queryClient: QueryClient, taskId: string) {
  return queryClient.fetchQuery({ ...getGetTaskQueryOptions(taskId), staleTime: 0 });
}

function invalidateQueue(queryClient: QueryClient) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: getListMyReviewsQueryKey() }),
    queryClient.invalidateQueries({ queryKey: meQueryKey(), exact: true }),
  ]);
}

type SubmitPayload = { notes: string | null; version: number };

export function useSubmitForReview(task: TaskDetail) {
  const queryClient = useQueryClient();
  const mutation = useSubmitTask({
    mutation: {
      onSuccess: (updated) => {
        queryClient.setQueryData(getGetTaskQueryKey(updated.id), updated);
        return Promise.all([
          invalidateAfterTaskChange(queryClient, updated),
          invalidateQueue(queryClient),
        ]);
      },
    },
  });
  const submit = useIdempotentAction(async ({ notes, version }: SubmitPayload, key) => {
    const current = await settlePendingText(task.id, version);
    return mutation.mutateAsync({
      taskId: task.id,
      headers: { "Idempotency-Key": key, "If-Match": ifMatch(current) },
      data: notes ? { notes } : {},
    });
  });
  return { submit, isPending: mutation.isPending, error: mutation.error, reset: mutation.reset };
}

export function refreshDecision(queryClient: QueryClient, task: TaskDetail, reviewId: string) {
  return Promise.all([
    invalidateQueue(queryClient),
    queryClient.invalidateQueries({ queryKey: getGetReviewQueryKey(reviewId) }),
    queryClient.invalidateQueries({ queryKey: getGetTaskQueryKey(task.id) }),
    invalidateAfterTaskChange(queryClient, task),
  ]);
}

const DECISION_UNDO_MS = 8000;

export type UndoableDecision = {
  task: TaskDetail;
  reviewId: string;
  title: string;
  description?: string | undefined;
};

export function useOfferDecisionUndo() {
  const { t } = useLingui();
  const queryClient = useQueryClient();
  const showError = useActionErrorToast();
  return ({ task, reviewId, title, description }: UndoableDecision) => {
    const key = createIdempotencyKey();
    const undo = async () => {
      try {
        await whileTaskSaving(queryClient, task.id, () =>
          undoReviewDecision(reviewId, { "Idempotency-Key": key }),
        );
      } catch (e) {
        showError(e, () => fetchLatestTask(queryClient, task.id));
      }
      await refreshDecision(queryClient, task, reviewId);
    };
    const toastId = toast.add({
      type: "success",
      title,
      ...(description ? { description } : {}),
      timeout: DECISION_UNDO_MS,
      actionProps: { children: t`Undo`, onClick: () => void undo() },
    });
    rememberUndoToast(task.id, toastId);
  };
}

export type DecisionPayload = { decision: ReviewDecision; notes: string | null };

export function useSendDecision() {
  const { mutateAsync } = useDecideReview();
  return (reviewId: string, { decision, notes }: DecisionPayload, key: string) =>
    mutateAsync({
      reviewId,
      data: notes ? { decision, notes } : { decision },
      headers: { "Idempotency-Key": key },
    });
}

export function useDecide(task: TaskDetail, reviewId: string) {
  const queryClient = useQueryClient();
  const refresh = () => refreshDecision(queryClient, task, reviewId);
  const send = useSendDecision();
  const decide = useIdempotentAction(async (payload: DecisionPayload, key) => {
    await send(reviewId, payload, key);
    await refresh();
  });
  return { decide, refresh };
}
