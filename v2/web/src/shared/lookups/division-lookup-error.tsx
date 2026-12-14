// Inline error with retry for a failed division lookup (GET /divisions), next to a list's filters.
// The list itself still loads; only the division choices and names are missing. One short line
// that names what failed (W-26, D-14), not a second full error block under the list's own one.
import { Trans, useLingui } from "@lingui/react/macro";
import { CircleAlertIcon } from "lucide-react";

import { Button } from "@/components/ui/button";

export function DivisionLookupError({
  lookup,
}: {
  lookup: { isError: boolean; error: unknown; refetch: () => unknown };
}) {
  const { t } = useLingui();
  if (!lookup.isError) return null;
  return (
    <div role="alert" className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
      <CircleAlertIcon aria-hidden="true" className="size-4 shrink-0 text-destructive" />
      <span>{t`Division choices couldn’t be loaded`}</span>
      <Button
        type="button"
        variant="link"
        size="sm"
        className="h-auto px-0 pointer-coarse:min-h-11"
        onClick={() => void lookup.refetch()}
      >
        <Trans>Try again</Trans>
      </Button>
    </div>
  );
}
