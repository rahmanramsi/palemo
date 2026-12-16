import { useQueryClient, type QueryClient } from "@tanstack/react-query";

import { ifMatch } from "@/api/client";
import {
  useEndRecurringSeries as useEndRecurringSeriesMutation,
  useUpdateRecurringSeries as useUpdateRecurringSeriesMutation,
} from "@/api/generated/endpoints/tasks/tasks";
import type { RecurringSeries } from "@/api/generated/model/recurringSeries";
import type { RecurringSeriesPatch } from "@/api/generated/model/recurringSeriesPatch";
import { useIdempotentAction } from "@/shared/forms/use-idempotency-key";
import { storeRecurringSeries } from "@/shared/tasks/mutations";

function refreshSeriesAndOpenTasks(queryClient: QueryClient, series: RecurringSeries) {
  return Promise.all([
    storeRecurringSeries(queryClient, series),
    queryClient.invalidateQueries({
      predicate: (query) => {
        const key = query.queryKey[0];
        return typeof key === "string" && key.startsWith("/api/v1/tasks/");
      },
    }),
  ]);
}

export function useUpdateRecurringSeries() {
  const queryClient = useQueryClient();
  const mutation = useUpdateRecurringSeriesMutation({
    mutation: { onSuccess: (series) => refreshSeriesAndOpenTasks(queryClient, series) },
  });
  return (series: Pick<RecurringSeries, "id" | "version">, data: RecurringSeriesPatch) =>
    mutation.mutateAsync({
      seriesId: series.id,
      data,
      headers: { "If-Match": ifMatch(series.version) },
    });
}

export function useEndRecurringSeries() {
  const queryClient = useQueryClient();
  const mutation = useEndRecurringSeriesMutation({
    mutation: { onSuccess: (series) => refreshSeriesAndOpenTasks(queryClient, series) },
  });
  const end = useIdempotentAction((seriesId: string, key) =>
    mutation.mutateAsync({ seriesId, headers: { "Idempotency-Key": key } }),
  );
  return { end, isPending: mutation.isPending, error: mutation.error, reset: mutation.reset };
}
