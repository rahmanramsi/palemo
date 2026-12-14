import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { Trans } from "@lingui/react/macro";
import { CircleAlertIcon } from "lucide-react";

import { isApiError } from "@/api/client";
import { problemMessage } from "@/api/problem-messages";
import { Button } from "@/components/ui/button";
import { RequestIdCopy } from "@/shared/async/request-id";
import { cn } from "@/shared/lib/utils";

/**
 * Body text next to a "Try again" button (W-26, W-22, F-r6-010): the button is the instruction, so
 * the text names only the state ("Not available right now", not "… Try again."), and a server
 * error under a title that already says what failed gets no body at all. A wait time from
 * Retry-After and every specific problem keep the full message. Status-based on purpose: this
 * file is not in the entry chunk, problem-messages.ts is (codes stay there, PLAN §3).
 */
function retryBodyMessage(error: unknown, hasTitle: boolean): MessageDescriptor | null {
  if (!isApiError(error)) return hasTitle ? null : msg`Not available right now`;
  if (error.retryAfter !== undefined && error.retryAfter > 0) return problemMessage(error);
  if (error.status === 0) return msg`Can’t reach the server. Check your connection.`;
  if (error.status === 429) return msg`Too many requests`;
  if (error.status === 503 || error.status === 504) return msg`Not available right now`;
  if (error.status >= 500) return hasTitle ? null : msg`Not available right now`;
  return problemMessage(error);
}

/**
 * Error inside a content area (table, card, panel): translated problem message, copyable request
 * ID and a retry button (UX §9.5). Filters and the rest of the page stay intact.
 */
export function ErrorState({
  error,
  title,
  onRetry,
  className,
}: {
  error: unknown;
  /** What failed, e.g. "Tasks couldn’t be loaded" (W-26); the problem message follows it. */
  title?: string | undefined;
  /** Usually `query.refetch`. Omit when retrying cannot help. */
  onRetry?: () => void;
  className?: string | undefined;
}) {
  const { i18n } = useLingui();
  const requestId = isApiError(error) ? error.requestId : undefined;
  // Retrying cannot change a 403 (no permission) or 404 (gone / no access): no retry button.
  const canRetry = !(isApiError(error) && (error.status === 403 || error.status === 404));
  const showRetry = Boolean(onRetry) && canRetry;
  const body = showRetry ? retryBodyMessage(error, Boolean(title)) : problemMessage(error);
  return (
    <div
      role="alert"
      className={cn(
        "grid justify-items-center gap-3 rounded-xl border border-dashed border-input px-4 py-10 text-center",
        className,
      )}
    >
      <CircleAlertIcon aria-hidden="true" className="size-6 text-destructive" />
      {title ? <p className="font-heading text-base font-semibold">{title}</p> : null}
      {body ? <p className="max-w-[55ch] text-sm break-words">{i18n._(body)}</p> : null}
      {requestId ? <RequestIdCopy requestId={requestId} /> : null}
      {showRetry ? (
        <Button type="button" variant="outline" onClick={onRetry}>
          <Trans>Try again</Trans>
        </Button>
      ) : null}
    </div>
  );
}
