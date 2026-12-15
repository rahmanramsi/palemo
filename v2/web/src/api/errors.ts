export type ApiFieldError = {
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

export const CLIENT_ERROR_CODES = {
  network: "network_error",
  aborted: "aborted",
  unexpectedResponse: "unexpected_response",
  httpError: "http_error",
} as const;

export class ApiError extends Error {
  override readonly name = "ApiError";
  readonly status: number;
  readonly code: string;
  readonly title: string;
  readonly detail: string | undefined;
  readonly type: string;
  readonly requestId: string | undefined;
  readonly errors: readonly ApiFieldError[];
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

  fieldErrors(): Record<string, string[]> {
    const out: Record<string, string[]> = {};
    for (const e of this.errors) (out[e.field] ??= []).push(e.code);
    return out;
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

export function isProblem(error: unknown, code: string, status?: number): error is ApiError {
  return (
    isApiError(error) && error.code === code && (status === undefined || error.status === status)
  );
}

export function isUnauthenticatedError(error: unknown): error is ApiError {
  return isApiError(error) && error.status === 401;
}

export function isForbiddenError(error: unknown): error is ApiError {
  return isApiError(error) && error.status === 403;
}

export function isRetryableTimeout(error: unknown): error is ApiError {
  if (!isApiError(error)) return false;
  return error.status === 503 || isProblem(error, "lock_timeout", 409);
}

export function isIdempotencyInProgress(error: unknown): error is ApiError {
  return isProblem(error, "idempotency_in_progress", 409);
}
