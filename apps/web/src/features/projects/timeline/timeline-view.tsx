import { Suspense, type ComponentProps } from "react";

import { TimelineSkeleton } from "@/features/projects/timeline/timeline-skeleton";
import { fillHeight } from "@/features/tasks/board/board-fill";
import { BOARD_FILL_H } from "@/features/tasks/board/board-model";
import { lazyWithRetry } from "@/shared/lib/lazy";
import { cn } from "@/shared/lib/utils";

const ProjectTimeline = lazyWithRetry(
  () => import("@/features/projects/timeline/project-timeline"),
);

export function preloadTimeline() {
  void ProjectTimeline.preload();
}

export function ProjectTimelineView(props: ComponentProps<typeof ProjectTimeline>) {
  return (
    <div
      ref={fillHeight}
      className={cn("grid min-w-0 grid-cols-1 grid-rows-[minmax(0,1fr)]", BOARD_FILL_H)}
    >
      <Suspense fallback={<TimelineSkeleton />}>
        <ProjectTimeline {...props} />
      </Suspense>
    </div>
  );
}
