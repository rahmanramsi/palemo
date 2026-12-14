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

/** Refresh the status (has_api_token, reconcile_available) after a token change. */
function useInvalidateIntegration() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: getGetEcopaIntegrationQueryKey() });
}

/**
 * PUT /platform/ecopa/api-token (write-only; 204, never echoed back). PUT replaces the value, so
 * a retry is safe without an Idempotency-Key (the contract defines none).
 */
export function useSetApiToken() {
  const invalidate = useInvalidateIntegration();
  return usePutEcopaApiToken({ mutation: { onSuccess: () => invalidate() } });
}

/** DELETE /platform/ecopa/api-token (204; idempotent). */
export function useDeleteApiToken() {
  const invalidate = useInvalidateIntegration();
  return useDeleteEcopaApiToken({ mutation: { onSuccess: () => invalidate() } });
}

/**
 * POST /platform/ecopa/reconcile with an Idempotency-Key → 202 `{job_id}`. The key is reused when
 * the same click is retried after a network error, 5xx or 429 (the request may have been applied);
 * it is dropped after success or a definite 4xx (e.g. 409 `reconcile_unavailable`), so the next
 * click after fixing the cause is a new action and not a replay of that answer.
 */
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
