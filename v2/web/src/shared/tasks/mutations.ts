import { useQueryClient } from "@tanstack/react-query";

import {
  getGetTaskQueryKey,
  useCreateTask as useCreateTaskMutation,
} from "@/api/generated/endpoints/tasks/tasks";
import type { TaskCreate } from "@/api/generated/model/taskCreate";
import { useIdempotentAction } from "@/shared/forms/use-idempotency-key";
import { invalidateAfterTaskChange } from "@/shared/lib/task-cache";

/**
 * POST /tasks with an Idempotency-Key tied to the payload (a retry of the same payload reuses it).
 * Stores the new task and refreshes My work (/me/tasks), every task list, and the parent KPI
 * (with its objective) or project, so the task shows up at once wherever the user goes next.
 */
export function useCreateTask() {
  const queryClient = useQueryClient();
  const mutation = useCreateTaskMutation({
    mutation: {
      onSuccess: (task) => {
        queryClient.setQueryData(getGetTaskQueryKey(task.id), task);
        return invalidateAfterTaskChange(queryClient, task);
      },
    },
  });
  return useIdempotentAction((data: TaskCreate, key) =>
    mutation.mutateAsync({ data, headers: { "Idempotency-Key": key } }),
  );
}
