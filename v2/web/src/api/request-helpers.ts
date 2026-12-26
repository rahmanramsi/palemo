import { isApiError, isProblem, type ApiError } from "@/api/errors";

export function isInvalidCursorError(error: unknown): error is ApiError {
  return isProblem(error, "invalid_cursor", 400);
}

export function isConflictError(error: unknown): error is ApiError {
  return isApiError(error) && (error.status === 412 || error.code === "checkin_exists");
}

export const isVersionMismatchError = isConflictError;

export function isNotFoundError(error: unknown): boolean {
  return isApiError(error) && error.status === 404;
}

export function isPreconditionRequiredError(error: unknown): error is ApiError {
  return isApiError(error) && error.status === 428;
}

export function createIdempotencyKey(): string {
  return crypto.randomUUID();
}

export function idempotencyKeyHolder(): { current: () => string; reset: () => void } {
  let key: string | undefined;
  return {
    current: () => (key ??= createIdempotencyKey()),
    reset: () => {
      key = undefined;
    },
  };
}

export function ifMatch(versionOrEtag: number | string): string {
  const v = String(versionOrEtag);
  return v.startsWith('"') || v.startsWith('W/"') ? v : `"${v}"`;
}
