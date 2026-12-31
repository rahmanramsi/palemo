import { useLingui } from "@lingui/react/macro";

import { LoadingStatus, SkeletonBlock, SkeletonText } from "@/shared/async/skeletons";
import { TaskFrame } from "@/features/tasks/detail/task-frame";
import { titleClass } from "@/features/tasks/inline/task-title-editor";
import type { KnownTask } from "@/features/tasks/known-task";
import { useOpenedFromBack } from "@/features/tasks/opened-from";
import { PAGE_HEADING_ID } from "@/shared/components/page-heading-id";
import { useAreaCrumbs } from "@/shared/detail/detail-states";
import { noteSkeletonHeadingFocus } from "@/shared/detail/detail-nav";
import { cn } from "@/shared/lib/utils";
import { LazySafeMarkdown } from "@/shared/lib/lazy-safe-markdown";

export function TaskSkeleton({ task }: { task: KnownTask | undefined }) {
  const { t } = useLingui();
  const areaCrumbs = useAreaCrumbs();
  const back = useOpenedFromBack() ?? areaCrumbs[0];
  return (
    <TaskFrame
      number={task?.key ?? ""}
      title={task?.title ?? ""}
      back={back}
      actions={null}
      panel={
        <div aria-hidden="true" className="grid gap-4">
          <SkeletonText width="5rem" className="h-7" />
          <div className="grid gap-3">
            {Array.from({ length: 3 }, (_, i) => (
              <SkeletonText key={i} width="10rem" className="h-5" />
            ))}
          </div>
        </div>
      }
    >
      {(panelFits) => (
        <>
          <h1
            id={PAGE_HEADING_ID}
            tabIndex={-1}
            className={task ? titleClass : "sr-only"}
            onFocus={noteSkeletonHeadingFocus}
          >
            {task?.title ?? t`Task`}
          </h1>
          <div aria-hidden="true" className={cn("grid gap-5", task && "mt-5")}>
            {task ? null : <SkeletonBlock className="h-8 w-3/4 rounded-lg" />}
            {panelFits ? null : <SkeletonText width="16rem" className="h-20" />}
            <SkeletonBlock className="h-24 rounded-lg" />
          </div>
          <LoadingStatus />
          <div hidden>
            <LazySafeMarkdown fallbackLines={0}>{""}</LazySafeMarkdown>
          </div>
        </>
      )}
    </TaskFrame>
  );
}
