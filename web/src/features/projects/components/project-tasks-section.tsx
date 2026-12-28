import { Plural, useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { EllipsisIcon, UserPlusIcon } from "lucide-react";
import { Suspense, useRef, useState, type ReactNode } from "react";

import { lazyWithRetry } from "@/shared/lib/lazy";
import { useListBoardColumns } from "@/api/generated/endpoints/projects/projects";
import type { Task } from "@/api/generated/model/task";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { StatusBadge } from "@/shared/display/status-badge";
import { DueDate } from "@/shared/display/due-date";
import { TaskStatusMark, taskStatusLabels } from "@/shared/display/task-status";
import {
  isProjectTasksPreview,
  PROJECT_TASKS_PREVIEW,
  useProjectTasks,
} from "@/features/projects/queries";
import { useDivisionLabels } from "@/features/tasks/labels/queries";
import { EmptyState } from "@/shared/async/empty-state";
import { DataTable } from "@/shared/data-table/data-table";
import type { FilterChip } from "@/shared/data-table/filter-chips";
import { useListSearch } from "@/shared/data-table/use-list-search";
import type { PageSize } from "@/shared/lib/search";
import { cn } from "@/shared/lib/utils";
import { ViewAllLabel, viewAllLinkClass } from "@/shared/detail/view-all-link";
import { PicAvatars } from "@/shared/display/pic-avatars";
import { TaskBoardMenu } from "@/features/tasks/board/board-menu";
import type { BoardBarDialog } from "@/features/tasks/board/board-model";
import { TaskBoardView, TaskViewSwitch } from "@/features/tasks/board/board-view";
import { TaskStatus } from "@/api/generated/model/taskStatus";
import type { UserSummary } from "@/api/generated/model/userSummary";
import {
  LabelFilterField,
  PicFilterField,
  StatusFilterField,
  useLabelName,
  usePicName,
} from "@/features/tasks/filters/filter-fields";
import {
  hasTaskFilters,
  type TaskFilters,
  type TaskSort,
} from "@/features/tasks/filters/filter-model";
import {
  DueFilterField,
  SortField,
  TaskFilterBar,
  taskDueLabels,
} from "@/features/tasks/filters/task-filter-bar";

const AssigneeEditor = lazyWithRetry(
  () => import("@/features/projects/components/project-task-assignee-editor"),
);
const preloadAssigneeEditor = () => void AssigneeEditor.preload();

const CLOSED: readonly string[] = ["done", "rejected"];
const noPeople: readonly UserSummary[] = [];
const allTaskStatuses: readonly TaskStatus[] = Object.values(TaskStatus);

function TaskLink({ task, stretched = false }: { task: Task; stretched?: boolean }) {
  return (
    <Link
      to="/tasks/$taskId"
      params={{ taskId: task.id }}
      dir="auto"
      className={cn(
        "block truncate font-medium underline-offset-4 hover:underline focus-visible:underline",
        stretched && "outline-none after:absolute after:inset-0 after:rounded-xl",
      )}
      title={task.title}
    >
      {task.title}
    </Link>
  );
}

function Assignee({ task }: { task: Task }) {
  const { t } = useLingui();
  if (task.assignees.length === 0)
    return <span className="text-muted-foreground">{t`No PIC`}</span>;
  return <PicAvatars people={task.assignees} withName className="min-w-0" />;
}

function canAssign(task: Task): boolean {
  return task.permissions?.can_edit === true && !CLOSED.includes(task.status);
}

function AssigneeCell({ task, assignable }: { task: Task; assignable: boolean }) {
  const { t } = useLingui();
  const [editing, setEditing] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const name = task.title;
  if (!assignable || !canAssign(task)) return <Assignee task={task} />;
  const editor = editing ? (
    <Suspense fallback={null}>
      <AssigneeEditor
        task={task}
        anchor={buttonRef}
        onDone={() => {
          setEditing(false);
          requestAnimationFrame(() => buttonRef.current?.focus());
        }}
      />
    </Suspense>
  ) : null;
  return (
    <div className="flex min-w-0 items-center gap-1">
      {editor}
      <Assignee task={task} />
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              ref={buttonRef}
              type="button"
              variant="ghost"
              size="icon"
              className="relative z-10 size-8 shrink-0 text-muted-foreground pointer-coarse:size-11"
              aria-label={t`Actions for ${name}`}
              onPointerEnter={preloadAssigneeEditor}
              onFocus={preloadAssigneeEditor}
            />
          }
        >
          <EllipsisIcon aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-44">
          <DropdownMenuItem onClick={() => setEditing(true)}>
            <UserPlusIcon aria-hidden="true" />
            {task.assignee ? t`Change PIC` : t`Assign`}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

export function ProjectTasksSection({
  projectId,
  divisionId,
  search,
  addButton,
  assignable,
  total,
  people = noPeople,
}: {
  projectId: string;
  divisionId: string;
  total: number;
  assignable: boolean;
  people?: readonly UserSummary[] | undefined;
  search: TaskFilters & {
    cursor?: string | undefined;
    limit: PageSize;
    tasks?: "all" | undefined;
    view?: "board" | undefined;
    rejected?: "show" | undefined;
    status?: TaskStatus | undefined;
    sort?: TaskSort | undefined;
  };
  addButton: ReactNode;
}) {
  const { t, i18n } = useLingui();
  const board = search.view === "board";
  const [boardDialog, setBoardDialog] = useState<BoardBarDialog | null>(null);
  const labels = useDivisionLabels(board ? divisionId : undefined);
  const columns = useListBoardColumns(projectId, { query: { enabled: board } });
  const labelDivisions = [divisionId];
  const picName = usePicName(search.pic, people);
  const labelName = useLabelName(labelDivisions, search.label);
  const unknown = t`Unknown`;
  const chips: FilterChip[] = [
    ...(search.pic ? [{ key: "pic", name: t`PIC`, value: picName ?? unknown }] : []),
    ...(search.due ? [{ key: "due", name: t`Due`, value: i18n._(taskDueLabels[search.due]) }] : []),
    ...(search.label ? [{ key: "label", name: t`Label`, value: labelName ?? unknown }] : []),
    ...(!board && search.status
      ? [{ key: "status", name: t`Status`, value: i18n._(taskStatusLabels[search.status]) }]
      : []),
  ];
  const filters: TaskFilters = {
    q: search.q,
    due: search.due,
    pic: search.pic,
    label: search.label,
  };
  const query = useProjectTasks(divisionId, projectId, search, !board);
  const list = useListSearch();
  const preview = isProjectTasksPreview(search);
  const tableQuery = preview
    ? { ...query, data: query.data && { ...query.data, next_cursor: null, prev_cursor: null } }
    : query;
  const unassigned = assignable
    ? (query.data?.items.filter((task) => !task.assignee && canAssign(task)).length ?? 0)
    : 0;

  return (
    <section aria-labelledby="project-tasks-heading" className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2 id="project-tasks-heading" className="font-heading text-lg font-semibold">
            {t`Tasks`}
          </h2>
          {unassigned > 0 ? (
            <StatusBadge tone="neutral" icon={UserPlusIcon}>
              <Plural value={unassigned} one="# without PIC" other="# without PIC" />
            </StatusBadge>
          ) : null}
        </div>
        {addButton}
      </div>
      <div className="grid gap-4">
        <TaskFilterBar
          label={t`Filter tasks`}
          q={search.q}
          leading={<TaskViewSwitch view={board ? "board" : "list"} />}
          trailing={
            board ? (
              <TaskBoardMenu
                label={t`Board options`}
                showRejected={search.rejected === "show"}
                canManageLabels={labels.data?.can_manage === true}
                canEditColumns={assignable && columns.data?.can_manage === true}
                onDialog={setBoardDialog}
              />
            ) : null
          }
          panel={
            <>
              <PicFilterField value={search.pic} people={people} />
              <DueFilterField value={search.due} />
              <LabelFilterField divisionIds={labelDivisions} value={search.label} />
              {board ? null : (
                <>
                  <StatusFilterField value={search.status} statuses={allTaskStatuses} />
                  <SortField value={search.sort} defaultLabel={t`Project order`} />
                </>
              )}
            </>
          }
          chips={chips}
        />
        {board ? (
          <TaskBoardView
            scope={{ division_id: divisionId, project_id: projectId }}
            label={t`Tasks of this project`}
            showRejected={search.rejected === "show"}
            bar={{ dialog: boardDialog, onClose: () => setBoardDialog(null) }}
            filters={filters}
          />
        ) : null}
        {board ? null : (
          <DataTable<Task>
            cardsBelow="container"
            caption={t`Tasks of this project`}
            errorTitle={t`Tasks couldn’t be loaded`}
            query={tableQuery}
            getRowKey={(task) => task.id}
            skeletonRows={Math.max(1, Math.min(total, PROJECT_TASKS_PREVIEW))}
            paginationLabel={t`Task pages`}
            columns={[
              {
                id: "title",
                header: t`Task`,
                minWidth: "14rem",
                rowHeader: true,
                cell: (task) => <TaskLink task={task} />,
              },
              {
                id: "status",
                header: t`Status`,
                width: "7.5rem",
                grow: 12,
                skeletonWidth: "5rem",
                cell: (task) => <TaskStatusMark status={task.status} showTodo />,
              },
              {
                id: "assignee",
                header: t`PIC`,
                width: "11rem",
                grow: 20,
                skeletonWidth: "6rem",
                cell: (task) => <AssigneeCell task={task} assignable={assignable} />,
              },
              {
                id: "due",
                header: t`Due`,
                width: "11.5rem",
                grow: 16,
                skeletonWidth: "6rem",
                cell: (task) => (
                  <DueDate
                    dueDate={task.due_date}
                    closed={CLOSED.includes(task.status)}
                    label={false}
                    className={task.due_date ? "" : "sr-only"}
                  />
                ),
              },
            ]}
            renderCard={(task) => (
              <div className="relative grid grid-cols-1 gap-2 rounded-xl border bg-card p-3 has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-ring">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <TaskLink task={task} stretched />
                  </div>
                  <TaskStatusMark status={task.status} showTodo className="shrink-0" />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-x-3 text-sm text-muted-foreground">
                  <AssigneeCell task={task} assignable={assignable} />
                  {task.due_date ? (
                    <DueDate dueDate={task.due_date} closed={CLOSED.includes(task.status)} />
                  ) : null}
                </div>
              </div>
            )}
            cardSkeletonClassName="h-[5.375rem]"
            empty={
              hasTaskFilters(filters) || search.status ? (
                <EmptyState
                  kind="no-results"
                  title={
                    search.q ? t`No tasks match “${search.q}”` : t`No tasks match these filters`
                  }
                  onClearFilters={() => list.clearFilters(["q", "pic", "due", "label", "status"])}
                />
              ) : (
                <EmptyState kind="no-data" compact title={t`No tasks yet`} />
              )
            }
          />
        )}
      </div>
      {!board && preview && total > PROJECT_TASKS_PREVIEW ? (
        <Link
          from="/projects/$projectId"
          to="."
          search={(prev) => ({ ...prev, tasks: "all" as const })}
          resetScroll={false}
          className={viewAllLinkClass}
        >
          <ViewAllLabel>{t`View all tasks (${total})`}</ViewAllLabel>
        </Link>
      ) : null}
    </section>
  );
}
