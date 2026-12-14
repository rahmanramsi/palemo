// Request helpers that only feature screens (lazy chunks) use: error predicates for specific
// statuses and the Idempotency-Key / If-Match helpers. Re-exported from src/api/client.ts (import
// them from "@/api/client"); kept in their own module so they stay out of the entry chunk.
import { isApiError, isProblem, type ApiError } from "@/api/errors";

/**
 * Every list endpoint may answer `400 invalid_cursor` (stale/foreign cursor). List UIs must not
 * retry it: drop `cursor` from the URL search params to reset to the first page.
 */
export function isInvalidCursorError(error: unknown): error is ApiError {
  return isProblem(error, "invalid_cursor", 400);
}

/**
 * 412 `version_mismatch`: the If-Match version is stale (someone else changed the entity). Keep the
 * user's input and offer "load latest version" (UX §8.4).
 */
export function isConflictError(error: unknown): error is ApiError {
  return isApiError(error) && error.status === 412;
}

/** 412 `version_mismatch` (alias of isConflictError, named after the problem code). */
export const isVersionMismatchError = isConflictError;

/**
 * 404: missing, deleted, or another tenant's id (the API answers the same for all three).
 * Returns a plain boolean (not a type guard) so a `false` result does not narrow the error away.
 */
export function isNotFoundError(error: unknown): boolean {
  return isApiError(error) && error.status === 404;
}

/** 428 `precondition_required`: If-Match was missing (a client bug, never a user error). */
export function isPreconditionRequiredError(error: unknown): error is ApiError {
  return isApiError(error) && error.status === 428;
}

// ---------------------------------------------------------------------------------------------
// Idempotency-Key and If-Match helpers.

/** A new Idempotency-Key for one user action. Reuse it for retries of that same action. */
export function createIdempotencyKey(): string {
  return crypto.randomUUID();
}

/**
 * Holder for one action's key: `current()` creates the key lazily and keeps returning it until
 * `reset()` is called (after success, or when the user edits the payload).
 */
export function idempotencyKeyHolder(): { current: () => string; reset: () => void } {
  let key: string | undefined;
  return {
    current: () => (key ??= createIdempotencyKey()),
    reset: () => {
      key = undefined;
    },
  };
}

/** Format an entity version or ETag as an If-Match value (`"<version>"`). */
export function ifMatch(versionOrEtag: number | string): string {
  const v = String(versionOrEtag);
  return v.startsWith('"') || v.startsWith('W/"') ? v : `"${v}"`;
}
