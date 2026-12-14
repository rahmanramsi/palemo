// The single fetch mutator used by every Orval-generated call (PLAN W5, §3; v2/api/PLAN.md §2a).
//
// - Same origin: generated URLs already start with /api/v1 (from `servers` in the spec).
// - `credentials: 'same-origin'`; no CSRF token (the API checks Sec-Fetch-Site/Origin).
// - Success returns the resource directly (no envelope); 204/205 return `undefined`.
// - Every non-2xx becomes an `ApiError`, parsed from RFC 9457 problem+json when possible.
// - Idempotency-Key and If-Match are header parameters in the spec, so Orval (`headers: true`)
//   makes them a required, typed `headers` argument of the generated function / mutation
//   variables. Create one key per user action and reuse it when that action is retried:
//
//     const keyRef = useRef(idempotencyKeyHolder());  // one holder per form/action
//     createTask.mutate(
//       { data, headers: { "Idempotency-Key": keyRef.current.current() } },
//       { onSuccess: () => keyRef.current.reset() }, // the next action gets a fresh key
//     );
//     updateTask.mutate({ taskId, data, headers: { "If-Match": ifMatch(task.version) } });
//
//   Retrying the same action (TanStack retry, manual "try again") reuses the key; reset it after
//   success or when the user changes the payload (otherwise the API answers 422
//   `idempotency_key_reused`). 409 `idempotency_in_progress` (wait and retry the same key) is
//   handled inside apiFetch. User-facing messages for any error: src/api/problem-messages.ts.
//   Extra headers for any call can also go through the hook's `request` option.

export * from "@/api/errors";
// Helpers only feature screens use. A separate module, so the bundler can keep them out of the
// entry chunk (bundle budget); import them from "@/api/client" as before.
export * from "@/api/request-helpers";
import {
  ApiError,
  CLIENT_ERROR_CODES,
  isIdempotencyInProgress,
  type ApiFieldError,
} from "@/api/errors";

// ---------------------------------------------------------------------------------------------
// Request ID tracking (in memory only) for error reports and user-facing error messages.

let lastRequestId: string | undefined;

/** The X-Request-Id of the most recent API response, if any. */
export function getLastRequestId(): string | undefined {
  return lastRequestId;
}

// ---------------------------------------------------------------------------------------------
// The mutator.

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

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
  for (const item of value.slice(0, 100)) {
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
    // Non-problem body (proxy error page, plain text): never surface it, just drain it.
    await response.body?.cancel().catch(() => undefined);
  }

  return new ApiError({
    ...base,
    code: CLIENT_ERROR_CODES.httpError,
    title: response.statusText || `HTTP ${response.status}`,
  });
}

/** 409 idempotency_in_progress: bounded in-mutator retries with the same key (PLAN §3). */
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

/**
 * Orval 8 fetch mutator contract (`override.fetch.includeHttpResponseReturnType: false`):
 * `(url, init) => Promise<T>` where `T` is the success body.
 *
 * A `409 idempotency_in_progress` answer to a request that carries an Idempotency-Key is retried
 * here, with the same key and body, after `Retry-After` (default 1 s, max 10 s), at most 3 times.
 * Other errors surface as `ApiError`; retrying them is TanStack Query's job (query-client.ts).
 */
/**
 * Request options for apiFetch: standard RequestInit plus `onResponseHeaders`, called with the
 * headers of a successful response. Used to read the `ETag` of resources whose body carries no
 * `version` (e.g. `GET /tenant`), for the next If-Match:
 *
 *   getTenant({ signal, onResponseHeaders: (h) => (etag = h.get("ETag")) })
 */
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
    // Mutations never go through GET (no CSRF token; the API relies on HTTP semantics).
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
    const aborted = cause instanceof DOMException && cause.name === "AbortError";
    if (aborted) throw cause; // TanStack Query treats AbortError as cancellation, not failure.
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
  // 202 may carry a JSON body (e.g. `{job_id}` of POST /platform/ecopa/reconcile) or none.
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
  return (await response.json()) as T;
}

export default apiFetch;

/** Error type Orval uses for generated hooks (`ErrorType<T>` in custom mutators). */
export type ErrorType<_T = unknown> = ApiError;
/** Body type Orval uses for generated request bodies. */
export type BodyType<T> = T;
