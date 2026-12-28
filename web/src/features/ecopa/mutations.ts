import { useQueryClient } from "@tanstack/react-query";

import { isApiError } from "@/api/client";
import {
  getGetEcopaIntegrationQueryKey,
  getListEcopaReconcileRunsQueryKey,
  useDeleteEcopaApiToken,
  usePutEcopaApiToken,
  useRunEcopaReconcile,
} from "@/api/generated/endpoints/platform/platform";
import { useIdempotencyKey } from "@/shared/forms/use-idempotency-key";

function useInvalidateIntegration() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: getGetEcopaIntegrationQueryKey() });
}

export function useSetApiToken() {
  const invalidate = useInvalidateIntegration();
  return usePutEcopaApiToken({ mutation: { onSuccess: () => invalidate() } });
}

export function useDeleteApiToken() {
  const invalidate = useInvalidateIntegration();
  return useDeleteEcopaApiToken({ mutation: { onSuccess: () => invalidate() } });
}

export function useRunReconcile() {
  const queryClient = useQueryClient();
  const keys = useIdempotencyKey();
  const mutation = useRunEcopaReconcile({
    mutation: {
      onSuccess: () =>
        queryClient.invalidateQueries({ queryKey: getListEcopaReconcileRunsQueryKey() }),
    },
  });
  const run = async () => {
    try {
      const accepted = await mutation.mutateAsync({
        headers: { "Idempotency-Key": keys.keyFor("reconcile") },
      });
      keys.reset();
      return accepted;
    } catch (error) {
      if (isApiError(error) && error.status >= 400 && error.status < 500 && error.status !== 429)
        keys.reset();
      throw error;
    }
  };
  return { run, isPending: mutation.isPending, error: mutation.error, reset: mutation.reset };
}
