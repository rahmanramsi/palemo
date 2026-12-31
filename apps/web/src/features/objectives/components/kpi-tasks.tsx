import { useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";

import type { Kpi } from "@/api/generated/model/kpi";
import type { Task } from "@/api/generated/model/task";
import { KPI_TASKS_PAGE_SIZE, useKpiTasks } from "@/features/objectives/queries";
import { ErrorState } from "@/shared/async/error-state";
import { LoadingStatus, SkeletonText } from "@/shared/async/skeletons";
import { flattenPages, LoadMoreButton } from "@/shared/data-table/load-more";
import { DueDate } from "@/shared/display/due-date";
import { TaskStatusMark } from "@/shared/display/task-status";
import { PicCell } from "@/shared/display/pic-avatars";

const taskRowGrid =
  "grid gap-1 py-2 @2xl/reader:grid-cols-[minmax(0,1fr)_auto_10rem_7rem] @2xl/reader:items-center @2xl/reader:gap-4";

function TaskRowSkeleton() {
  return (
    <li className={taskRowGrid}>
      <SkeletonText width="14rem" />
      <span className="flex min-h-6 items-center">
        <SkeletonText width="7rem" className="h-5" />
      </span>
      <span className="flex min-h-6 items-center text-sm">
        <SkeletonText width="6rem" />
      </span>
      <span className="text-sm">
        <SkeletonText width="7rem" className="@2xl/reader:ml-auto" />
      </span>
    </li>
  );
}

function TaskRow({ task }: { task: Task }) {
  return (
    <li className={taskRowGrid}>
      <Link
        to="/tasks/$taskId"
        params={{ taskId: task.id }}
        className="text-sm font-medium [overflow-wrap:anywhere] underline-offset-4 hover:underline focus-visible:underline"
      >
        {task.title}
      </Link>
      <span className="flex flex-wrap items-center gap-1.5 empty:hidden @2xl/reader:empty:flex">
        <TaskStatusMark status={task.status} showTodo />
      </span>
      <PicCell people={task.assignees} className="text-sm text-muted-foreground" />
      <DueDate
        dueDate={task.due_date}
        closed={task.status === "done" || task.status === "rejected"}
        className="text-sm text-muted-foreground @2xl/reader:justify-end"
      />
    </li>
  );
}

export function kpiHasTasks(kpi: Kpi): boolean {
  return kpi.has_tasks ?? kpi.tasks_total > 0;
}

export function TaskList({ kpi }: { kpi: Kpi }) {
  const { t } = useLingui();
  const query = useKpiTasks(kpi.division_id, kpi.id, true);
  const hasTasks = kpiHasTasks(kpi);
  if (query.isPending) {
    if (!hasTasks) return null;
    return kpi.tasks_total === 0 ? (
      <p className="py-2 text-sm">
        <SkeletonText width="6rem" />
        <LoadingStatus />
      </p>
    ) : (
      <>
        <ul className="divide-y" aria-hidden="true">
          {Array.from({ length: Math.min(kpi.tasks_total, KPI_TASKS_PAGE_SIZE) }, (_, i) => (
            <TaskRowSkeleton key={i} />
          ))}
        </ul>
        <LoadingStatus />
      </>
    );
  }
  if (query.isError && !query.data)
    return (
      <ErrorState
        title={t`Tasks couldn’t be loaded`}
        error={query.error}
        onRetry={() => void query.refetch()}
      />
    );
  const tasks = flattenPages(query.data);
  if (tasks.length === 0)
    return hasTasks ? (
      <p className="py-2 text-sm text-muted-foreground">{t`No tasks yet`}</p>
    ) : null;
  return (
    <>
      <ul className="divide-y">
        {tasks.map((task) => (
          <TaskRow key={task.id} task={task} />
        ))}
      </ul>
      <LoadMoreButton
        hasNextPage={query.hasNextPage}
        isFetchingNextPage={query.isFetchingNextPage}
        fetchNextPage={query.fetchNextPage}
      >
        {t`Load more tasks`}
      </LoadMoreButton>
    </>
  );
}
