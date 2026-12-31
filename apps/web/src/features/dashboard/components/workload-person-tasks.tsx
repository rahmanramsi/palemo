import { useLingui } from "@lingui/react/macro";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useRef, type RefObject } from "react";

import { getListTasksQueryKey, listTasks } from "@/api/generated/endpoints/tasks/tasks";
import type { ListTasksParams } from "@/api/generated/model/listTasksParams";
import type { Task } from "@/api/generated/model/task";
import type { UserSummary } from "@/api/generated/model/userSummary";
import { MoveTaskMenu } from "@/features/dashboard/components/move-task-menu";
import { useMoveTaskToPerson } from "@/features/dashboard/use-move-task";
import { EmptyState } from "@/shared/async/empty-state";
import { ErrorState } from "@/shared/async/error-state";
import { LoadingStatus, SkeletonBlock } from "@/shared/async/skeletons";
import { flattenPages, LoadMoreButton, nextCursorParam } from "@/shared/data-table/load-more";
import { DueDate } from "@/shared/display/due-date";
import { TaskParent } from "@/shared/display/task-parent";
import { TaskStatusBadge } from "@/shared/display/task-status";
import { OverlayBody } from "@/shared/overlays/overlay-layout";
import { SideSheet } from "@/shared/overlays/side-sheet";

const PAGE_SIZE = 25;
const SEPARATE_FROM_PLAIN_LIST_CACHE_SUFFIX = "infinite";

function usePersonOpenTasks(divisionId: string | undefined, assigneeId: string | undefined) {
  const params: ListTasksParams = {
    division_id: divisionId ?? "",
    assignee_id: assigneeId ?? "",
    open: true,
    limit: PAGE_SIZE,
  };
  return useInfiniteQuery({
    queryKey: [...getListTasksQueryKey(params), SEPARATE_FROM_PLAIN_LIST_CACHE_SUFFIX] as const,
    queryFn: ({ pageParam, signal }) =>
      listTasks({ ...params, ...(pageParam ? { cursor: pageParam } : {}) }, { signal }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: nextCursorParam,
    enabled: Boolean(divisionId && assigneeId),
  });
}

export default function WorkloadPersonTasksSheet({
  open,
  onClose,
  finalFocus,
  divisionId,
  divisionName,
  person,
  members,
}: {
  open: boolean;
  onClose: () => void;
  finalFocus?: RefObject<HTMLElement | null>;
  divisionId: string | undefined;
  divisionName: string | undefined;
  person: { id: string; name: string | undefined } | undefined;
  members: readonly UserSummary[];
}) {
  const { t } = useLingui();
  const query = usePersonOpenTasks(divisionId, person?.id);
  const tasks = flattenPages(query.data);
  const name = person?.name;
  const { move, movingId } = useMoveTaskToPerson();
  const listRef = useRef<HTMLDivElement>(null);
  const moveAway = async (task: Task, to: UserSummary) => {
    if (!person || !(await move(task, person.id, to))) return;
    requestAnimationFrame(() => {
      if (document.activeElement === document.body) listRef.current?.focus();
    });
  };

  let body;
  if (query.isPending) {
    body = (
      <>
        <div className="grid gap-2" aria-hidden="true">
          {Array.from({ length: 4 }, (_, i) => (
            <SkeletonBlock key={i} className="h-[5.5rem] rounded-xl" />
          ))}
        </div>
        <LoadingStatus label={t`Loading tasks…`} />
      </>
    );
  } else if (query.error && tasks.length === 0) {
    body = (
      <ErrorState
        error={query.error}
        title={t`Tasks couldn’t be loaded`}
        onRetry={() => void query.refetch()}
      />
    );
  } else if (tasks.length === 0) {
    body = <EmptyState kind="no-data" title={t`No open tasks`} />;
  } else {
    body = (
      <>
        <ul className="grid gap-2" aria-label={t`Open tasks`}>
          {tasks.map((task) => (
            <li
              key={task.id}
              className="grid grid-cols-[minmax(0,1fr)] gap-1.5 rounded-xl border bg-card p-3"
            >
              <div className="flex items-start justify-between gap-3">
                <Link
                  to="/tasks/$taskId"
                  params={{ taskId: task.id }}
                  className="min-w-0 font-medium [overflow-wrap:anywhere] underline-offset-4 hover:underline focus-visible:underline relative pointer-coarse:after:absolute pointer-coarse:after:-inset-x-1 pointer-coarse:after:-inset-y-3"
                >
                  {task.title}
                </Link>
                <TaskStatusBadge status={task.status} />
              </div>
              <TaskParent context={task.context} compact />
              <div className="flex min-h-8 flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <DueDate dueDate={task.due_date} className="text-sm" />
                {task.permissions?.can_edit && members.length > 0 ? (
                  <MoveTaskMenu
                    task={task}
                    members={members}
                    pending={movingId === task.id}
                    disabled={movingId !== null}
                    onMove={(to) => void moveAway(task, to)}
                  />
                ) : null}
              </div>
            </li>
          ))}
        </ul>
        {query.isFetchNextPageError ? (
          <ErrorState
            className="mt-2"
            error={query.error}
            onRetry={() => void query.fetchNextPage()}
          />
        ) : (
          <LoadMoreButton
            hasNextPage={query.hasNextPage}
            isFetchingNextPage={query.isFetchingNextPage}
            fetchNextPage={() => query.fetchNextPage()}
          >
            {t`Load more tasks`}
          </LoadMoreButton>
        )}
      </>
    );
  }

  return (
    <SideSheet
      open={open}
      onClose={onClose}
      {...(finalFocus ? { finalFocus } : {})}
      title={name !== undefined ? t`Open tasks · ${name}` : t`Open tasks`}
      description={divisionName}
      className="data-[side=right]:sm:max-w-lg"
    >
      <OverlayBody aria-live="polite" aria-busy={query.isFetching || undefined}>
        <div ref={listRef} tabIndex={-1} className="min-w-0 outline-none">
          {body}
        </div>
      </OverlayBody>
    </SideSheet>
  );
}
