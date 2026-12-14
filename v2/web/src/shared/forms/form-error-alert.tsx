import { useLingui } from "@lingui/react";
import { Trans } from "@lingui/react/macro";
import { CircleAlertIcon, RefreshCwIcon } from "lucide-react";
import { useEffect, useRef } from "react";

import { isApiError, isConflictError, type ApiFieldError } from "@/api/client";
import { problemMessage } from "@/api/problem-messages";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { RequestIdCopy } from "@/shared/async/request-id";
import { namedFieldErrorText } from "@/shared/forms/form-field";

/**
 * Form-level error (UX §8.4), shown above the form fields. Renders nothing without an error.
 * - 412 (stale If-Match): "changed by someone else" + "Load latest version" (`onLoadLatest`). The
 *   user's input stays in the form; the caller refetches the entity so the next save uses the new
 *   version.
 * - 428 and every other problem: the central `problemMessage` (428 reads as a client bug and is
 *   reported by useApiFormErrors).
 * - 422 field errors that match no form field are listed, each naming its field (F-r7-003).
 * The request ID is shown (copyable) for support. Focus moves to the alert when it appears.
 */
export function FormErrorAlert({
  error,
  unmappedFieldErrors = [],
  onLoadLatest,
  title,
}: {
  error: unknown;
  /** The action that failed, e.g. "Decision couldn’t be saved" (W-26); the reason follows. */
  title?: string | undefined;
  unmappedFieldErrors?: readonly ApiFieldError[];
  onLoadLatest?: () => void;
}) {
  const { i18n } = useLingui();
  const ref = useRef<HTMLDivElement>(null);
  const visible = error !== undefined && error !== null;

  useEffect(() => {
    if (visible) ref.current?.focus();
  }, [visible, error]);

  if (!visible) return null;
  const requestId = isApiError(error) ? error.requestId : undefined;
  const conflict = isConflictError(error);

  return (
    <Alert ref={ref} tabIndex={-1} variant="destructive" role="alert" className="outline-none">
      <CircleAlertIcon aria-hidden="true" />
      <AlertTitle>
        {conflict ? (
          <Trans>This was changed by someone else</Trans>
        ) : (
          (title ?? i18n._(problemMessage(error)))
        )}
      </AlertTitle>
      <AlertDescription className="grid gap-2">
        {conflict || title ? <p>{i18n._(problemMessage(error))}</p> : null}
        {unmappedFieldErrors.length > 0 ? (
          <ul className="list-disc pl-4">
            {unmappedFieldErrors.map((fe, i) => (
              <li key={`${fe.field}-${i}`}>{namedFieldErrorText(i18n, fe)}</li>
            ))}
          </ul>
        ) : null}
        {conflict && onLoadLatest ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="w-fit"
            onClick={onLoadLatest}
          >
            <RefreshCwIcon aria-hidden="true" data-icon="inline-start" />
            <Trans>Load latest version</Trans>
          </Button>
        ) : null}
        {requestId ? <RequestIdCopy requestId={requestId} /> : null}
      </AlertDescription>
    </Alert>
  );
}
