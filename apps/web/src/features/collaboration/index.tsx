import { useLingui } from "@lingui/react/macro";
import { useSearch } from "@tanstack/react-router";
import { Suspense } from "react";

import type { TaskDetail } from "@/api/generated/model/taskDetail";
import { LoadingStatus } from "@/shared/async/skeletons";
import { lazyWithRetry } from "@/shared/lib/lazy";

const TaskComments = lazyWithRetry(
  () => import("@/features/collaboration/components/task-comments"),
);

export const preloadTaskComments = () => void TaskComments.preload();

export function TaskCommentsSection({
  task,
  composerSlot,
}: {
  task: TaskDetail;
  composerSlot: HTMLElement | null;
}) {
  const { t } = useLingui();
  const search = useSearch({ strict: false }) as { comment?: unknown };
  const comment = typeof search.comment === "string" ? search.comment : undefined;
  return (
    <Suspense
      fallback={
        <section aria-label={t`Conversation`} className="min-h-24">
          <LoadingStatus />
        </section>
      }
    >
      <TaskComments task={task} focusCommentId={comment} composerSlot={composerSlot} />
    </Suspense>
  );
}
