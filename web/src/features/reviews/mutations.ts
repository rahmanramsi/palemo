import { useQueryClient, type QueryClient } from "@tanstack/react-query";

import { ifMatch } from "@/api/client";
import { meQueryKey } from "@/api/me-session";
import { getListMyReviewsQueryKey } from "@/api/generated/endpoints/me/me";
import { getGetReviewQueryKey, useDecideReview } from "@/api/generated/endpoints/reviews/reviews";
import {
  getGetTaskQueryKey,
  getGetTaskQueryOptions,
  useSubmitTask,
} from "@/api/generated/endpoints/tasks/tasks";
import type { ReviewDecision } from "@/api/generated/model/reviewDecision";
import type { TaskDetail } from "@/api/generated/model/taskDetail";
import { settlePendingText } from "@/features/tasks/description/pending-text";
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

export type DecisionPayload = { decision: ReviewDecision; notes: string | null };

export function useDecide(task: TaskDetail, reviewId: string) {
  const queryClient = useQueryClient();
  const refresh = () =>
    Promise.all([
      invalidateQueue(queryClient),
      queryClient.invalidateQueries({ queryKey: getGetReviewQueryKey(reviewId) }),
      queryClient.invalidateQueries({ queryKey: getGetTaskQueryKey(task.id) }),
      invalidateAfterTaskChange(queryClient, task),
    ]);
  const mutation = useDecideReview({ mutation: { onSuccess: () => refresh() } });
  const decide = useIdempotentAction((data: DecisionPayload, key) =>
    mutation.mutateAsync({
      reviewId,
      data: data.notes ? data : { decision: data.decision },
      headers: { "Idempotency-Key": key },
    }),
  );
  return { decide, refresh, isPending: mutation.isPending };
}
