import { useLingui } from "@lingui/react/macro";
import { keepPreviousData } from "@tanstack/react-query";
import { getRouteApi, Link, Navigate } from "@tanstack/react-router";

import { useActiveDivisionId } from "@/app/active-division";
import { NotFound } from "@/app/access-pages";
import { isNotFoundError } from "@/api/client";
import { useRoleHasArea } from "@/app/shell/use-page-title";
import { useListTasks } from "@/api/generated/endpoints/tasks/tasks";
import type { Task } from "@/api/generated/model/task";
import { OverdueDate } from "@/features/dashboard/components/overdue-date";
import { PanelBody } from "@/features/dashboard/panel/panel-body";
import { EmptyState } from "@/shared/async/empty-state";
import { PageFrame } from "@/shared/components/page-frame";
import { DataTable } from "@/shared/data-table/data-table";
import { TaskParent } from "@/shared/display/task-parent";
import { TaskStatusMark } from "@/shared/display/task-status";
import { useRememberListSearch } from "@/shared/lib/list-memory";
import { useDivisionLookup } from "@/shared/lookups/divisions";
import { PicCell } from "@/shared/display/pic-avatars";

const routeApi = getRouteApi("/_app/overview/overdue-tasks");

const OVERDUE_LIST_PARAMS = ["division"] as const;

const linkClass =
  "font-medium [overflow-wrap:anywhere] underline-offset-4 hover:underline focus-visible:underline relative pointer-coarse:after:absolute pointer-coarse:after:-inset-x-1 pointer-coarse:after:-inset-y-3";

export function OverdueTasksPage() {
  const inNav = useRoleHasArea("/overview");
  const requested = routeApi.useSearch({ select: (s) => s.division });
  const activeId = useActiveDivisionId();
  const divisionId = requested ?? activeId;
  useRememberListSearch(OVERDUE_LIST_PARAMS);
  if (!inNav) return <NotFound embedded />;
  if (!divisionId) return <Navigate to="/overview" replace />;
  return <OverdueTasks key={divisionId} divisionId={divisionId} />;
}

function OverdueTasks({ divisionId }: { divisionId: string }) {
  const { t } = useLingui();
  const search = routeApi.useSearch();
  const name = useDivisionLookup().data?.byId.get(divisionId)?.name;
  const title = t`Overdue tasks`;
  const query = useListTasks(
    {
      division_id: divisionId,
      overdue: true,
      limit: search.limit,
      ...(search.cursor ? { cursor: search.cursor } : {}),
    },
    { query: { placeholderData: keepPreviousData } },
  );
  if (isNotFoundError(query.error)) return <NotFound embedded />;
  const taskLink = (task: Task) => (
    <Link to="/tasks/$taskId" params={{ taskId: task.id }} className={linkClass}>
      {task.title}
    </Link>
  );
  const assignee = (task: Task) => <PicCell people={task.assignees} />;
  return (
    <PageFrame
      body="fill"
      title={title}
      documentTitle={name ? [name, title, t`Performance`].join(" – ") : undefined}
      crumbs={[
        { label: t`Performance`, link: { to: "/overview" } },
        {
          label: name !== undefined ? t`${name} performance` : t`Division performance`,
          link: { to: "/overview", search: { division: divisionId } },
        },
      ]}
      leading={
        <span
          title={name}
          className="min-w-0 truncate text-sm text-muted-foreground max-md:ms-1.5 lg:hidden"
        >
          {name}
        </span>
      }
    >
      <PanelBody name="overdue-tasks">
        <DataTable<Task>
          caption={t`Overdue tasks, oldest due date first`}
          errorTitle={t`Overdue tasks couldn’t be loaded`}
          query={query}
          getRowKey={(task) => task.id}
          paginationLabel={t`Overdue task pages`}
          rowClassName="h-14"
          cardSkeletonClassName="h-[7.5rem]"
          narrow="rows"
          columns={[
            {
              id: "title",
              header: t`Task`,
              rowHeader: true,
              cell: (task) => (
                <span className="grid gap-0.5">
                  {taskLink(task)}
                  <TaskParent context={task.context} compact />
                </span>
              ),
            },
            { id: "assignee", header: t`PIC`, width: "11rem", cell: assignee },
            {
              id: "due",
              header: t`Due`,
              width: "11rem",
              cell: (task) => <OverdueDate dueDate={task.due_date} />,
            },
            {
              id: "status",
              header: t`Status`,
              width: "9rem",
              skeletonWidth: "5rem",
              cell: (task) => <TaskStatusMark status={task.status} showTodo />,
            },
          ]}
          renderCard={(task) => (
            <div className="grid grid-cols-[minmax(0,1fr)] gap-1.5 px-4 py-3">
              {taskLink(task)}
              <TaskParent context={task.context} compact />
              <span className="text-sm">{assignee(task)}</span>
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-sm">
                <OverdueDate dueDate={task.due_date} inline />
                <TaskStatusMark status={task.status} showTodo />
              </div>
            </div>
          )}
          empty={<EmptyState kind="no-data" title={t`No open task is overdue`} />}
        />
      </PanelBody>
    </PageFrame>
  );
}
