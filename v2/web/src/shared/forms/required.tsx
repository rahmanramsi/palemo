import { Trans, useLingui } from "@lingui/react/macro";

import { cn } from "@/shared/lib/utils";

/** K-UX13: "*" after a required field's label + visually hidden "required" text. */
export function RequiredMark() {
  const { t } = useLingui();
  return (
    <>
      {/* Generated content with empty alt text: never part of an accessible name, even when the
          label is read through aria-labelledby (comboboxes) where aria-hidden does not apply. */}
      <span aria-hidden="true" className="text-destructive after:content-['*'_/_'']" />
      <span className="sr-only">{t`required`}</span>
    </>
  );
}

/**
 * K-UX13: "* Required" legend at the start of every form with required fields (W-6: said once).
 * Hidden from screen readers: each required label already says "required" (RequiredMark).
 */
export function RequiredNote({ className }: { className?: string | undefined }) {
  return (
    <p aria-hidden="true" className={cn("text-sm text-muted-foreground", className)}>
      <span className="text-destructive">*</span> <Trans>Required</Trans>
    </p>
  );
}
