import { useLingui } from "@lingui/react/macro";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { DownloadUnsavedText } from "@/features/knowledge/document/download-unsaved-text";
import { FormErrorAlert } from "@/shared/forms/form-error-alert";
import { ConfirmDialog } from "@/shared/overlays/confirm-dialog";

export function ConflictDialog({
  open,
  onClose,
  onKeepMine,
  onUseLatest,
  onDownload,
}: {
  open: boolean;
  onClose: () => void;
  onKeepMine: () => Promise<void>;
  onUseLatest: () => Promise<void>;
  onDownload: () => void;
}) {
  const { t } = useLingui();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(undefined);
  const [wasOpen, setWasOpen] = useState(open);
  if (wasOpen !== open) {
    setWasOpen(open);
    setError(undefined);
  }
  const run = async (action: () => Promise<void>) => {
    if (pending) return;
    setPending(true);
    setError(undefined);
    try {
      await action();
    } catch (failure) {
      setError(failure);
    } finally {
      setPending(false);
    }
  };
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !pending) onClose();
      }}
      title={t`This document was changed by someone else`}
      description={t`My version is not saved`}
      confirmLabel={t`Save my version`}
      pending={pending}
      onConfirm={() => void run(onKeepMine)}
      secondaryAction={
        <Button
          type="button"
          variant="outline"
          disabled={pending}
          onClick={() => void run(onUseLatest)}
        >
          {t`Use latest version`}
        </Button>
      }
    >
      <FormErrorAlert error={error} />
      <DownloadUnsavedText onClick={onDownload} />
    </ConfirmDialog>
  );
}
