import { Trans, useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { CircleAlertIcon, RefreshCwIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { createIdempotencyKey, isApiError, isConflictError } from "@/api/client";
import type { KnowledgeDetail } from "@/api/generated/model/knowledgeDetail";
import type { KnowledgeDocumentVersion } from "@/api/generated/model/knowledgeDocumentVersion";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast-manager";
import { fetchLatestKnowledge, invalidateKnowledgeVersions } from "@/features/knowledge/queries";
import { restoreKnowledgeVersion } from "@/features/knowledge/versions";
import { RequestIdCopy } from "@/shared/async/request-id";
import { FormErrorAlert } from "@/shared/forms/form-error-alert";
import { ConfirmDialog, type ConfirmDialogProps } from "@/shared/overlays/confirm-dialog";

export type RestoreTarget = Pick<KnowledgeDocumentVersion, "id" | "number">;

export default function RestoreVersionDialog({
  item,
  version,
  open,
  onOpenChange,
  beforeRestore,
  onRestored,
  finalFocus,
}: {
  item: KnowledgeDetail;
  version: RestoreTarget;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  beforeRestore: () => Promise<KnowledgeDetail | null>;
  onRestored: (next: KnowledgeDetail) => void;
  finalFocus?: ConfirmDialogProps["finalFocus"];
}) {
  const { t } = useLingui();
  const queryClient = useQueryClient();
  const [idempotencyKey, setIdempotencyKey] = useState(createIdempotencyKey);
  const [keyFor, setKeyFor] = useState(version.id);
  const [wasOpen, setWasOpen] = useState(open);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(undefined);
  const conflictRef = useRef<HTMLDivElement>(null);
  const anchorRef = useRef<HTMLSpanElement>(null);
  const [focusConfirm, setFocusConfirm] = useState(0);
  const conflict = isConflictError(error);

  if (keyFor !== version.id) {
    setKeyFor(version.id);
    setIdempotencyKey(createIdempotencyKey());
    setError(undefined);
  }

  if (wasOpen !== open) {
    setWasOpen(open);
    if (open) setError(undefined);
  }

  useEffect(() => {
    if (conflict) conflictRef.current?.focus();
  }, [conflict, error]);

  useEffect(() => {
    if (focusConfirm === 0) return;
    const footer = anchorRef.current
      ?.closest('[data-slot="alert-dialog-content"]')
      ?.querySelector('[data-slot="alert-dialog-footer"]');
    const buttons = footer?.querySelectorAll<HTMLButtonElement>("button");
    buttons?.[buttons.length - 1]?.focus();
  }, [focusConfirm]);

  const number = version.number;
  const saved = item.document?.version_number;
  const current = saved === undefined || !item.working_copy ? saved : saved + 1;
  const next = current === undefined ? undefined : current + 1;

  const confirm = async () => {
    if (pending) return;
    setPending(true);
    setError(undefined);
    try {
      const latest = await beforeRestore();
      if (!latest) return;
      const restored = await restoreKnowledgeVersion(
        queryClient,
        latest,
        version.id,
        idempotencyKey,
      );
      setIdempotencyKey(createIdempotencyKey());
      onOpenChange(false);
      onRestored(restored);
      toast.add({ type: "success", title: t`Version ${number} restored` });
    } catch (e) {
      setError(e);
    } finally {
      setPending(false);
    }
  };

  const loadLatest = async () => {
    try {
      await fetchLatestKnowledge(queryClient, item.id);
      void invalidateKnowledgeVersions(queryClient, item.id);
      setIdempotencyKey(createIdempotencyKey());
      setError(undefined);
      setFocusConfirm((n) => n + 1);
    } catch (e) {
      setError(e);
    }
  };

  const changeOpen = (nextOpen: boolean) => {
    if (!nextOpen && conflict) {
      setError(undefined);
      void fetchLatestKnowledge(queryClient, item.id).catch(() => undefined);
      void invalidateKnowledgeVersions(queryClient, item.id);
    }
    onOpenChange(nextOpen);
  };

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={changeOpen}
      title={t`Restore version ${number}?`}
      description={
        next !== undefined && current !== undefined ? (
          <span className="grid gap-1">
            <span className="block">{t`Saved as version ${next}`}</span>
            <span className="block">{t`Version ${current} stays in the history`}</span>
          </span>
        ) : undefined
      }
      confirmLabel={t`Restore version`}
      pending={pending}
      onConfirm={() => void confirm()}
      {...(finalFocus ? { finalFocus } : {})}
    >
      <span ref={anchorRef} hidden />
      {conflict ? (
        <Alert
          ref={conflictRef}
          tabIndex={-1}
          variant="destructive"
          role="alert"
          className="outline-none"
        >
          <CircleAlertIcon aria-hidden="true" />
          <AlertTitle>
            <Trans>This document was changed by someone else</Trans>
          </AlertTitle>
          <AlertDescription className="grid gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-fit"
              onClick={() => void loadLatest()}
            >
              <RefreshCwIcon aria-hidden="true" data-icon="inline-start" />
              <Trans>Load latest version</Trans>
            </Button>
            {isApiError(error) && error.requestId ? (
              <RequestIdCopy requestId={error.requestId} />
            ) : null}
          </AlertDescription>
        </Alert>
      ) : (
        <FormErrorAlert error={error} />
      )}
    </ConfirmDialog>
  );
}
