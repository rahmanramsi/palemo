import { useLingui } from "@lingui/react/macro";
import { useState, type ReactNode } from "react";

import { isApiError, isPreconditionRequiredError } from "@/api/client";
import { reportError } from "@/app/error-reporter";
import { FormErrorAlert } from "@/shared/forms/form-error-alert";
import { ConfirmDialog } from "@/shared/overlays/confirm-dialog";

export default function DeleteDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description: ReactNode;
  confirmLabel: ReactNode;
  onConfirm: () => Promise<unknown>;
}) {
  const { t } = useLingui();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(undefined);

  const confirm = () => {
    if (pending) return;
    setPending(true);
    setError(undefined);
    void onConfirm()
      .then(() => onOpenChange(false))
      .catch((e: unknown) => {
        if (isPreconditionRequiredError(e)) reportError(e);
        setError(e);
      })
      .finally(() => setPending(false));
  };

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setError(undefined);
        onOpenChange(next);
      }}
      title={title}
      description={description}
      confirmLabel={confirmLabel}
      cancelLabel={t`Cancel`}
      destructive
      pending={pending}
      onConfirm={confirm}
    >
      <FormErrorAlert error={error} unmappedFieldErrors={isApiError(error) ? error.errors : []} />
    </ConfirmDialog>
  );
}
