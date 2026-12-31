import type { ReactNode } from "react";

import { EmptyState } from "@/shared/async/empty-state";
import { ErrorState } from "@/shared/async/error-state";
import { LoadingStatus, SkeletonBlock } from "@/shared/async/skeletons";
import { isUnavailableError } from "@/shared/detail/detail-nav";
import { ReaderBody } from "@/shared/list-reader/reader-parts";

export function PanelPending() {
  return (
    <ReaderBody>
      <div aria-hidden="true" className="grid gap-5">
        <div className="grid gap-2">
          <SkeletonBlock className="h-5 w-40 rounded-md" />
          <SkeletonBlock className="h-7.5 w-3/4 rounded-md" />
        </div>
        <SkeletonBlock className="h-16 rounded-lg" />
        <SkeletonBlock className="h-40 rounded-lg" />
      </div>
      <LoadingStatus />
    </ReaderBody>
  );
}

export function PanelError({
  error,
  errorTitle,
  unavailableTitle,
  onRetry,
}: {
  error: unknown;
  errorTitle: string;
  unavailableTitle: string;
  onRetry: () => void;
}) {
  return (
    <ReaderBody>
      {isUnavailableError(error) ? (
        <EmptyState title={unavailableTitle} />
      ) : (
        <ErrorState error={error} title={errorTitle} onRetry={onRetry} />
      )}
    </ReaderBody>
  );
}

export function PanelFact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="col-span-full grid grid-cols-subgrid items-baseline">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 [overflow-wrap:anywhere] tabular-nums">{children}</dd>
    </div>
  );
}

export const panelFactsClass =
  "grid grid-cols-[minmax(8.5rem,auto)_minmax(0,1fr)] gap-x-6 gap-y-2 text-sm";
