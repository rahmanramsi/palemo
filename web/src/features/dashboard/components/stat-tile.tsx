import { useLingui } from "@lingui/react/macro";
import type { ReactNode } from "react";

import { SkeletonText } from "@/shared/async/skeletons";
import { HelpPopover } from "@/shared/display/help-popover";
import { cn } from "@/shared/lib/utils";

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
  compactOnPhone?: boolean;
  help?: ReactNode;
  value: ReactNode | undefined;
  note?: ReactNode;
  busy?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "grid min-h-[7.5rem] content-start gap-1 rounded-xl border bg-card p-4 transition-opacity",
        note === undefined
          ? "grid-rows-[minmax(1.25rem,auto)_minmax(2.5rem,auto)_minmax(1.25rem,auto)]"
          : "grid-rows-[minmax(1.25rem,auto)_minmax(2.5rem,auto)_minmax(2rem,auto)] pointer-coarse:grid-rows-[minmax(1.25rem,auto)_minmax(2.5rem,auto)_minmax(2.75rem,auto)]",
        busy && "opacity-60",
        compactOnPhone && "max-sm:min-h-0 max-sm:grid-rows-[auto_auto] max-sm:px-2.5 max-sm:py-3",
        className,
      )}
    >
      <div
        className={cn(
          "flex min-w-0 items-center gap-1",
          compactOnPhone && "min-h-6 max-sm:gap-0.5",
        )}
      >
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
          <SkeletonText
            width="5rem"
            className={cn("h-8 max-w-full", compactOnPhone ? "sm:my-1" : "my-1")}
          />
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

export function NotMeasured() {
  const { t } = useLingui();
  return (
    <>
      <span aria-hidden="true">–</span>
      <span className="sr-only">{t`Not measured yet`}</span>
    </>
  );
}
