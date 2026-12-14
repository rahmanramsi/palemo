import { useStore, type AnyFormApi } from "@tanstack/react-form";
import { Loader2Icon } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";

import { Button } from "@/components/ui/button";

/**
 * Primary submit button (UX §6.3): while submitting it shows `pendingLabel` ("Saving…") and a
 * spinner that fades in only after 300 ms; it stays focusable and uses `aria-disabled`, and
 * repeated clicks are ignored (the Idempotency-Key also dedupes them).
 */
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
      {submitting ? (
        <Loader2Icon
          aria-hidden="true"
          data-icon="inline-start"
          className="animate-spin transition-opacity delay-300 duration-150 starting:opacity-0 motion-reduce:animate-none"
        />
      ) : null}
      {submitting ? pendingLabel : children}
    </Button>
  );
}
