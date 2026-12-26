import { Trans, useLingui } from "@lingui/react/macro";
import { DownloadIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/shared/overlays/confirm-dialog";

export default function DocumentConflictDialog({
  open,
  onOpenChange,
  onOverwrite,
  onDownload,
  downloadLabel,
  pending,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onOverwrite: () => void;
  onDownload: () => void;
  downloadLabel: ReactNode;
  pending: boolean;
}) {
  const { t } = useLingui();
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t`This document was changed by someone else`}
      description={<Trans>Your version is not saved yet.</Trans>}
      confirmLabel={<Trans>Save your version</Trans>}
      onConfirm={onOverwrite}
      pending={pending}
      secondaryAction={
        <Button type="button" variant="outline" onClick={onDownload}>
          <DownloadIcon aria-hidden="true" data-icon="inline-start" />
          {downloadLabel}
        </Button>
      }
    />
  );
}
