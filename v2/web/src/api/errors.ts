// API error types and classification helpers (RFC 9457 problem+json, PLAN §3). Re-exported from
// src/api/client.ts, so `import { isForbiddenError } from "@/api/client"` keeps working. Predicates
// that only feature screens use live in request-helpers.ts (kept out of the entry chunk).
// User-facing messages for any error: src/api/problem-messages.ts.

export type ApiFieldError = {
  /** Request field name (snake_case, dotted/indexed for nested values). */
  field: string;
  code: string;
  message: string;
};

export type ProblemDetails = {
  type: string;
  title: string;
  status: number;
  detail?: string;
  instance?: string;
  code: string;
  request_id: string;
  errors?: ApiFieldError[];
};

/** Codes produced by the client itself (never by the API). */
export const CLIENT_ERROR_CODES = {
  network: "network_error",
  aborted: "aborted",
  unexpectedResponse: "unexpected_response",
  httpError: "http_error",
} as const;

export class ApiError extends Error {
  override readonly name = "ApiError";
  /** HTTP status; 0 for network failures and aborts. */
  readonly status: number;
  /** Stable machine-readable code: branch and translate on this, never on `title`. */
  readonly code: string;
  readonly title: string;
  readonly detail: string | undefined;
  readonly type: string;
  /** From the problem body, falling back to the X-Request-Id header. */
  readonly requestId: string | undefined;
  readonly errors: readonly ApiFieldError[];
  /** Seconds from the Retry-After header (429, 503 timeouts, 409 lock_timeout), if present. */
  readonly retryAfter: number | undefined;

  constructor(init: {
    status: number;
    code: string;
    title: string;
    type?: string;
    detail?: string | undefined;
    requestId?: string | undefined;
    errors?: readonly ApiFieldError[];
    retryAfter?: number | undefined;
    cause?: unknown;
  }) {
    super(init.detail ?? init.title, init.cause === undefined ? undefined : { cause: init.cause });
    this.status = init.status;
    this.code = init.code;
    this.title = init.title;
    this.type = init.type ?? "about:blank";
    this.detail = init.detail;
    this.requestId = init.requestId;
    this.errors = init.errors ?? [];
    this.retryAfter = init.retryAfter;
  }

  /** Field errors keyed by request field name, for mapping onto form fields (422). */
  fieldErrors(): Record<string, string[]> {
    const out: Record<string, string[]> = {};
    for (const e of this.errors) (out[e.field] ??= []).push(e.code);
    return out;
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

/** True when `error` is an ApiError with this problem `code` (optionally also this HTTP status). */
export function isProblem(error: unknown, code: string, status?: number): error is ApiError {
  return (
    isApiError(error) && error.code === code && (status === undefined || error.status === status)
  );
}

/** 401: no valid session. */
export function isUnauthenticatedError(error: unknown): error is ApiError {
  return isApiError(error) && error.status === 401;
}

/** 403: signed in but not allowed. */
export function isForbiddenError(error: unknown): error is ApiError {
  return isApiError(error) && error.status === 403;
}

/**
 * Server deadline exceeded (`503 timeout`/`query_timeout`/`transaction_timeout`) or a row lock that
 * timed out (`409 lock_timeout`). Nothing was applied; the same request (same Idempotency-Key) may
 * be retried after `retryAfter` seconds.
 */
export function isRetryableTimeout(error: unknown): error is ApiError {
  if (!isApiError(error)) return false;
  return error.status === 503 || isProblem(error, "lock_timeout", 409);
}

/** 409 `idempotency_in_progress`: the same Idempotency-Key is still being processed. */
export function isIdempotencyInProgress(error: unknown): error is ApiError {
  return isProblem(error, "idempotency_in_progress", 409);
}
