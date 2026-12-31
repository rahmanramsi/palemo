import { useLingui } from "@lingui/react";
import { Trans } from "@lingui/react/macro";
import { CircleAlertIcon, RefreshCwIcon } from "lucide-react";
import { useEffect, useRef } from "react";

import { isApiError, isConflictError, type ApiFieldError } from "@/api/client";
import { problemMessage, reloadProblemTitle } from "@/api/problem-messages";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ReloadButton } from "@/shared/async/reload-button";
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
  const reloadTitle = reloadProblemTitle(error);
  const problem = i18n._(reloadTitle ?? problemMessage(error));

  return (
    <Alert ref={ref} tabIndex={-1} variant="destructive" role="alert" className="outline-none">
      <CircleAlertIcon aria-hidden="true" />
      <AlertTitle>{conflict || !title ? problem : title}</AlertTitle>
      <AlertDescription className="grid gap-2">
        {title && !conflict ? <p>{problem}</p> : null}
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
        {reloadTitle ? <ReloadButton /> : null}
        {requestId ? <RequestIdCopy requestId={requestId} /> : null}
      </AlertDescription>
    </Alert>
  );
}
