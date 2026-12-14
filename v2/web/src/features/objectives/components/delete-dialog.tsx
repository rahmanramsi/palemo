// Lazy chunk: delete confirmation for an objective or a KPI (UX §6.4, not URL-driven). Shows API
// errors in place (409 `objective_has_kpis` / `kpi_has_tasks`, 412, 403 `objective_year_closed`).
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
  /** Resolves after the delete succeeded (the dialog then closes). */
  onConfirm: () => Promise<unknown>;
}) {
  const { t } = useLingui();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(undefined);

  // A promise chain, not try/finally: the React Compiler skips components with `finally`.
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
