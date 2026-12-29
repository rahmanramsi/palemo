import { Suspense, type ComponentProps } from "react";

import { LoadingStatus, SkeletonBlock } from "@/shared/async/skeletons";
import { lazyWithRetry } from "@/shared/lib/lazy";
import { cn } from "@/shared/lib/utils";

const LazyDivisionGoalMap = lazyWithRetry(
  () => import("@/features/objectives/goal-map/division-goal-map"),
);

export type DivisionGoalMapEntryProps = ComponentProps<typeof LazyDivisionGoalMap>;

export function GoalMapFallback({ className }: { className?: string | undefined }) {
  return (
    <div className={cn("grid grid-rows-[auto_minmax(0,1fr)] gap-2", className)}>
      <div aria-hidden="true" className="flex justify-end gap-2">
        <SkeletonBlock className="size-9 rounded-lg pointer-coarse:size-11" />
        <SkeletonBlock className="size-9 rounded-lg pointer-coarse:size-11" />
      </div>
      <SkeletonBlock className="min-h-0 rounded-xl" />
      <LoadingStatus />
    </div>
  );
}

export function DivisionGoalMapEntry(props: DivisionGoalMapEntryProps) {
  return (
    <Suspense fallback={<GoalMapFallback className={props.className} />}>
      <LazyDivisionGoalMap {...props} />
    </Suspense>
  );
}

export function preloadDivisionGoalMap() {
  void LazyDivisionGoalMap.preload();
}
