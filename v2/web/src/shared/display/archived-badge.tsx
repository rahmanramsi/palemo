// "Archived" status of an archived division (`Division.archived_at`, PLAN §4 "Divisi terarsip"):
// a badge whose date is one hover, tap or keypress away (same focusable-popover pattern as
// RelativeTime; a `title` alone can't be opened by touch or keyboard). The accessible name carries
// the date too, starting with the visible text (label-content-name-mismatch).
import { Popover as PopoverPrimitive } from "@base-ui/react/popover";
import { useLingui } from "@lingui/react/macro";
import { ArchiveIcon } from "lucide-react";

import { PopoverContent } from "@/components/ui/popover";
import { StatusBadge } from "@/shared/display/status-badge";
import { useFormat } from "@/shared/lib/format";

export function ArchivedBadge({ archivedAt }: { archivedAt: string }) {
  const { t } = useLingui();
  const format = useFormat();
  const date = format.timestampDate(archivedAt);
  const label = t`Archived ${date}`;
  return (
    <PopoverPrimitive.Root>
      <PopoverPrimitive.Trigger
        openOnHover
        delay={300}
        aria-label={label}
        // The badge is the target (min 24 px high); the popup is portalled (no layout shift).
        className="inline-flex cursor-default rounded-xl"
      >
        <StatusBadge tone="neutral" icon={ArchiveIcon}>
          {t`Archived`}
        </StatusBadge>
      </PopoverPrimitive.Trigger>
      <PopoverContent side="top" className="w-auto p-2 text-xs">
        <time dateTime={archivedAt} className="font-numeric tabular-nums">
          {label}
        </time>
      </PopoverContent>
    </PopoverPrimitive.Root>
  );
}
