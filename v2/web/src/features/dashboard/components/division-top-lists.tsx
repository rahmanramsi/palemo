import { Plural, useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { ActiveDivisionLink } from "@/app/active-division";
import type { DashboardDivision } from "@/api/generated/model/dashboardDivision";
import type { DashboardKpiItem } from "@/api/generated/model/dashboardKpiItem";
import { KpiLink } from "@/shared/display/kpi-link";
import type { DashboardObjectiveItem } from "@/api/generated/model/dashboardObjectiveItem";
import type { DashboardProjectItem } from "@/api/generated/model/dashboardProjectItem";
import type { DashboardTaskItem } from "@/api/generated/model/dashboardTaskItem";
import { asListQuery } from "@/features/dashboard/list-adapter";
import { cardClass } from "@/shared/components/card";
import { DataTable } from "@/shared/data-table/data-table";
import type { DataTableColumn } from "@/shared/data-table/types";
import { DueDate } from "@/shared/display/due-date";
import { ProgressBar } from "@/shared/display/progress-bar";
import { TaskStatusMark } from "@/shared/display/task-status";
import { completionPercent, useFormat } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";

type QueryState = {
  error: unknown;
  isPending: boolean;
  isPlaceholderData: boolean;
  refetch: () => unknown;
};

const linkClass =
  "font-medium [overflow-wrap:anywhere] underline-offset-4 hover:underline focus-visible:underline";

function Section<T>({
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
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 id={id} className="font-heading text-lg font-semibold">
          {title}
        </h2>
        {more ? (
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-sm text-muted-foreground">{more}</div>
        ) : null}
      </div>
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
  yearEnded,
}: {
  query: QueryState;
  data: DashboardDivision | undefined;
  yearEnded: boolean;
}) {
  const { t } = useLingui();
  const format = useFormat();

  const objectiveLink = (o: { id: string; name: string }) => (
    <Link
      to="/objectives/$objectiveId"
      params={{ objectiveId: o.id }}
      search={{ from: "overview" }}
      className={linkClass}
    >
      {o.name}
    </Link>
  );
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
  const pic = (k: DashboardKpiItem) =>
    k.pic ? k.pic.name : <span className="text-muted-foreground">{t`None`}</span>;
  const picLine = (k: DashboardKpiItem) =>
    k.pic ? k.pic.name : <span className="text-muted-foreground">{t`No person in charge`}</span>;
  const assignee = (task: DashboardTaskItem) =>
    task.assignee ? task.assignee.name : <span className="text-muted-foreground">{t`No PIC`}</span>;

  let objectivesMore: ReactNode = null;
  let projectsMore: ReactNode = null;
  let kpisMore: ReactNode = null;
  let tasksMore: ReactNode = null;
  if (data) {
    const divisionId = data.division.id;
    if (data.objectives.late > data.top_objectives.length) {
      const late = format.number(data.objectives.late);
      objectivesMore = (
        <ActiveDivisionLink
          divisionId={divisionId}
          to="/division"
          search={{ from: "overview", year: data.year, risk: "late" }}
          className="font-medium text-foreground underline underline-offset-4"
        >
          {t`All late (${late})`}
        </ActiveDivisionLink>
      );
    }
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
    if (data.kpis.late > data.top_kpis.length) {
      const late = format.number(data.kpis.late);
      kpisMore = (
        <ActiveDivisionLink
          divisionId={divisionId}
          to="/division/kpis"
          search={{ from: "overview", year: data.year, risk: "late" }}
          className="font-medium text-foreground underline underline-offset-4"
        >
          {t`All late (${late})`}
        </ActiveDivisionLink>
      );
    }
    if (data.overdue_task_count > data.top_overdue_tasks.length) {
      const all = format.number(data.overdue_task_count);
      tasksMore = (
        <ActiveDivisionLink
          divisionId={divisionId}
          to="/overview/overdue-tasks"
          search={{}}
          className="font-medium text-foreground underline underline-offset-4"
        >
          {t`All overdue tasks (${all})`}
        </ActiveDivisionLink>
      );
    }
  }

  return (
    <div className="grid gap-6">
      {yearEnded ? (
        <>
          <Section<DashboardObjectiveItem>
            id="top-objectives"
            title={t`Late objectives`}
            query={query}
            data={data}
            pick={(d) => d.top_objectives}
            getRowKey={(o) => o.id}
            empty={t`No objective is late`}
            more={objectivesMore}
            columns={[
              {
                id: "name",
                header: t`Objective`,
                rowHeader: true,
                minWidth: "12rem",
                cell: objectiveLink,
              },
              {
                id: "achievement",
                header: t`Achievement`,
                width: "10rem",
                grow: 22,
                cell: (o) => <ProgressBar value={o.achievement} label={t`Achievement`} />,
              },
            ]}
            card={(o) => (
              <>
                {objectiveLink(o)}
                <ProgressBar value={o.achievement} label={t`Achievement`} />
              </>
            )}
          />
          {data ? (
            <Section<DashboardKpiItem>
              id="top-kpis"
              title={t`Late KPIs`}
              query={query}
              data={data}
              pick={(d) => d.top_kpis}
              getRowKey={(k) => k.id}
              empty={t`No KPI is late`}
              more={kpisMore}
              columns={[
                {
                  id: "name",
                  header: t`KPI`,
                  rowHeader: true,
                  minWidth: "12rem",
                  cell: (k) => (
                    <span className="grid gap-2">
                      <KpiLink kpiId={k.id} className="font-medium">
                        {k.name}
                      </KpiLink>
                      <span className="text-xs text-muted-foreground">
                        {objectiveLink({ id: k.objective_id, name: k.objective_name })}
                      </span>
                    </span>
                  ),
                },
                {
                  id: "pic",
                  header: t`Person in charge`,
                  width: "9rem",
                  grow: 18,
                  cell: pic,
                },
                {
                  id: "achievement",
                  header: t`Achievement`,
                  width: "10rem",
                  grow: 22,
                  cell: (k) => <ProgressBar value={k.achievement} label={t`Achievement`} />,
                },
              ]}
              card={(k) => (
                <>
                  <KpiLink kpiId={k.id} className="font-medium">
                    {k.name}
                  </KpiLink>
                  <span className="text-xs text-muted-foreground">
                    {objectiveLink({ id: k.objective_id, name: k.objective_name })} · {picLine(k)}
                  </span>
                  <ProgressBar value={k.achievement} label={t`Achievement`} />
                </>
              )}
            />
          ) : null}
        </>
      ) : null}
      {data || !yearEnded ? (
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
      ) : null}
      {data ? (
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
              width: "9rem",
              grow: 18,
              cell: assignee,
            },
            {
              id: "due",
              header: t`Due`,
              width: "9.5rem",
              grow: 14,
              cell: (task) => <DueDate dueDate={task.due_date} label={false} overdueAs="text" />,
            },
            {
              id: "status",
              header: t`Status`,
              width: "8rem",
              grow: 12,
              skeletonWidth: "5rem",
              cell: (task) => <TaskStatusMark status={task.status} showTodo />,
            },
          ]}
          card={(task) => (
            <>
              {taskLink(task)}
              <span className="text-sm text-muted-foreground">{assignee(task)}</span>
              <DueDate dueDate={task.due_date} overdueAs="text" className="text-sm" />
              <TaskStatusMark status={task.status} showTodo />
            </>
          )}
        />
      ) : null}
    </div>
  );
}
