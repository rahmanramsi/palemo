import { useLingui } from "@lingui/react/macro";
import { useSearch } from "@tanstack/react-router";
import { Suspense } from "react";

import type { TaskDetail } from "@/api/generated/model/taskDetail";
import { LoadingStatus } from "@/shared/async/skeletons";
import { lazyWithRetry } from "@/shared/lib/lazy";

const TaskFeed = lazyWithRetry(() => import("@/features/collaboration/components/task-feed"));

export const preloadTaskFeed = () => void TaskFeed.preload();

export function TaskFeedSection({
  task,
  composerSlot,
}: {
  task: TaskDetail;
  composerSlot: HTMLElement | null;
}) {
  const { t } = useLingui();
  const search = useSearch({ strict: false }) as { comment?: unknown; activity?: unknown };
  const comment = typeof search.comment === "string" ? search.comment : undefined;
  return (
    <Suspense
      fallback={
        <section aria-label={t`Activity`} className="min-h-24">
          <LoadingStatus />
        </section>
      }
    >
      <TaskFeed
        task={task}
        focusCommentId={comment}
        focusActivity={search.activity === "open"}
        composerSlot={composerSlot}
      />
    </Suspense>
  );
}
