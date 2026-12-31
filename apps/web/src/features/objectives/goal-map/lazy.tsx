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
    <div className={cn("flex", className)}>
      <SkeletonBlock className="min-h-0 flex-1 rounded-lg" />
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
