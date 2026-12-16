import { useStore, type AnyFormApi } from "@tanstack/react-form";
import type { ComponentProps, ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { PendingLabel } from "@/shared/async/pending-label";

export function SubmitButton({
  form,
  children,
  pendingLabel,
  className,
  ...props
}: Omit<ComponentProps<typeof Button>, "type" | "children" | "form"> & {
  form: AnyFormApi;
  children: ReactNode;
  pendingLabel: ReactNode;
}) {
  const submitting = useStore(form.store, (s) => s.isSubmitting);
  return (
    <Button
      {...props}
      type="submit"
      className={className}
      aria-disabled={submitting || undefined}
      onClick={(e) => {
        if (submitting) e.preventDefault();
      }}
    >
      <PendingLabel pending={submitting} pendingLabel={pendingLabel}>
        {children}
      </PendingLabel>
    </Button>
  );
}
