import { useQueryClient } from "@tanstack/react-query";

import {
  getGetTaskQueryKey,
  useCreateTask as useCreateTaskMutation,
} from "@/api/generated/endpoints/tasks/tasks";
import type { TaskCreate } from "@/api/generated/model/taskCreate";
import { useIdempotentAction } from "@/shared/forms/use-idempotency-key";
import { invalidateAfterTaskChange } from "@/shared/lib/task-cache";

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
