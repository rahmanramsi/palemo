// "?" help popover (W-5, W-36): system rules (risk thresholds, calculation, queue rules) live
// behind a small fixed-size button next to the label they explain, never as permanent text. The
// trigger is a real button (tap + keyboard, not hover-only, UX §6.5) with a fixed size, so it adds
// no layout shift. Opening it portals the popup; nothing on the page moves.
import { useLingui } from "@lingui/react/macro";
import { CircleHelpIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/shared/lib/utils";

export function HelpPopover({
  label,
  triggerLabel,
  children,
  className,
}: {
  /** What the popover explains, e.g. "At risk" (title of the popup and accessible name). */
  label: string;
  /**
   * Accessible name of the "?" when "About <label>" doesn't name the subject, e.g. "Why sync is
   * unavailable" (W-33).
   */
  triggerLabel?: string;
  children: ReactNode;
  className?: string;
}) {
  const { t } = useLingui();
  return (
    <Popover>
      <PopoverTrigger
        aria-label={triggerLabel ?? t`About ${label}`}
        className={cn(
          "relative inline-flex size-6 shrink-0 items-center justify-center rounded-full align-middle text-muted-foreground hover:text-foreground",
          // ≥ 44 px touch target without growing the visible icon (no layout shift).
          "after:absolute after:-inset-3 after:content-[''] pointer-fine:after:-inset-1",
          className,
        )}
      >
        <CircleHelpIcon aria-hidden="true" className="size-4" />
      </PopoverTrigger>
      <PopoverContent side="top" className="w-auto max-w-72">
        <PopoverTitle>{label}</PopoverTitle>
        <div className="text-sm text-pretty text-muted-foreground">{children}</div>
      </PopoverContent>
    </Popover>
  );
}

/** Label + value chip (W-1), e.g. "As of Dec 12" or "Year elapsed 95%". */
export function LabelValue({
  label,
  value,
  className,
}: {
  label: ReactNode;
  value: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex h-6 items-center gap-1 rounded-full bg-muted px-2 text-xs whitespace-nowrap text-muted-foreground",
        className,
      )}
    >
      {label}
      <span className="font-numeric font-medium text-foreground tabular-nums">{value}</span>
    </span>
  );
}
