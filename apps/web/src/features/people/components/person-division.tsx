import { useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { useId, useRef, type ReactNode } from "react";

import type { Kpi } from "@/api/generated/model/kpi";
import type { Task } from "@/api/generated/model/task";
import type { UserSummary } from "@/api/generated/model/userSummary";
import { MoveTaskMenu } from "@/features/dashboard/components/move-task-menu";
import { useMoveTaskToPerson } from "@/features/dashboard/use-move-task";
import { median } from "@/features/dashboard/workload-load";
import { Figure, figureListClass } from "@/features/dashboard/components/figure";
import { RecordKpiLink } from "@/features/dashboard/components/record-kpi-link";
import { KpiScore, isKpiLate } from "@/features/objectives/components/kpi-cells";
import { currentYear } from "@/features/objectives/year";
import { overdueTally } from "@/features/people/person-load";
import { PERSON_TASKS_PAGE_SIZE, usePersonKpis, usePersonTasks } from "@/features/people/queries";
import { ErrorState } from "@/shared/async/error-state";
import { LoadingStatus, SkeletonText } from "@/shared/async/skeletons";
import { flattenPages, LoadMoreButton } from "@/shared/data-table/load-more";
import { DueDate } from "@/shared/display/due-date";
import { LateBadge, nameWithBadgeClass } from "@/shared/display/status-badge";
import { TaskParent } from "@/shared/display/task-parent";
import { TaskStatusMark } from "@/shared/display/task-status";
import { useFormat } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import type { DivisionMembers } from "@/shared/lookups/division-members";

const rowClass =
  "grid gap-1 py-2 @2xl/reader:grid-cols-[minmax(0,1fr)_auto_11rem] @2xl/reader:items-center @2xl/reader:gap-4";

function Section({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="grid min-w-0 grid-cols-1 gap-1">
      <h4 id={id} className="font-sans text-sm font-semibold">
        {title}
      </h4>
      {children}
    </section>
  );
}

function RowsPending({ rows }: { rows: number }) {
  return (
    <>
      <ul className="divide-y" aria-hidden="true">
        {Array.from({ length: rows }, (_, i) => (
          <li key={i} className={rowClass}>
            <span className="text-sm">
              <SkeletonText width="14rem" />
            </span>
            <span className="text-sm">
              <SkeletonText width="7rem" />
            </span>
          </li>
        ))}
      </ul>
      <LoadingStatus />
    </>
  );
}

function TaskLink({ task }: { task: Task }) {
  return (
    <Link
      to="/tasks/$taskId"
      params={{ taskId: task.id }}
      className="relative text-sm font-medium [overflow-wrap:anywhere] underline-offset-4 hover:underline focus-visible:underline pointer-coarse:after:absolute pointer-coarse:after:-inset-x-1 pointer-coarse:after:-inset-y-3"
    >
      {task.title}
    </Link>
  );
}

function TaskRow({ task }: { task: Task }) {
  return (
    <li className={rowClass}>
      <TaskLink task={task} />
      <span className="flex flex-wrap items-center gap-1.5 empty:hidden @2xl/reader:empty:flex">
        <TaskStatusMark status={task.status} showTodo />
      </span>
      <DueDate
        dueDate={task.due_date}
        className="text-sm text-muted-foreground @2xl/reader:justify-end @2xl/reader:text-end"
      />
    </li>
  );
}

function MovableTaskRow({ task, move }: { task: Task; move: ReactNode }) {
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 py-2">
      <span className="grid min-w-0 grid-cols-1 justify-items-start gap-1">
        <TaskLink task={task} />
        <TaskParent context={task.context} compact />
        <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <TaskStatusMark status={task.status} showTodo />
          <DueDate dueDate={task.due_date} className="text-sm text-muted-foreground" />
        </span>
      </span>
      {move}
    </li>
  );
}

function KpiRow({ kpi }: { kpi: Kpi }) {
  return (
    <li className="grid gap-1 py-2 @2xl/reader:grid-cols-[minmax(0,1fr)_11rem] @2xl/reader:items-center @2xl/reader:gap-4">
      <span className={nameWithBadgeClass}>
        <RecordKpiLink kpiId={kpi.id} className="text-sm font-medium">
          {kpi.name}
        </RecordKpiLink>
        {isKpiLate(kpi) ? <LateBadge /> : null}
      </span>
      <KpiScore kpi={kpi} />
    </li>
  );
}

