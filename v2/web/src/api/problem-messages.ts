import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";

import { isApiError } from "@/api/client";

let byCode: Record<string, MessageDescriptor> | undefined;
let loading: Promise<void> | undefined;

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

export function preloadProblemMessages(): void {
  const start = () => void loadProblemMessages();
  if (typeof requestIdleCallback === "function") requestIdleCallback(start, { timeout: 5000 });
  else setTimeout(start, 2000);
}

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
      return msg`Unexpected error. Try again.`;
  }
}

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
