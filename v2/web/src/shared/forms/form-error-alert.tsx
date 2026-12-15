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

export function FormErrorAlert({
  error,
  unmappedFieldErrors = [],
  onLoadLatest,
  title,
}: {
  error: unknown;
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
