import { useQueryClient, type QueryClient } from "@tanstack/react-query";

import {
  getGetRecurringSeriesQueryKey,
  getGetTaskQueryKey,
  getListRecurringSeriesQueryKey,
  useCreateRecurringSeries as useCreateRecurringSeriesMutation,
  useCreateTask as useCreateTaskMutation,
} from "@/api/generated/endpoints/tasks/tasks";
import type { RecurringSeries } from "@/api/generated/model/recurringSeries";
import type { RecurringSeriesCreate } from "@/api/generated/model/recurringSeriesCreate";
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

export function storeRecurringSeries(queryClient: QueryClient, series: RecurringSeries) {
  queryClient.setQueryData(getGetRecurringSeriesQueryKey(series.id), series);
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: getListRecurringSeriesQueryKey() }),
    invalidateAfterTaskChange(queryClient, series),
  ]);
}

export function useCreateRecurringSeries() {
  const queryClient = useQueryClient();
  const mutation = useCreateRecurringSeriesMutation({
    mutation: { onSuccess: (series) => storeRecurringSeries(queryClient, series) },
  });
  return useIdempotentAction((data: RecurringSeriesCreate, key) =>
    mutation.mutateAsync({ data, headers: { "Idempotency-Key": key } }),
  );
}
