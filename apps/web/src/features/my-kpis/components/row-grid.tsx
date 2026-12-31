import { useLingui } from "@lingui/react/macro";

import { SkeletonBlock, SkeletonText } from "@/shared/async/skeletons";
import { cn } from "@/shared/lib/utils";

export const rowGridClass =
  "grid [--clip:2.25rem] pointer-coarse:[--clip:2.75rem] grid-cols-[minmax(0,1fr)_var(--clip)] items-start gap-x-2 px-4 md:px-1 @lg/sheet:grid-cols-[minmax(0,1fr)_13rem_var(--clip)] pointer-coarse:@lg/sheet:grid-cols-[minmax(0,1fr)_16rem_var(--clip)] @4xl/sheet:grid-cols-[minmax(0,1fr)_9.5rem_3.5rem_12rem_15rem_var(--clip)] @4xl/sheet:gap-x-3 pointer-coarse:@4xl/sheet:grid-cols-[minmax(0,1fr)_7rem_3.5rem_10rem_16rem_var(--clip)]";

export const wideOnlyClass = "hidden min-h-9 items-center @4xl/sheet:flex pointer-coarse:min-h-11";

export const groupHeadingClass =
  "flex items-center gap-2 px-4 pt-4 pb-1.5 text-[0.8125rem]/5 font-semibold tabular-nums outline-none md:px-1";

export function SheetHead() {
  const { t } = useLingui();
  return (
    <div
      aria-hidden="true"
      className={cn(
        rowGridClass,
        "sticky top-0 z-20 hidden h-9 items-center border-b bg-background text-[0.8125rem] text-muted-foreground @4xl/sheet:grid",
      )}
    >
      <span className="ps-6">{t`Name`}</span>
      <span>{t`Achievement`}</span>
      <span className="text-end">{t`Weight`}</span>
      <span>{t`Actual and target`}</span>
      <span>{t`Fill in actual`}</span>
      <span className="size-9 pointer-coarse:size-11" />
    </div>
  );
}

export function SheetPending() {
  return (
    <div aria-hidden="true">
      <div className={groupHeadingClass}>
        <SkeletonText width="5rem" className="h-5" />
      </div>
      <div className="divide-y border-y">
        {[0, 1, 2, 3].map((row) => (
          <div key={row} className={cn(rowGridClass, "pt-2.5 pb-1")}>
            <span className="col-span-full flex min-h-11 flex-col gap-1 ps-6 @lg/sheet:col-span-1">
              <SkeletonText width="60%" className="h-4" />
              <SkeletonText width="40%" className="h-3.5" />
            </span>
            <span className={wideOnlyClass}>
              <SkeletonText width="100%" className="h-2" />
            </span>
            <span className={wideOnlyClass} />
            <span className={wideOnlyClass}>
              <SkeletonText width="70%" className="h-4" />
            </span>
            <span className="pb-4.5">
              <SkeletonBlock className="h-9 rounded-lg pointer-coarse:h-11" />
            </span>
            <span className="size-9 pointer-coarse:size-11" />
          </div>
        ))}
      </div>
    </div>
  );
}
