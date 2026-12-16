import { useLingui } from "@lingui/react/macro";
import { keepPreviousData } from "@tanstack/react-query";
import { getRouteApi, Link, Navigate, useNavigate } from "@tanstack/react-router";

import { useListPeople } from "@/api/generated/endpoints/users/users";
import { useListTasks } from "@/api/generated/endpoints/tasks/tasks";
import type { Task } from "@/api/generated/model/task";
import type { UserSummary } from "@/api/generated/model/userSummary";
import { useObjectiveAccess } from "@/features/objectives/access";
import { DivisionFrame } from "@/features/objectives/components/division-header";
import { DivisionPageProblem } from "@/features/objectives/components/division-page";
import {
  DivisionSwitcher,
  useDivisionChoice,
} from "@/features/objectives/components/division-switchers";
import { useDivisionArea } from "@/features/objectives/division-area";
import { useDivisionDetail } from "@/features/objectives/queries";
import { TaskBoardView, TaskViewSwitch } from "@/features/tasks/board/board-view";
import { LabelFilter } from "@/features/tasks/labels/label-filter";
import { EmptyState } from "@/shared/async/empty-state";
import { DataTable } from "@/shared/data-table/data-table";
import { DueDate } from "@/shared/display/due-date";
import { PicCell } from "@/shared/display/pic-avatars";
import { TaskParent } from "@/shared/display/task-parent";
import { TaskStatusMark } from "@/shared/display/task-status";
import { PeoplePicker } from "@/shared/pickers/people-picker";

const routeApi = getRouteApi("/_app/division/tasks");

const linkClass =
  "font-medium [overflow-wrap:anywhere] underline-offset-4 hover:underline focus-visible:underline";

function TaskLink({ task, stretched = false }: { task: Task; stretched?: boolean }) {
  return (
    <Link
      to="/tasks/$taskId"
      params={{ taskId: task.id }}
      className={
        stretched
          ? `${linkClass} outline-none after:absolute after:inset-0 after:rounded-xl`
          : linkClass
      }
    >
      {task.title}
    </Link>
  );
}

function DivisionTaskTable({
  divisionId,
  picId,
  labelId,
}: {
  divisionId: string;
  picId: string | undefined;
  labelId: string | undefined;
}) {
  const { t } = useLingui();
  const search = routeApi.useSearch();
  const query = useListTasks(
    {
      division_id: divisionId,
      open: true,
      limit: search.limit,
      ...(picId ? { assignee_id: picId } : {}),
      ...(labelId ? { label_id: labelId } : {}),
      ...(search.cursor ? { cursor: search.cursor } : {}),
    },
    { query: { placeholderData: keepPreviousData } },
  );
  return (
    <DataTable<Task>
      caption={t`Open tasks`}
      errorTitle={t`Tasks couldn’t be loaded`}
      query={query}
      getRowKey={(task) => task.id}
      paginationLabel={t`Task pages`}
      columns={[
        { id: "title", header: t`Task`, rowHeader: true, cell: (task) => <TaskLink task={task} /> },
        {
          id: "parent",
          header: t`Part of`,
          width: "11rem",
          skeletonWidth: "8rem",
          cell: (task) => <TaskParent context={task.context} compact />,
        },
        {
          id: "status",
          header: t`Status`,
          width: "9rem",
          skeletonWidth: "5rem",
          cell: (task) => <TaskStatusMark status={task.status} />,
        },
        {
          id: "pic",
          header: t`PIC`,
          width: "10rem",
          skeletonWidth: "6rem",
          cell: (task) => <PicCell people={task.assignees} />,
        },
        {
          id: "due",
          header: t`Due date`,
          width: "11.5rem",
          skeletonWidth: "6rem",
          cell: (task) => <DueDate dueDate={task.due_date} label={false} />,
        },
      ]}
      renderCard={(task) => (
        <div className="relative grid grid-cols-1 gap-1.5 rounded-xl border bg-card p-3 has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-ring">
          <div className="flex items-start justify-between gap-2">
            <span className="min-w-0">
              <TaskLink task={task} stretched />
            </span>
            <TaskStatusMark status={task.status} className="shrink-0" />
          </div>
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 text-sm text-muted-foreground">
            <PicCell people={task.assignees} />
            <DueDate dueDate={task.due_date} />
          </div>
        </div>
      )}
      cardSkeletonClassName="h-[5.25rem]"
      empty={<EmptyState kind="no-data" title={t`No open tasks`} />}
    />
  );
}

function PicFilter({ divisionId, picId }: { divisionId: string; picId: string | undefined }) {
  const { t } = useLingui();
  const navigate = useNavigate({ from: "/division/tasks" });
  const people = useListPeople(
    { division_id: divisionId, limit: 100 },
    { query: { enabled: Boolean(picId) } },
  );
  const value: UserSummary | null = picId
    ? (people.data?.items.find((p) => p.id === picId) ?? null)
    : null;
  return (
    <PeoplePicker
      label={t`PIC`}
      value={value}
      onValueChange={(next) =>
        void navigate({
          search: (prev) => ({ ...prev, pic: next?.id, cursor: undefined }),
          replace: true,
          resetScroll: false,
        })
      }
      filters={{ division_id: divisionId }}
      placeholder={t`Everyone`}
      className="w-full sm:w-64"
    />
  );
}

export function DivisionTasksPage() {
  const { t } = useLingui();
  const search = routeApi.useSearch();
  const access = useObjectiveAccess();
  const choice = useDivisionChoice(search.division);
  const navigate = useNavigate({ from: "/division/tasks" });
  const setLabel = (label: string | undefined) =>
    void navigate({
      search: (prev) => ({ ...prev, label, cursor: undefined }),
      replace: true,
      resetScroll: false,
    });
  const divisionId = choice.divisionId;
  const division = useDivisionDetail(divisionId);
  const divisionArea = useDivisionArea();

  if (divisionArea.to === "/org" && !search.division) return <Navigate to="/org" replace />;
  if (access.ownDivisionIds === null && !search.division)
    return <Navigate to="/division" replace />;

  const switcher = <DivisionSwitcher choice={choice} from="/division/tasks" />;
  if (choice.status === "error" || choice.status === "none" || division.isError)
    return <DivisionPageProblem choice={choice} division={division} switcher={switcher} />;

  const board = search.view === "board";
  return (
    <DivisionFrame
      division={division.data}
      divisionId={divisionId}
      section="tasks"
      year={search.year}
      switcher={switcher}
    >
      {divisionId ? (
        <div key={divisionId} className="grid gap-4">
          <div className="flex flex-wrap items-end gap-3">
            <TaskViewSwitch view={board ? "board" : "list"} />
            <PicFilter divisionId={divisionId} picId={search.pic} />
            <LabelFilter divisionIds={[divisionId]} value={search.label} onChange={setLabel} />
          </div>
          {board ? (
            <TaskBoardView
              scope={{
                division_id: divisionId,
                ...(search.pic ? { assignee_id: search.pic } : {}),
              }}
              label={t`Division tasks`}
              showRejected={search.rejected === "show"}
              filters={{ label: search.label }}
            />
          ) : (
            <DivisionTaskTable divisionId={divisionId} picId={search.pic} labelId={search.label} />
          )}
        </div>
      ) : null}
    </DivisionFrame>
  );
}
