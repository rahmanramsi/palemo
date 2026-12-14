// Lazy chunk: "Archive division" confirmation (Organization › Divisions row action, PLAN §4).
// POST /divisions/{id}/archive with If-Match (division version) and one Idempotency-Key per
// confirmation. Success: a toast with "Undo", which restores with the NEW version from the archive
// response (one-shot, its own Idempotency-Key). 412: "changed by someone else" + "Load latest
// version" (the latest division supplies the next If-Match; focus then moves to the confirm
// button). 409 `division_archived` (archived elsewhere): the dialog closes, the lists refresh and a
// toast says so. Not `destructive` (W-31): archiving can be undone.
import { Trans, useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { CircleAlertIcon, RefreshCwIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { createIdempotencyKey, isApiError, isConflictError, isProblem } from "@/api/client";
import type { Division } from "@/api/generated/model/division";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast-manager";
import { archiveDivisionAction } from "@/features/org/mutations";
import { fetchLatestDivision, invalidateDivisionLists } from "@/features/org/queries";
import { useRestoreDivision } from "@/features/org/use-restore-division";
import { RequestIdCopy } from "@/shared/async/request-id";
import { FormErrorAlert } from "@/shared/forms/form-error-alert";
import { ConfirmDialog } from "@/shared/overlays/confirm-dialog";

/** An action in a toast stays long enough to read and reach (UX §6, WCAG 2.2.1). */
const UNDO_TIMEOUT_MS = 10_000;

export default function ArchiveDivisionDialog({
  division: initial,
  open,
  onOpenChange,
  onRemoved,
}: {
  division: Division;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The division left the active list (archived here or elsewhere): the list moves focus. */
  onRemoved?: () => void;
}) {
  const { t } = useLingui();
  const queryClient = useQueryClient();
  const restore = useRestoreDivision();
  // The version sent in If-Match: the row's, replaced only by "Load latest version".
  const [division, setDivision] = useState(initial);
  // One key per confirmation of this version: a repeated click or a retry after a network error
  // replays the same request instead of archiving twice.
  const [key, setKey] = useState(createIdempotencyKey);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(undefined);
  const name = division.name;
  // In the dialog's content: finds its footer to focus the confirm button after "Load latest".
  const anchorRef = useRef<HTMLSpanElement>(null);
  const conflictRef = useRef<HTMLDivElement>(null);
  const [focusConfirm, setFocusConfirm] = useState(0);
  const conflict = isConflictError(error);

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

  const close = () => onOpenChange(false);

  // Archived elsewhere meanwhile: close, refresh the lists and say so.
  const alreadyArchived = (name: string) => {
    void invalidateDivisionLists(queryClient);
    close();
    onRemoved?.();
    toast.add({ type: "info", title: t`${name} is already archived` });
  };

  const showArchived = (archived: Division) => {
    const archivedTitle = t`${name} archived`;
    const undoLabel = t`Undo`;
    const undoKey = createIdempotencyKey();
    let undoing = false;
    const toastId = toast.add({
      type: "success",
      title: archivedTitle,
      timeout: UNDO_TIMEOUT_MS,
      actionProps: {
        children: undoLabel,
        onClick: () => {
          if (undoing) return;
          undoing = true;
          toast.close(toastId);
          void restore(archived, undoKey).then((ok) => {
            if (!ok) undoing = false;
          });
        },
      },
    });
  };

  const confirm = async () => {
    setPending(true);
    setError(undefined);
    try {
      const archived = await archiveDivisionAction(queryClient, division, key);
      close();
      onRemoved?.();
      showArchived(archived);
    } catch (e) {
      if (isProblem(e, "division_archived", 409)) {
        alreadyArchived(name);
      } else {
        setError(e);
      }
    } finally {
      setPending(false);
    }
  };

  const loadLatest = async () => {
    try {
      const latest = await fetchLatestDivision(queryClient, division.id);
      if (latest.archived_at !== null) {
        alreadyArchived(latest.name);
        return;
      }
      void invalidateDivisionLists(queryClient);
      setDivision(latest);
      setKey(createIdempotencyKey());
      setError(undefined);
      setFocusConfirm((n) => n + 1);
    } catch (e) {
      setError(e);
    }
  };

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t`Archive ${name}?`}
      description={
        <span className="grid gap-1">
          <span className="block">{t`Hidden from Overview, lists and pickers`}</span>
          <span className="block">{t`Data is kept`}</span>
          <span className="block">{t`Can be restored`}</span>
        </span>
      }
      confirmLabel={t`Archive division`}
      pending={pending}
      onConfirm={() => void confirm()}
    >
      <span ref={anchorRef} hidden />
      {conflict ? (
        // 412: no "your input is kept" line (FormErrorAlert's form wording); a confirmation has
        // no input (ARCH-6).
        <Alert
          ref={conflictRef}
          tabIndex={-1}
          variant="destructive"
          role="alert"
          className="outline-none"
        >
          <CircleAlertIcon aria-hidden="true" />
          <AlertTitle>
            <Trans>This was changed by someone else</Trans>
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
