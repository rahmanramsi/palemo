import type { ReactNode } from "react";

import { SkeletonText } from "@/shared/async/skeletons";

export const figureListClass = "border-t pt-2";

export function Figure({
  label,
  note,
  children,
}: {
  label: string;
  note?: ReactNode;
  children: ReactNode | undefined;
}) {
  return (
    <div className="flex min-h-8 items-center justify-between gap-4 text-sm pointer-coarse:min-h-11">
      <dt className="min-w-0 text-muted-foreground">{label}</dt>
      <dd className="flex min-h-6 min-w-10 flex-wrap items-center justify-end gap-x-3 font-numeric font-medium tabular-nums pointer-coarse:min-h-11">
        {children === undefined ? (
          <SkeletonText width="2.5rem" className="h-4" />
        ) : (
          <>
            {note}
            {children}
          </>
        )}
      </dd>
    </div>
  );
}

export function LeadFigure({
  label,
  value,
  note,
}: {
  label: string;
  value: ReactNode | undefined;
  note?: ReactNode;
}) {
  return (
    <>
      <p className="text-sm text-muted-foreground">{label}</p>
      <div className="mt-1 flex min-h-10 flex-wrap items-baseline gap-x-2.5">
        {value === undefined ? (
          <SkeletonText width="6rem" className="h-9 self-center" />
        ) : (
          <>
            <span className="font-numeric text-[2.125rem] leading-10 font-semibold tracking-tight tabular-nums">
              {value}
            </span>
            {note ? <span className="text-sm text-muted-foreground">{note}</span> : null}
          </>
        )}
      </div>
    </>
  );
}
