import { useLingui } from "@lingui/react/macro";
import { useSearch } from "@tanstack/react-router";
import { Suspense } from "react";

import { LoadingStatus } from "@/shared/async/skeletons";
import { lazyWithRetry } from "@/shared/lib/lazy";

const TaskComments = lazyWithRetry(
  () => import("@/features/collaboration/components/task-comments"),
);

export function TaskCommentsSection({ taskId }: { taskId: string }) {
  const { t } = useLingui();
  const search = useSearch({ strict: false }) as { comment?: unknown };
  const focus = typeof search.comment === "string" ? search.comment : undefined;
  return (
    <Suspense
      fallback={
        <section aria-label={t`Comments`} className="min-h-24">
          <LoadingStatus />
        </section>
      }
    >
      <TaskComments taskId={taskId} focusCommentId={focus} />
    </Suspense>
  );
}
