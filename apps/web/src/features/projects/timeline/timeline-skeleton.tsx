import { LoadingStatus, SkeletonBlock } from "@/shared/async/skeletons";

export function TimelineSkeleton() {
  return (
    <div className="flex h-full min-h-0 flex-col gap-2" aria-busy="true">
      <LoadingStatus />
      <SkeletonBlock className="h-9 w-64 shrink-0 pointer-coarse:h-11" />
      <SkeletonBlock className="min-h-0 flex-1 rounded-[10px]" />
    </div>
  );
}
