// Stat tiles (dataviz: KPI row; UX §7.6). Fixed geometry: the tile has the same height loading and
// loaded (the value line is replaced by a same-height skeleton, and a note always reserves its two
// lines), so nothing shifts (CLS 0). Rows are minimums, not fixed heights: user text spacing
// (WCAG 1.4.12, line-height 1.5) grows the tile instead of cutting the label or the note. Tiles in one grid row stretch to the tallest. Values
// are the API's numbers through useFormat only; Manrope tabular numerals (K-UX2).
import { useLingui } from "@lingui/react/macro";
import type { ReactNode } from "react";

import { SkeletonText } from "@/shared/async/skeletons";
import { HelpPopover } from "@/shared/display/help-popover";
import { cn } from "@/shared/lib/utils";

/** One headline number with a label and an optional note (up to two lines, never cut mid-word). */
export function StatTile({
  label,
  value,
  note,
  help,
  busy = false,
  compactOnPhone = false,
  className,
}: {
  label: string;
  /**
   * Below `sm`: a short tile (smaller value, no note) for a strip of three in one row, so the
   * table under it starts on the first screen (IA-30, F-r4-068).
   */
  compactOnPhone?: boolean;
  /** Definition of the number behind a "?" popover next to the label (W-5), not a caption. */
  help?: ReactNode;
  /** Formatted value; undefined while loading (skeleton of the same height). */
  value: ReactNode | undefined;
  note?: ReactNode;
  /** Previous data shown while the next loads. */
  busy?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "grid min-h-[7.5rem] content-start gap-1 rounded-xl border bg-card p-4 transition-opacity",
        note === undefined
          ? "grid-rows-[minmax(1.25rem,auto)_minmax(2.5rem,auto)_minmax(1.25rem,auto)]"
          : "grid-rows-[minmax(1.25rem,auto)_minmax(2.5rem,auto)_minmax(2rem,auto)]",
        busy && "opacity-60",
        compactOnPhone && "max-sm:min-h-0 max-sm:grid-rows-[auto_auto] max-sm:px-2.5 max-sm:py-3",
        className,
      )}
    >
      <div className={cn("flex min-w-0 items-center gap-1", compactOnPhone && "max-sm:gap-0.5")}>
        <p
          className={cn(
            "truncate text-sm text-muted-foreground",
            compactOnPhone && "max-sm:text-xs",
          )}
        >
          {label}
        </p>
        {help ? <HelpPopover label={label}>{help}</HelpPopover> : null}
      </div>
      <div
        className={cn(
          "font-numeric text-3xl leading-10 font-semibold tabular-nums",
          compactOnPhone && "max-sm:text-2xl max-sm:leading-8",
        )}
      >
        {value === undefined ? (
          <SkeletonText width="5rem" className="h-8 max-w-full align-middle" />
        ) : (
          value
        )}
      </div>
      <p
        className={cn(
          "line-clamp-2 text-xs/4 text-pretty text-muted-foreground",
          compactOnPhone && "max-sm:hidden",
        )}
      >
        {value === undefined ? null : note}
      </p>
    </div>
  );
}

/** "–" for a percentage the API reports as null (nothing measured yet), with a spoken label. */
export function NotMeasured() {
  const { t } = useLingui();
  return (
    <>
      <span aria-hidden="true">–</span>
      <span className="sr-only">{t`Not measured yet`}</span>
    </>
  );
}
