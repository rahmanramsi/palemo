import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query";

import { isApiError, isRetryableTimeout, isUnauthenticatedError } from "@/api/client";

// Shared QueryClient (W4). Requests receive the Query `signal` so stale requests are cancelled.
// Global handling of the API error contract (PLAN §3):
// - 401 → /login?redirect=<current path> (handler registered by the router, setUnauthorizedHandler).
// - 429 → retried after `Retry-After`.
// - 503 timeouts / 409 `lock_timeout` → retried after `Retry-After`; for mutations the same
//   Idempotency-Key makes this safe. 409 `idempotency_in_progress` is retried inside apiFetch.
// - Other 4xx (400 invalid_cursor, 403, 404, 412, 422, 428, ...) are never retried; screens show
//   them via problemMessage() (src/api/problem-messages.ts).

const MAX_QUERY_RETRIES = 2;
const MAX_MUTATION_RETRIES = 3;
const MAX_RETRY_DELAY_MS = 60_000;

let onUnauthorized: (() => void) | undefined;

/** Registers the 401 handler (navigate to /login). Kept separate to avoid an import cycle. */
export function setUnauthorizedHandler(handler: () => void): void {
  onUnauthorized = handler;
}

function handleUnauthorized(error: unknown): void {
  if (isUnauthenticatedError(error)) onUnauthorized?.();
}

function retryDelay(attempt: number, error: unknown): number {
  if (isApiError(error) && error.retryAfter !== undefined) {
    return Math.min(error.retryAfter * 1000, MAX_RETRY_DELAY_MS);
  }
  return Math.min(1000 * 2 ** attempt, 30_000);
}

/** Queries: retry network errors (once), 5xx (not 501: permanent), 409 lock_timeout and 429. */
function retryQuery(failureCount: number, error: unknown): boolean {
  if (failureCount >= MAX_QUERY_RETRIES) return false;
  if (!isApiError(error)) return false;
  // Unreachable server: one quick retry, so the error (and its Try again) shows within seconds.
  if (error.status === 0) return failureCount < 1;
  return (
    error.status === 0 ||
    error.status === 429 ||
    (error.status >= 500 && error.status !== 501) ||
    isRetryableTimeout(error)
  );
}

/**
 * Mutations: only retry when the API says the request was not applied (429, 503 timeout, 409
 * lock_timeout), so a retry with the same Idempotency-Key cannot double-apply.
 */
function retryMutation(failureCount: number, error: unknown): boolean {
  if (failureCount >= MAX_MUTATION_RETRIES) return false;
  if (!isApiError(error)) return false;
  return error.status === 429 || isRetryableTimeout(error);
}

export const queryClient = new QueryClient({
  queryCache: new QueryCache({
    onError: (error) => handleUnauthorized(error),
  }),
  mutationCache: new MutationCache({
    onError: (error) => handleUnauthorized(error),
  }),
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: false,
      retry: retryQuery,
      retryDelay,
    },
    mutations: {
      retry: retryMutation,
      retryDelay,
    },
  },
});
