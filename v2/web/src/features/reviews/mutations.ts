import { useQueryClient, type QueryClient } from "@tanstack/react-query";

import { ifMatch } from "@/api/client";
import { getListMyReviewsQueryKey } from "@/api/generated/endpoints/me/me";
import { getGetReviewQueryKey, useDecideReview } from "@/api/generated/endpoints/reviews/reviews";
import {
  getGetTaskQueryKey,
  getGetTaskQueryOptions,
  useSubmitTask,
} from "@/api/generated/endpoints/tasks/tasks";
import type { ReviewDecision } from "@/api/generated/model/reviewDecision";
import type { ReviewQueueItem } from "@/api/generated/model/reviewQueueItem";
import type { TaskDetail } from "@/api/generated/model/taskDetail";
import { useIdempotentAction } from "@/shared/forms/use-idempotency-key";
import { invalidateAfterTaskChange } from "@/shared/lib/task-cache";

export function fetchLatestTask(queryClient: QueryClient, taskId: string) {
  return queryClient.fetchQuery({ ...getGetTaskQueryOptions(taskId), staleTime: 0 });
}

function invalidateQueue(queryClient: QueryClient) {
  return queryClient.invalidateQueries({ queryKey: getListMyReviewsQueryKey() });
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
  const submit = useIdempotentAction(({ notes, version }: SubmitPayload, key) =>
    mutation.mutateAsync({
      taskId: task.id,
      headers: { "Idempotency-Key": key, "If-Match": ifMatch(version) },
      data: notes ? { notes } : {},
    }),
  );
  return { submit, isPending: mutation.isPending, error: mutation.error, reset: mutation.reset };
}

export type DecisionPayload = { decision: ReviewDecision; notes: string | null };

export function useDecide(review: ReviewQueueItem) {
  const queryClient = useQueryClient();
  const context = review.task.context;
  const refresh = () =>
    Promise.all([
      invalidateQueue(queryClient),
      queryClient.invalidateQueries({ queryKey: getGetReviewQueryKey(review.id) }),
      queryClient.invalidateQueries({ queryKey: getGetTaskQueryKey(review.task_id) }),
      invalidateAfterTaskChange(queryClient, {
        kpi_id: context.kpi_id,
        project_id: context.project_id,
        context: { objective_id: context.objective_id },
      }),
    ]);
  const mutation = useDecideReview({ mutation: { onSuccess: () => refresh() } });
  const decide = useIdempotentAction((data: DecisionPayload, key) =>
    mutation.mutateAsync({
      reviewId: review.id,
      data: data.notes ? data : { decision: data.decision },
      headers: { "Idempotency-Key": key },
    }),
  );
  return { decide, refresh, isPending: mutation.isPending };
}