export function PersonDivision({
  personId,
  divisionId,
  divisionName,
  members,
  membersPending,
  showsMedian,
}: {
  personId: string;
  divisionId: string;
  divisionName: string | undefined;
  members: DivisionMembers["members"] | undefined;
  membersPending: boolean;
  showsMedian: boolean;
}) {
  const { t } = useLingui();
  const format = useFormat();
  const tasksQuery = usePersonTasks(divisionId, personId);
  const kpisQuery = usePersonKpis(divisionId, personId, currentYear());
  const tasks = flattenPages(tasksQuery.data);
  const kpis = flattenPages(kpisQuery.data);
  const tasksPending = tasksQuery.isPending || (showsMedian && membersPending);
  const moving = useMoveTaskToPerson();
  const listRef = useRef<HTMLUListElement>(null);
  const moveAway = async (task: Task, to: UserSummary) => {
    if (!(await moving.move(task, personId, to))) return;
    requestAnimationFrame(() => {
      if (document.activeElement === document.body) listRef.current?.focus({ preventScroll: true });
    });
  };
  const openTasks = members?.find((member) => member.id === personId)?.open_task_count;
  const middle = median((members ?? []).flatMap((member) => member.open_task_count ?? []));
  const overdue = tasksQuery.data
    ? overdueTally(tasks, tasksQuery.hasNextPage, format.timeZone)
    : undefined;
  const overdueText = overdue && `${format.number(overdue.count)}${overdue.more ? "+" : ""}`;
  return (
    <div className="grid min-w-0 grid-cols-1 gap-5">
      {divisionName ? <h3 className="text-base font-semibold">{divisionName}</h3> : null}
      <dl className={figureListClass}>
        <Figure label={t`Open tasks`}>
          {openTasks === undefined ? undefined : format.number(openTasks)}
        </Figure>
        {showsMedian ? (
          <Figure label={t`Median open tasks`}>
            {members ? (middle === null ? "–" : format.number(middle)) : undefined}
          </Figure>
        ) : null}
        <Figure label={t`Overdue`}>
          {overdueText === undefined ? (
            tasksQuery.isError ? (
              "–"
            ) : undefined
          ) : (
            <span className={cn(overdue && overdue.count > 0 && "text-status-late")}>
              {overdueText}
            </span>
          )}
        </Figure>
      </dl>
      <Section title={t`Tasks`}>
        {tasksPending ? (
          <RowsPending rows={Math.min(openTasks ?? 3, PERSON_TASKS_PAGE_SIZE)} />
        ) : tasksQuery.isError && !tasksQuery.data ? (
          <ErrorState
            title={t`Tasks couldn’t be loaded`}
            error={tasksQuery.error}
            onRetry={() => void tasksQuery.refetch()}
          />
        ) : tasks.length === 0 ? (
          <p className="py-2 text-sm text-muted-foreground">{t`No open tasks`}</p>
        ) : (
          <div>
            <ul ref={listRef} tabIndex={-1} className="divide-y outline-none">
              {tasks.map((task) =>
                showsMedian && members ? (
                  <MovableTaskRow
                    key={task.id}
                    task={task}
                    move={
                      task.permissions?.can_edit ? (
                        <MoveTaskMenu
                          task={task}
                          members={members}
                          pending={moving.movingId === task.id}
                          disabled={moving.movingId !== null}
                          onMove={(to) => void moveAway(task, to)}
                        />
                      ) : null
                    }
                  />
                ) : (
                  <TaskRow key={task.id} task={task} />
                ),
              )}
            </ul>
            <LoadMoreButton
              hasNextPage={tasksQuery.hasNextPage}
              isFetchingNextPage={tasksQuery.isFetchingNextPage}
              fetchNextPage={tasksQuery.fetchNextPage}
            >
              {t`Load more tasks`}
            </LoadMoreButton>
          </div>
        )}
      </Section>
      {tasksPending ? null : kpisQuery.isError && !kpisQuery.data ? (
        <ErrorState
          title={t`KPIs couldn’t be loaded`}
          error={kpisQuery.error}
          onRetry={() => void kpisQuery.refetch()}
        />
      ) : kpis.length > 0 ? (
        <Section title={t`KPIs`}>
          <div>
            <ul className="divide-y">
              {kpis.map(({ kpi }) => (
                <KpiRow key={kpi.id} kpi={kpi} />
              ))}
            </ul>
            <LoadMoreButton
              hasNextPage={kpisQuery.hasNextPage}
              isFetchingNextPage={kpisQuery.isFetchingNextPage}
              fetchNextPage={kpisQuery.fetchNextPage}
            >
              {t`Load more`}
            </LoadMoreButton>
          </div>
        </Section>
      ) : null}
    </div>
  );
}
