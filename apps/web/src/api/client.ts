export * from "@/api/errors";
export * from "@/api/request-helpers";
import {
  ApiError,
  CLIENT_ERROR_CODES,
  isIdempotencyInProgress,
  type ApiFieldError,
} from "@/api/errors";

let lastRequestId: string | undefined;

export function getLastRequestId(): string | undefined {
  return lastRequestId;
}

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
const MAX_FIELD_ERRORS_READ = 100;

function parseRetryAfter(value: string | null): number | undefined {
  if (!value) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return seconds;
  const date = Date.parse(value);
  if (Number.isNaN(date)) return undefined;
  return Math.max(0, Math.ceil((date - Date.now()) / 1000));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function str(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function parseFieldErrors(value: unknown): ApiFieldError[] {
  if (!Array.isArray(value)) return [];
  const out: ApiFieldError[] = [];
  for (const item of value.slice(0, MAX_FIELD_ERRORS_READ)) {
    if (!isRecord(item)) continue;
    const field = str(item.field);
    const code = str(item.code);
    if (field === undefined || code === undefined) continue;
    out.push({ field, code, message: str(item.message) ?? "" });
  }
  return out;
}

async function toApiError(response: Response): Promise<ApiError> {
  const headerRequestId = response.headers.get("X-Request-Id") ?? undefined;
  const retryAfter = parseRetryAfter(response.headers.get("Retry-After"));
  const contentType = response.headers.get("Content-Type") ?? "";
  const base = {
    status: response.status,
    requestId: headerRequestId,
    retryAfter,
  };

  if (/^application\/(problem\+)?json\b/i.test(contentType)) {
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      body = undefined;
    }
    if (isRecord(body)) {
      return new ApiError({
        ...base,
        code: str(body.code) ?? CLIENT_ERROR_CODES.httpError,
        title: str(body.title) ?? response.statusText,
        type: str(body.type) ?? "about:blank",
        detail: str(body.detail),
        requestId: str(body.request_id) ?? headerRequestId,
        errors: parseFieldErrors(body.errors),
      });
    }
  } else {
    await response.body?.cancel().catch(() => undefined);
  }

  return new ApiError({
    ...base,
    code: CLIENT_ERROR_CODES.httpError,
    title: response.statusText || `HTTP ${response.status}`,
  });
}

const IN_PROGRESS_MAX_RETRIES = 3;
const IN_PROGRESS_DEFAULT_WAIT_S = 1;
const IN_PROGRESS_MAX_WAIT_S = 10;

function wait(ms: number, signal: AbortSignal | null | undefined): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason);
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    function onAbort() {
      clearTimeout(timer);
      reject(signal?.reason);
    }
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export type ApiRequestInit = RequestInit & { onResponseHeaders?: (headers: Headers) => void };

export async function apiFetch<T>(url: string, init: ApiRequestInit = {}): Promise<T> {
  const hasIdempotencyKey = new Headers(init.headers).has("Idempotency-Key");
  for (let attempt = 0; ; attempt++) {
    try {
      return await apiFetchOnce<T>(url, init);
    } catch (error) {
      if (
        !hasIdempotencyKey ||
        attempt >= IN_PROGRESS_MAX_RETRIES ||
        !isIdempotencyInProgress(error)
      ) {
        throw error;
      }
      const seconds = Math.min(
        error.retryAfter ?? IN_PROGRESS_DEFAULT_WAIT_S,
        IN_PROGRESS_MAX_WAIT_S,
      );
      await wait(seconds * 1000, init.signal);
    }
  }
}

async function apiFetchOnce<T>(url: string, apiInit: ApiRequestInit): Promise<T> {
  const { onResponseHeaders, ...init } = apiInit;
  const method = (init.method ?? "GET").toUpperCase();
  if (SAFE_METHODS.has(method) && init.body != null) {
    throw new TypeError(`apiFetch: ${method} request must not carry a body`);
  }

  const headers = new Headers(init.headers);
  if (!headers.has("Accept")) headers.set("Accept", "application/json");
  if (init.body != null && typeof init.body === "string" && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      method,
      headers,
      credentials: "same-origin",
    });
  } catch (cause) {
    const isCancellationNotFailure = cause instanceof DOMException && cause.name === "AbortError";
    if (isCancellationNotFailure) throw cause;
    throw new ApiError({
      status: 0,
      code: CLIENT_ERROR_CODES.network,
      title: "Network error",
      cause,
    });
  }

  const requestId = response.headers.get("X-Request-Id");
  if (requestId) lastRequestId = requestId;

  if (!response.ok) throw await toApiError(response);
  onResponseHeaders?.(response.headers);

  if (response.status === 204 || response.status === 205) {
    await response.body?.cancel().catch(() => undefined);
    return undefined as T;
  }

  const contentType = response.headers.get("Content-Type") ?? "";
  const isJson = /^application\/([\w.+-]+\+)?json\b/i.test(contentType);
  if (response.status === 202 && !isJson) {
    await response.body?.cancel().catch(() => undefined);
    return undefined as T;
  }
  if (!isJson) {
    const text = await response.text();
    if (text === "") return undefined as T;
    throw new ApiError({
      status: response.status,
      code: CLIENT_ERROR_CODES.unexpectedResponse,
      title: "Unexpected response content type",
      requestId: requestId ?? undefined,
    });
  }
  const body: unknown = await response.json();
  if (import.meta.env.DEV && import.meta.hot) {
    const { shapeDevResponse } = await import("@/dev/data-boundary");
    return shapeDevResponse(url, method, body) as T;
  }
  return body as T;
}

export default apiFetch;

export type ErrorType<_T = unknown> = ApiError;
export type BodyType<T> = T;
