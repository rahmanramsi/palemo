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
      return msg`Not connected · Check your connection`;
    case 400:
      return msg`Something went wrong · Reload`;
    case 401:
      return msg`Session ended`;
    case 403:
      return msg`No permission`;
    case 404:
      return msg`Not found or no access`;
    case 409:
      return msg`The data has changed · Reload`;
    case 412:
      return msg`Changed by someone else · Your input is kept`;
    case 413:
      return msg`Content exceeds the size limit`;
    case 415:
      return msg`Something went wrong · Reload`;
    case 422:
      return msg`Some fields need fixing`;
    case 428:
      return msg`Something went wrong · Reload`;
    case 429:
      return msg`Too many requests · Try again later`;
    case 503:
    case 504:
      return msg`Not available right now · Try again`;
    default:
      return msg`Something went wrong · Try again`;
  }
}

export function problemMessage(error: unknown): MessageDescriptor {
  if (!isApiError(error)) return msg`Something went wrong · Try again`;
  const seconds = error.retryAfter;
  if (seconds !== undefined && seconds > 0 && (error.status === 429 || error.status === 503)) {
    return error.status === 429
      ? msg`Too many requests · Try again in ${seconds} seconds`
      : msg`Not available right now · Try again in ${seconds} seconds`;
  }
  if (!byCode) void loadProblemMessages();
  return byCode?.[error.code] ?? byStatus(error.status);
}

const reloadMessages: readonly (readonly [MessageDescriptor, MessageDescriptor])[] = [
  [msg`Something went wrong · Reload`, msg`Something went wrong`],
  [msg`The data has changed · Reload`, msg`The data has changed`],
  [msg`The board has changed · Reload`, msg`The board has changed`],
  [msg`Request refused · Reload`, msg`Request refused`],
  [msg`The document format changed · Reload`, msg`The document format changed`],
];

export function reloadProblemTitle(error: unknown): MessageDescriptor | undefined {
  const { id } = problemMessage(error);
  return reloadMessages.find(([message]) => message.id === id)?.[1];
}
