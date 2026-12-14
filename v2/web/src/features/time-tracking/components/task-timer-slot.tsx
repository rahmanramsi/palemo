// Static slot for the task page's timer control (J-S3); the implementation is a lazy chunk.
// While it loads, the placeholder has the loaded layout's size (button row and the one-line time
// log), so the status card doesn't jump when the control appears.
import { Suspense } from "react";

import { lazyWithRetry } from "@/shared/lib/lazy";
import type { TaskDetail } from "@/api/generated/model/taskDetail";
import { useSession } from "@/app/session";
import { canStartTimer } from "@/features/time-tracking/lib/trackable";
import { SkeletonBlock, SkeletonText } from "@/shared/async/skeletons";

const TaskTimerControlImpl = /* @__PURE__ */ lazyWithRetry(
  () => import("@/features/time-tracking/components/task-timer-control"),
);

/**
 * Start/stop timer for one task, in the task's status card (J-S3). `onStarted` runs after a timer
 * started on this task and may return a whole message that replaces "Timer started" in the
 * announcement (F-r6-046).
 */
export function TaskTimerControl({
  task,
  onStarted,
  part = "all",
}: {
  task: TaskDetail;
  onStarted?: () => Promise<string | null>;
  /** `control` = the button row only, `log` = the time log only (see TaskTimerPart). */
  part?: "all" | "control" | "log";
}) {
  const { me } = useSession();
  const canStart = canStartTimer(task);
  // The loaded control shows the time log to the assignee and to anyone who may start a timer.
  const showsLog = canStart || (me !== null && task.assignee_id === me.user.id);
  return (
    <Suspense
      fallback={
        part === "control" ? (
          canStart ? (
            <div aria-hidden="true" className="flex min-h-12 items-center">
              <SkeletonBlock className="h-9 w-32 rounded-lg pointer-coarse:h-11" />
            </div>
          ) : null
        ) : part === "log" ? (
          showsLog ? (
            <div aria-hidden="true" className="grid gap-1 text-sm">
              <SkeletonText width="7rem" />
              <SkeletonText width="60%" />
            </div>
          ) : null
        ) : showsLog ? (
          // Same layout as the loaded control: grid gap-3 border-t pt-4, the min-h-12 button row,
          // then the time log's heading and one line (its loading and empty states are one line).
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
