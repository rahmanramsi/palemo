import { Plural, useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { ActiveDivisionLink } from "@/app/active-division";
import type { DashboardDivision } from "@/api/generated/model/dashboardDivision";
import type { DashboardProjectItem } from "@/api/generated/model/dashboardProjectItem";
import type { DashboardTaskItem } from "@/api/generated/model/dashboardTaskItem";
import { OverdueDate } from "@/features/dashboard/components/overdue-date";
import { PersonName } from "@/features/dashboard/components/person-name";
import { asListQuery } from "@/features/dashboard/list-adapter";
import { SectionHeading } from "@/features/dashboard/components/section-heading";
import { cardClass } from "@/shared/components/card";
import { DataTable } from "@/shared/data-table/data-table";
import type { DataTableColumn } from "@/shared/data-table/types";
import { ProgressBar } from "@/shared/display/progress-bar";
import { TaskStatusMark } from "@/shared/display/task-status";
import { completionPercent, useFormat } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";

export type QueryState = {
  error: unknown;
  isPending: boolean;
  isPlaceholderData: boolean;
  refetch: () => unknown;
};

const linkClass =
  "font-medium [overflow-wrap:anywhere] underline-offset-4 hover:underline focus-visible:underline relative pointer-coarse:after:absolute pointer-coarse:after:-inset-x-1 pointer-coarse:after:-inset-y-3";

export function Section<T>({
  id,
  title,
  query,
  data,
  pick,
  columns,
  card,
  empty,
  getRowKey,
  more,
}: {
  id: string;
  title: string;
  query: QueryState;
  data: DashboardDivision | undefined;
  pick: (d: DashboardDivision) => T[];
  columns: DataTableColumn<T>[];
  card: (row: T) => ReactNode;
  empty: string;
  getRowKey: (row: T) => string;
  more?: ReactNode;
}) {
  const { t } = useLingui();
  return (
    <section aria-labelledby={id} className="grid min-w-0 content-start gap-3">
      <SectionHeading id={id} title={title} more={more} />
      <DataTable<T>
        caption={title}
        errorTitle={t`Division performance couldn’t be loaded`}
        query={asListQuery({ ...query, isPending: !data && !query.error, data }, pick)}
        getRowKey={getRowKey}
        skeletonRows={3}
        rowClassName="h-14"
        cardSkeletonClassName="h-28"
        columns={columns}
        renderCard={(row) => (
          <div className="grid grid-cols-[minmax(0,1fr)] gap-2 rounded-xl border bg-card p-3 [overflow-wrap:anywhere]">
            {card(row)}
          </div>
        )}
        empty={<p className={cn(cardClass, "px-4 py-3 text-sm text-muted-foreground")}>{empty}</p>}
      />
    </section>
  );
}

export function DivisionTopLists({
  query,
  data,
}: {
  query: QueryState;
  data: DashboardDivision | undefined;
}) {
  const { t } = useLingui();
  const format = useFormat();

  const projectLink = (p: DashboardProjectItem) => (
    <Link to="/projects/$projectId" params={{ projectId: p.id }} className={linkClass}>
      {p.name}
    </Link>
  );
  const taskLink = (task: DashboardTaskItem) => (
    <Link to="/tasks/$taskId" params={{ taskId: task.id }} className={linkClass}>
      {task.title}
    </Link>
  );
  const doneOf = (p: DashboardProjectItem, labelled = false) => {
    const done = format.number(p.done_count);
    if (p.task_count === 0) return <span className="text-muted-foreground">{t`No tasks`}</span>;
    if (labelled) {
      const total = format.number(p.task_count);
      return <span className="font-numeric tabular-nums">{t`${done} of ${total} done`}</span>;
    }
    return (
      <span className="font-numeric tabular-nums">
        <Plural
          value={p.task_count}
          one={`${done} of # task done`}
          other={`${done} of # tasks done`}
        />
      </span>
    );
  };
  const assignee = (task: DashboardTaskItem) =>
    task.assignee ? (
      <PersonName name={task.assignee.name} />
    ) : (
      <span className="text-muted-foreground">{t`No PIC`}</span>
    );

  let projectsMore: ReactNode = null;
  let tasksMore: ReactNode = null;
  if (data) {
    const divisionId = data.division.id;
    if (data.projects.late > data.top_projects.length) {
      const late = format.number(data.projects.late);
      projectsMore = (
        <ActiveDivisionLink
          divisionId={divisionId}
          to="/projects"
          search={{ from: "overview", status: "active", risk: "late" }}
          className="font-medium text-foreground underline underline-offset-4"
        >
          {t`All late (${late})`}
        </ActiveDivisionLink>
      );
    }
    if (data.overdue_task_count > data.top_overdue_tasks.length) {
      const all = format.number(data.overdue_task_count);
      tasksMore = (
        <Link
          to="/overview/overdue-tasks"
          search={{ division: divisionId }}
          className="font-medium text-foreground underline underline-offset-4"
        >
          {t`All overdue tasks (${all})`}
        </Link>
      );
    }
  }

  return (
    <div className="grid gap-6">
      <Section<DashboardTaskItem>
        id="top-overdue"
        title={t`Most overdue tasks`}
        query={query}
        data={data}
        pick={(d) => d.top_overdue_tasks}
        getRowKey={(task) => task.id}
        empty={t`No open task is overdue`}
        more={tasksMore}
        columns={[
          { id: "title", header: t`Task`, rowHeader: true, minWidth: "12rem", cell: taskLink },
          {
            id: "assignee",
            header: t`PIC`,
            width: "10rem",
            grow: 24,
            cell: assignee,
          },
          {
            id: "due",
            header: t`Due`,
            width: "9.5rem",
            grow: 14,
            cell: (task) => <OverdueDate dueDate={task.due_date} />,
          },
          {
            id: "status",
            header: t`Status`,
            width: "10.5rem",
            grow: 14,
            skeletonWidth: "5rem",
            cell: (task) => <TaskStatusMark status={task.status} showTodo />,
          },
        ]}
        card={(task) => (
          <>
            {taskLink(task)}
            <span className="text-sm">{assignee(task)}</span>
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-sm">
              <OverdueDate dueDate={task.due_date} inline />
              <TaskStatusMark status={task.status} showTodo />
            </div>
          </>
        )}
      />
      <Section<DashboardProjectItem>
        id="top-projects"
        title={t`Late projects`}
        query={query}
        data={data}
        pick={(d) => d.top_projects}
        getRowKey={(p) => p.id}
        empty={t`No active project is late`}
        more={projectsMore}
        columns={[
          {
            id: "name",
            header: t`Project`,
            rowHeader: true,
            minWidth: "12rem",
            cell: projectLink,
          },
          {
            id: "progress",
            header: t`Progress`,
            width: "10rem",
            grow: 22,
            cell: (p) => (
              <ProgressBar
                value={p.task_count > 0 ? completionPercent(p.done_count, p.task_count) : null}
                label={t`Progress`}
              />
            ),
          },
          {
            id: "tasks",
            header: t`Tasks`,
            width: "8.5rem",
            grow: 14,
            cell: (p) => doneOf(p, true),
          },
          {
            id: "finish",
            header: t`End date`,
            width: "8rem",
            grow: 12,
            cell: (p) => (
              <span className="font-numeric tabular-nums">{format.date(p.finish_date)}</span>
            ),
          },
        ]}
        card={(p) => (
          <>
            {projectLink(p)}
            <ProgressBar
              value={p.task_count > 0 ? completionPercent(p.done_count, p.task_count) : null}
              label={t`Progress`}
            />
            <span className="flex flex-wrap gap-x-3 text-sm text-muted-foreground">
              {doneOf(p)}
              <span>
                {t`End date`}{" "}
                <span className="font-numeric text-foreground tabular-nums">
                  {format.date(p.finish_date)}
                </span>
              </span>
            </span>
          </>
        )}
      />
    </div>
  );
}
