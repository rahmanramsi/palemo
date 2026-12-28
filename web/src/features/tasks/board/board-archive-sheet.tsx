import { useLingui } from "@lingui/react/macro";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Loader2Icon, RotateCcwIcon } from "lucide-react";
import { useState } from "react";

import { getListTasksQueryKey, listTasks } from "@/api/generated/endpoints/tasks/tasks";
import type { Task } from "@/api/generated/model/task";
import { Button } from "@/components/ui/button";
import { ARCHIVE_SUFFIX, archiveParams, type BoardScope } from "@/features/tasks/board/board-model";
import type { TaskFilters } from "@/features/tasks/filters/filter-model";
import { EmptyState } from "@/shared/async/empty-state";
import { ErrorState } from "@/shared/async/error-state";
import { SkeletonBlock } from "@/shared/async/skeletons";
import { nextCursorParam } from "@/shared/data-table/load-more";
import { PicAvatars } from "@/shared/display/pic-avatars";
import { TaskStatusMark } from "@/shared/display/task-status";
import { SideSheet } from "@/shared/overlays/side-sheet";

export default function BoardArchiveSheet({
  scope,
  filters,
  onRestore,
  onClose,
}: {
  scope: BoardScope;
  filters: TaskFilters;
  onRestore: (taskId: string) => Promise<void>;
  onClose: () => void;
}) {
  const { t } = useLingui();
  const [restoring, setRestoring] = useState<string | null>(null);
  const params = archiveParams(scope, filters);
  const query = useInfiniteQuery({
    queryKey: [...getListTasksQueryKey(params), ARCHIVE_SUFFIX],
    queryFn: ({ pageParam, signal }) =>
      listTasks({ ...params, ...(pageParam ? { cursor: pageParam } : {}) }, { signal }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: nextCursorParam,
    enabled: Boolean(scope.division_id),
  });
  const tasks: Task[] = query.data ? query.data.pages.flatMap((p) => p.items) : [];

  const restore = async (taskId: string) => {
    setRestoring(taskId);
    try {
      await onRestore(taskId);
    } finally {
      setRestoring(null);
    }
  };

  return (
    <SideSheet open onClose={onClose} title={t`Archived cards`}>
      <div className="grid min-h-0 flex-1 content-start gap-3 overflow-y-auto overscroll-contain px-4 pb-[max(1rem,env(safe-area-inset-bottom,0px))]">
        {query.isPending ? (
          <div className="grid gap-2" aria-hidden="true">
            <SkeletonBlock className="h-16 rounded-lg" />
            <SkeletonBlock className="h-16 rounded-lg" />
          </div>
        ) : query.error && tasks.length === 0 ? (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        ) : tasks.length === 0 ? (
          <EmptyState kind="no-data" compact title={t`No archived cards`} />
        ) : (
          <ul className="grid gap-2" aria-label={t`Archived cards`}>
            {tasks.map((task) => {
              const title = task.title;
              return (
                <li
                  key={task.id}
                  className="grid gap-2 rounded-lg border bg-card p-3 text-sm"
                  data-board-archived={task.id}
                >
                  <Link
                    to="/tasks/$taskId"
                    params={{ taskId: task.id }}
                    dir="auto"
                    className="line-clamp-3 font-medium [overflow-wrap:anywhere] underline-offset-4 hover:underline focus-visible:underline"
                    title={title}
                  >
                    {title}
                  </Link>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <TaskStatusMark status={task.status} />
                      <PicAvatars people={task.assignees} />
                    </div>
                    {task.permissions?.can_archive === true ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="pointer-coarse:h-11"
                        aria-label={t`Restore ${title}`}
                        disabled={restoring !== null}
                        onClick={() => void restore(task.id)}
                      >
                        {restoring === task.id ? (
                          <Loader2Icon
                            aria-hidden="true"
                            className="animate-spin motion-reduce:animate-none"
                          />
                        ) : (
                          <RotateCcwIcon aria-hidden="true" data-icon="inline-start" />
                        )}
                        {t`Restore`}
                      </Button>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {query.hasNextPage ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="pointer-coarse:h-11"
            disabled={query.isFetchingNextPage}
            onClick={() => void query.fetchNextPage()}
          >
            {query.isFetchingNextPage ? (
              <Loader2Icon aria-hidden="true" className="animate-spin motion-reduce:animate-none" />
            ) : null}
            {t`Load more`}
          </Button>
        ) : null}
      </div>
    </SideSheet>
  );
}
