import { Suspense } from "react";

import { lazyWithRetry } from "@/shared/lib/lazy";
import type { TaskDetail } from "@/api/generated/model/taskDetail";
import { useSession } from "@/app/session";
import { canStartTimer, timerBlockReason } from "@/features/time-tracking/lib/trackable";
import { SkeletonBlock, SkeletonText } from "@/shared/async/skeletons";

const TaskTimerControlImpl = lazyWithRetry(
  () => import("@/features/time-tracking/components/task-timer-control"),
);

export function TaskTimerControl({
  task,
  onStarted,
  part = "all",
}: {
  task: TaskDetail;
  onStarted?: () => Promise<string | null>;
  part?: "all" | "control" | "log";
}) {
  const { me } = useSession();
  const canStart = canStartTimer(task);
  const isAssignee = me !== null && task.assignees.some((a) => a.id === me.user.id);
  const showsLog = canStart || isAssignee;
  return (
    <Suspense
      fallback={
        part === "control" ? (
          canStart ? (
            <div aria-hidden="true" className="flex min-h-12 items-center">
              <SkeletonBlock className="h-9 w-32 rounded-lg pointer-coarse:h-11" />
            </div>
          ) : isAssignee && timerBlockReason(task) ? (
            <SkeletonText width="14rem" className="text-sm" />
          ) : null
        ) : part === "log" ? (
          showsLog ? (
            <div aria-hidden="true" className="grid gap-1 text-sm">
              <SkeletonText width="7rem" />
              <SkeletonText width="60%" />
            </div>
          ) : null
        ) : showsLog ? (
          <div aria-hidden="true" className="grid gap-3 border-t pt-4">
            {canStart ? (
              <div className="flex min-h-12 items-center">
                <SkeletonBlock className="h-9 w-32 rounded-lg pointer-coarse:h-11" />
              </div>
            ) : null}
            <div className="grid gap-1 text-sm">
              <SkeletonText width="7rem" />
              <SkeletonText width="60%" />
            </div>
          </div>
        ) : null
      }
    >
      <TaskTimerControlImpl task={task} onStarted={onStarted} part={part} />
    </Suspense>
  );
}
