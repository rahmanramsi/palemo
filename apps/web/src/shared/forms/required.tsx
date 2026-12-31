import { Trans, useLingui } from "@lingui/react/macro";

import { cn } from "@/shared/lib/utils";

export function RequiredMark() {
  const { t } = useLingui();
  return (
    <>
      <span aria-hidden="true" className="text-destructive after:content-['*'_/_'']" />
      <span className="sr-only">{t`required`}</span>
    </>
  );
}

export function RequiredNote({ className }: { className?: string | undefined }) {
  return (
    <p aria-hidden="true" className={cn("text-sm text-muted-foreground", className)}>
      <span className="text-destructive">*</span> <Trans>Required</Trans>
    </p>
  );
}
