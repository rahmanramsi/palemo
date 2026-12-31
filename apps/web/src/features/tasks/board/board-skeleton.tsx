import { fillHeight } from "@/features/tasks/board/board-fill";
import { BOARD_COLUMN_W, BOARD_FILL_H } from "@/features/tasks/board/board-model";
import { SkeletonBlock, SkeletonText } from "@/shared/async/skeletons";
import { cn } from "@/shared/lib/utils";

export const boardColumnClass = "min-h-0 rounded-lg border bg-card";
export const boardCardSkeletonClass = "h-28 w-full rounded-lg";

export function CardSkeletons() {
  return (
    <div className="grid gap-1.5" aria-hidden="true">
      <SkeletonBlock className={boardCardSkeletonClass} />
      <SkeletonBlock className={boardCardSkeletonClass} />
    </div>
  );
}

export function BoardSkeleton() {
  return (
    <div
      ref={fillHeight}
      className={cn("flex gap-2.5 overflow-hidden max-md:-mx-4 max-md:px-4", BOARD_FILL_H)}
      aria-hidden="true"
    >
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className={cn(boardColumnClass, BOARD_COLUMN_W)}>
          <div className="flex h-10 items-center px-3 pointer-coarse:h-11">
            <SkeletonText width="5rem" className="text-sm" />
          </div>
          <div className="px-2">
            <CardSkeletons />
          </div>
        </div>
      ))}
    </div>
  );
}
