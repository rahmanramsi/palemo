import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query";

import { isApiError, isRetryableTimeout, isUnauthenticatedError } from "@/api/client";

const MAX_QUERY_RETRIES = 2;
const MAX_MUTATION_RETRIES = 3;
const MAX_RETRY_DELAY_MS = 60_000;
const MAX_UNREACHABLE_SERVER_RETRIES = 1;
const PERMANENT_SERVER_ERROR_STATUS = 501;

let onUnauthorized: (() => void) | undefined;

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

function retryQuery(failureCount: number, error: unknown): boolean {
  if (failureCount >= MAX_QUERY_RETRIES) return false;
  if (!isApiError(error)) return false;
  if (error.status === 0) return failureCount < MAX_UNREACHABLE_SERVER_RETRIES;
  return (
    error.status === 0 ||
    error.status === 429 ||
    (error.status >= 500 && error.status !== PERMANENT_SERVER_ERROR_STATUS) ||
    isRetryableTimeout(error)
  );
}

function retryMutationOnlyWhenNotApplied(failureCount: number, error: unknown): boolean {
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
      retry: retryMutationOnlyWhenNotApplied,
      retryDelay,
    },
  },
});
