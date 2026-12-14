// The ONE place where API problem codes (RFC 9457 `code`, `errors[].code`) become user-facing text
// (PLAN §3, UX §8.4, W10), together with field-messages.ts (`errors[].code`) and
// ecopa-login-messages.ts, which are split out to keep them off the entry chunk. Screens call
// problemMessage()/fieldErrorMessage() and never compare or hard-code problem codes themselves;
// branch with the helpers in src/api/client.ts instead.
// Codes come from v2/api/openapi.yaml (components.responses descriptions and endpoint
// descriptions). Unknown codes fall back to a generic message for the HTTP status, so a new API
// code never shows English `title`/`detail` text to users.
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";

import { isApiError } from "@/api/client";

/**
 * Messages by problem `code` live in problem-codes.ts (lazy chunk, status-independent; codes are
 * unique across statuses). Until it has loaded, the generic message per HTTP status is used.
 */
let byCode: Record<string, MessageDescriptor> | undefined;
let loading: Promise<void> | undefined;

/** Load the code messages once (idempotent; a failed load is retried on the next call). */
export function loadProblemMessages(): Promise<void> {
  loading ??= import("@/api/problem-codes").then(
    (m) => {
      byCode = m.byCode;
    },
    () => {
      loading = undefined;
    },
  );
  return loading;
}

/** Preload the code messages when the browser is idle (called once from src/main.tsx). */
export function preloadProblemMessages(): void {
  const start = () => void loadProblemMessages();
  if (typeof requestIdleCallback === "function") requestIdleCallback(start, { timeout: 5000 });
  else setTimeout(start, 2000);
}

/** Generic fallback by HTTP status for codes this map doesn't know (yet). */
function byStatus(status: number): MessageDescriptor {
  switch (status) {
    case 0:
      return msg`Can’t reach the server. Check your connection and try again.`;
    case 400:
      return msg`The request had an invalid value. Reload the page and try again.`;
    case 401:
      return msg`Your session has ended. Sign in again to continue.`;
    case 403:
      return msg`You don’t have permission to do this.`;
    case 404:
      return msg`This item doesn’t exist, or you don’t have access to it.`;
    case 409:
      return msg`This change conflicts with the current data. Reload and try again.`;
    case 412:
      return msg`Someone else changed this since you opened it. Load the latest version to continue; your input is kept.`;
    case 413:
      return msg`This is too large to save. Shorten it and try again.`;
    case 415:
      return msg`The app sent a request in an unsupported format. Reload the page and try again.`;
    case 422:
      return msg`Some fields need to be fixed.`;
    case 428:
      return msg`The app sent an incomplete request. Reload the page and try again.`;
    case 429:
      return msg`Too many requests. Wait a moment and try again.`;
    case 503:
    case 504:
      return msg`Not available right now. Try again.`;
    default:
      // The request ID is shown next to the message only when there is one (F-r4-046).
      return msg`Unexpected error. Try again.`;
  }
}

/**
 * User-facing message for any error (ApiError or not). 429/503 with `Retry-After` say how long to
 * wait. Show `error.requestId` next to it (small, copyable) for 403/404/429/5xx (UX §8.4).
 */
export function problemMessage(error: unknown): MessageDescriptor {
  if (!isApiError(error)) return msg`Unexpected error. Try again.`;
  const seconds = error.retryAfter;
  if (seconds !== undefined && seconds > 0 && (error.status === 429 || error.status === 503)) {
    return error.status === 429
      ? msg`Too many requests. Try again in ${seconds} seconds.`
      : msg`Not available right now. Try again in ${seconds} seconds.`;
  }
  if (!byCode) void loadProblemMessages();
  return byCode?.[error.code] ?? byStatus(error.status);
}
