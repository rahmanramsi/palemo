// Overview › <division> overview › Overdue tasks (PLAN §4, J-M1, J-V4): the division's open tasks
// past their due date (GET /tasks?division_id=&overdue=true; oldest due date first; the API
// evaluates "today" in the organization time zone). Opened from the division overview's "Overdue
// tasks" count and its "Most overdue tasks" list. Same roles as Overview (display only). A division
// the account may not read (or unknown, deleted): the API answers 404 → the same "Page not
// available" page as an unknown path (IA-9).
import { useLingui } from "@lingui/react/macro";
import { keepPreviousData } from "@tanstack/react-query";
import { getRouteApi, Link, Navigate } from "@tanstack/react-router";

import { NotFound } from "@/app/access-pages";
import { isNotFoundError } from "@/api/client";
import { useRoleHasArea } from "@/app/shell/use-page-title";
import { useListTasks } from "@/api/generated/endpoints/tasks/tasks";
import type { Task } from "@/api/generated/model/task";
import { EmptyState } from "@/shared/async/empty-state";
import { PAGE_HEADING_ID } from "@/shared/components/page";
import { DataTable } from "@/shared/data-table/data-table";
import { DetailBreadcrumb, detailHeadingClass } from "@/shared/detail/detail-page";
import { useRecordPageDocumentTitle } from "@/shared/detail/detail-nav";
import { DueDate } from "@/shared/display/due-date";
import { TaskParent } from "@/shared/display/task-parent";
import { TaskStatusBadge } from "@/shared/display/task-status";
import { useDivisionLookup } from "@/shared/lookups/divisions";

const routeApi = getRouteApi("/_app/overview/overdue-tasks");

const linkClass =
  "font-medium [overflow-wrap:anywhere] underline-offset-4 hover:underline focus-visible:underline";

export function OverdueTasksPage() {
  const inNav = useRoleHasArea("/overview");
  const { division } = routeApi.useSearch();
  if (!inNav) return <NotFound embedded />;
  // The list belongs to one division's overview: without one, go to Overview.
  if (!division) return <Navigate to="/overview" replace />;
  return <OverdueTasks divisionId={division} />;
}

function OverdueTasks({ divisionId }: { divisionId: string }) {
  const { t } = useLingui();
  const search = routeApi.useSearch();
  const name = useDivisionLookup().data?.byId.get(divisionId)?.name;
  const title = t`Overdue tasks`;
  // "Operations – Overdue tasks – Overview – Palemo" (D-18).
  useRecordPageDocumentTitle(name, title, t`Overview`);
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
  const assignee = (task: Task) =>
    task.assignee ? (
      <span className="[overflow-wrap:anywhere]">{task.assignee.name}</span>
    ) : (
      <span className="text-muted-foreground">{t`Unassigned`}</span>
    );
  return (
    <div className="grid gap-6">
      <header className="grid gap-2">
        <DetailBreadcrumb
          crumbs={[
            { label: t`Overview`, link: { to: "/overview" } },
            {
              label: name !== undefined ? t`${name} overview` : t`Division overview`,
              link: { to: "/overview", search: { division: divisionId } },
            },
          ]}
          current={title}
        />
        <h1 id={PAGE_HEADING_ID} tabIndex={-1} className={detailHeadingClass}>
          {title}
        </h1>
        {/* Which division: reserved line, so the table doesn't move when the name arrives. */}
        <p className="min-h-5 text-sm text-muted-foreground [overflow-wrap:anywhere]">{name}</p>
      </header>
      <DataTable<Task>
        caption={t`Overdue tasks, oldest due date first`}
        errorTitle={t`Overdue tasks couldn’t be loaded`}
        query={query}
        getRowKey={(task) => task.id}
        paginationLabel={t`Overdue task pages`}
        rowClassName="h-14"
        cardSkeletonClassName="h-[7.5rem]"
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
          { id: "assignee", header: t`Assignee`, width: "11rem", cell: assignee },
          {
            id: "due",
            header: t`Due`,
            width: "11rem",
            cell: (task) => <DueDate dueDate={task.due_date} label={false} />,
          },
          {
            id: "status",
            header: t`Status`,
            width: "9rem",
            skeletonWidth: "5rem",
            cell: (task) => <TaskStatusBadge status={task.status} />,
          },
        ]}
        renderCard={(task) => (
          <div className="grid grid-cols-[minmax(0,1fr)] gap-2 rounded-xl border bg-card p-3">
            {taskLink(task)}
            <TaskParent context={task.context} compact />
            <span className="text-sm text-muted-foreground">{assignee(task)}</span>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <DueDate dueDate={task.due_date} label={false} />
              <TaskStatusBadge status={task.status} />
            </div>
          </div>
        )}
        empty={<EmptyState kind="no-data" title={t`No open task is overdue`} />}
      />
    </div>
  );
}
