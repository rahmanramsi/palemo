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
import { DataTable } from "@/shared/data-table/data-table";
import type { DataTableColumn } from "@/shared/data-table/types";
import { DueDate } from "@/shared/display/due-date";
import { ProgressBar } from "@/shared/display/progress-bar";
import { RiskHeader } from "@/shared/display/risk-help";
import { RiskBadge } from "@/shared/display/status-badge";
import { TaskStatusMark } from "@/shared/display/task-status";
import { completionPercent, useFormat } from "@/shared/lib/format";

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
        empty={<p className="py-2 text-sm text-muted-foreground">{empty}</p>}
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

  const topObjectives = data ? data.top_objectives : [];
  const topKpis = data ? data.top_kpis : [];
  const attention = (c: { at_risk: number; late: number }) => c.at_risk + c.late;
  const shownOf = (shown: number, risk: { at_risk: number; late: number }) => {
    if (risk.late === 0 || risk.at_risk === 0) return null;
    const n = format.number(shown);
    const all = format.number(attention(risk));
    return <span className="font-numeric tabular-nums">{t`${n} of ${all} shown`}</span>;
  };
  let objectivesMore: ReactNode = null;
  let projectsMore: ReactNode = null;
  let kpisMore: ReactNode = null;
  let tasksMore: ReactNode = null;
  if (data) {
    const divisionId = data.division.id;
    const objectivesTotal = attention(data.objectives);
    if (objectivesTotal > topObjectives.length) {
      const all = format.number(data.objectives.total);
      const late = format.number(data.objectives.late);
      const atRisk = format.number(data.objectives.at_risk);
      const objectivesLink = (risk: "late" | "at_risk", label: string) => (
        <ActiveDivisionLink
          divisionId={divisionId}
          to="/division"
          search={{ from: "overview", year: data.year, risk }}
          className="font-medium text-foreground underline underline-offset-4"
        >
          {label}
        </ActiveDivisionLink>
      );
      objectivesMore = (
        <>
          {shownOf(topObjectives.length, data.objectives)}
          {data.objectives.late > 0 ? objectivesLink("late", t`All late (${late})`) : null}
          {data.objectives.at_risk > 0
            ? objectivesLink("at_risk", t`All at risk (${atRisk})`)
            : null}
          <ActiveDivisionLink
            divisionId={divisionId}
            to="/division"
            search={{ from: "overview", year: data.year }}
            className="font-medium text-foreground underline underline-offset-4"
          >
            {t`All objectives (${all})`}
          </ActiveDivisionLink>
        </>
      );
    }
    const projectsTotal = attention(data.projects);
    if (projectsTotal > data.top_projects.length) {
      const late = format.number(data.projects.late);
      const atRisk = format.number(data.projects.at_risk);
      const projectsLink = (risk: "late" | "at_risk", label: string) => (
        <ActiveDivisionLink
          divisionId={divisionId}
          to="/projects"
          search={{ from: "overview", status: "active", risk }}
          className="font-medium text-foreground underline underline-offset-4"
        >
          {label}
        </ActiveDivisionLink>
      );
      projectsMore = (
        <>
          {shownOf(data.top_projects.length, data.projects)}
          {data.projects.late > 0 ? projectsLink("late", t`All late (${late})`) : null}
          {data.projects.at_risk > 0 ? projectsLink("at_risk", t`All at risk (${atRisk})`) : null}
        </>
      );
    }
    const kpisTotal = attention(data.kpis);
    if (kpisTotal > topKpis.length) {
      const all = format.number(data.kpis.total);
      const late = format.number(data.kpis.late);
      const atRisk = format.number(data.kpis.at_risk);
      const kpisLink = (risk: "late" | "at_risk" | undefined, label: string) => (
        <ActiveDivisionLink
          divisionId={divisionId}
          to="/division/kpis"
          search={{
            from: "overview",
            year: data.year,
            ...(risk ? { risk } : {}),
          }}
          className="font-medium text-foreground underline underline-offset-4"
        >
          {label}
        </ActiveDivisionLink>
      );
      kpisMore = (
        <>
          {shownOf(topKpis.length, data.kpis)}
          {data.kpis.late > 0 ? kpisLink("late", t`All late (${late})`) : null}
          {data.kpis.at_risk > 0 ? kpisLink("at_risk", t`All at risk (${atRisk})`) : null}
          {kpisLink(undefined, t`All KPIs (${all})`)}
        </>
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
      <Section<DashboardObjectiveItem>
        id="top-objectives"
        title={t`Objectives needing attention`}
        query={query}
        data={data}
        pick={(d) => d.top_objectives}
        getRowKey={(o) => o.id}
        empty={t`No objective is late or at risk`}
        more={objectivesMore}
        columns={[
          {
            id: "name",
            header: t`Objective`,
            rowHeader: true,
            className: "max-w-72",
            cell: objectiveLink,
          },
          {
            id: "achievement",
            header: t`Achievement`,
            className: "w-40",
            cell: (o) => <ProgressBar value={o.achievement} label={t`Achievement`} />,
          },
          {
            id: "risk",
            header: <RiskHeader />,
            skeletonWidth: "5rem",
            cell: (o) => <RiskBadge risk={o.risk} />,
          },
        ]}
        card={(o) => (
          <>
            {objectiveLink(o)}
            <ProgressBar value={o.achievement} label={t`Achievement`} />
            <RiskBadge risk={o.risk} />
          </>
        )}
      />
      <Section<DashboardKpiItem>
        id="top-kpis"
        title={t`KPIs needing attention`}
        query={query}
        data={data}
        pick={(d) => d.top_kpis}
        getRowKey={(k) => k.id}
        empty={t`No KPI is late or at risk`}
        more={kpisMore}
        columns={[
          {
            id: "name",
            header: t`KPI`,
            rowHeader: true,
            className: "max-w-64",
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
            className: "max-w-40 [overflow-wrap:anywhere]",
            cell: pic,
          },
          {
            id: "achievement",
            header: t`Achievement`,
            className: "w-40",
            cell: (k) => <ProgressBar value={k.achievement} label={t`Achievement`} />,
          },
          {
            id: "risk",
            header: <RiskHeader />,
            skeletonWidth: "5rem",
            cell: (k) => <RiskBadge risk={k.risk} />,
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
            <RiskBadge risk={k.risk} />
          </>
        )}
      />
      <Section<DashboardProjectItem>
        id="top-projects"
        title={t`Projects needing attention`}
        query={query}
        data={data}
        pick={(d) => d.top_projects}
        getRowKey={(p) => p.id}
        empty={t`No active project is late or at risk`}
        more={projectsMore}
        columns={[
          {
            id: "name",
            header: t`Project`,
            rowHeader: true,
            className: "max-w-64",
            cell: projectLink,
          },
          {
            id: "progress",
            header: t`Progress`,
            className: "w-40",
            cell: (p) => (
              <ProgressBar
                value={p.task_count > 0 ? completionPercent(p.done_count, p.task_count) : null}
                label={t`Progress`}
              />
            ),
          },
          { id: "tasks", header: t`Tasks`, cell: (p) => doneOf(p, true) },
          {
            id: "finish",
            header: t`End date`,
            cell: (p) => (
              <span className="font-numeric tabular-nums">{format.date(p.finish_date)}</span>
            ),
          },
          {
            id: "risk",
            header: <RiskHeader kind="project" />,
            skeletonWidth: "5rem",
            cell: (p) => <RiskBadge risk={p.risk} />,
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
            <RiskBadge risk={p.risk} />
          </>
        )}
      />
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
          { id: "title", header: t`Task`, rowHeader: true, className: "max-w-64", cell: taskLink },
          {
            id: "assignee",
            header: t`PIC`,
            className: "max-w-40 [overflow-wrap:anywhere]",
            cell: assignee,
          },
          {
            id: "due",
            header: t`Due`,
            cell: (task) => <DueDate dueDate={task.due_date} label={false} overdueAs="text" />,
          },
          {
            id: "status",
            header: t`Status`,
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
    </div>
  );
}
