import { Plural, useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { EllipsisIcon, UserPlusIcon } from "lucide-react";
import { Suspense, useRef, useState, type ReactNode } from "react";

import { lazyWithRetry } from "@/shared/lib/lazy";
import type { Task } from "@/api/generated/model/task";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { StatusBadge } from "@/shared/display/status-badge";
import { OverdueMark } from "@/shared/display/due-date";
import { TaskStatusMark, taskStatusLabels } from "@/shared/display/task-status";
import {
  isProjectTasksPreview,
  PROJECT_TASKS_PREVIEW,
  useProjectTasks,
} from "@/features/projects/queries";
import { SkeletonBlock } from "@/shared/async/skeletons";
import { EmptyState } from "@/shared/async/empty-state";
import { DataTable } from "@/shared/data-table/data-table";
import { useListSearch } from "@/shared/data-table/use-list-search";
import { useFormat } from "@/shared/lib/format";
import type { PageSize } from "@/shared/lib/search";
import { cn } from "@/shared/lib/utils";
import { useIsMobile } from "@/shared/overlays/use-media-query";
import { ViewAllLabel, viewAllLinkClass } from "@/shared/detail/view-all-link";
import { PicAvatars } from "@/shared/display/pic-avatars";
import { TaskBoardView, TaskViewSwitch } from "@/features/tasks/board/board-view";
import type { TaskStatus } from "@/api/generated/model/taskStatus";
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
  type FilterChip,
} from "@/features/tasks/filters/task-filter-bar";

const AssigneeEditor = lazyWithRetry(
  () => import("@/features/projects/components/project-task-assignee-editor"),
);
const preloadAssigneeEditor = () => void AssigneeEditor.preload();

const CLOSED: readonly string[] = ["done", "rejected"];
const noPeople: readonly UserSummary[] = [];
const allTaskStatuses: readonly TaskStatus[] = [
  "todo",
  "in_progress",
  "review",
  "done",
  "rejected",
];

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

function DueDate({ task, label = false }: { task: Task; label?: boolean }) {
  const { t } = useLingui();
  const format = useFormat();
  if (!task.due_date) {
    return <span className="text-muted-foreground">{label ? t`No due date` : t`None`}</span>;
  }
  const date = format.date(task.due_date);
  return (
    <span className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-1">
      <time dateTime={task.due_date} className="font-numeric tabular-nums whitespace-nowrap">
        {label ? t`Due ${date}` : date}
      </time>
      <OverdueMark dueDate={task.due_date} closed={CLOSED.includes(task.status)} />
    </span>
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
  const mobile = useIsMobile();
  if (!assignable || !canAssign(task)) return <Assignee task={task} />;
  const editor = editing ? (
    <Suspense
      fallback={
        mobile ? <SkeletonBlock className="h-9 w-full rounded-lg pointer-coarse:h-11" /> : null
      }
    >
      <AssigneeEditor
        task={task}
        anchor={mobile ? undefined : buttonRef}
        onDone={() => {
          setEditing(false);
          requestAnimationFrame(() => buttonRef.current?.focus());
        }}
      />
    </Suspense>
  ) : null;
  if (editing && mobile) return editor;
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
  divisionId?: string | undefined;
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
  const labelDivisions = divisionId ? [divisionId] : [];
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
  const query = useProjectTasks(projectId, search, !board);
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
      <TaskFilterBar
        label={t`Filter tasks`}
        q={search.q}
        leading={<TaskViewSwitch view={board ? "board" : "list"} />}
        panel={
          <>
            <PicFilterField value={search.pic} people={people} />
            <DueFilterField value={search.due} />
            {divisionId ? (
              <LabelFilterField divisionIds={labelDivisions} value={search.label} />
            ) : null}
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
          scope={{ project_id: projectId }}
          label={t`Tasks of this project`}
          showRejected={search.rejected === "show"}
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
          paginationLabel={t`Task pages`}
          columns={[
            {
              id: "title",
              header: t`Task`,
              width: "20rem",
              rowHeader: true,
              cell: (task) => <TaskLink task={task} />,
            },
            {
              id: "status",
              header: t`Status`,
              width: "10rem",
              skeletonWidth: "5rem",
              cell: (task) => <TaskStatusMark status={task.status} />,
            },
            {
              id: "assignee",
              header: t`PIC`,
              width: "10rem",
              skeletonWidth: "6rem",
              cell: (task) => <AssigneeCell task={task} assignable={assignable} />,
            },
            {
              id: "due",
              header: t`Due`,
              width: "7.5rem",
              skeletonWidth: "6rem",
              cell: (task) => <DueDate task={task} />,
            },
            {
              id: "checklist",
              header: t`Checklist`,
              width: "6rem",
              align: "end",
              skeletonWidth: "3rem",
              cell: (task) =>
                task.checklist_total > 0 ? (
                  <span className="font-numeric tabular-nums">
                    {task.checklist_done}/{task.checklist_total}
                  </span>
                ) : null,
            },
          ]}
          renderCard={(task) => (
            <div className="relative grid grid-cols-1 gap-1.5 rounded-xl border bg-card p-3 has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-ring">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <TaskLink task={task} stretched />
                </div>
                <TaskStatusMark status={task.status} className="shrink-0" />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-x-3 text-sm text-muted-foreground">
                <AssigneeCell task={task} assignable={assignable} />
                <DueDate task={task} label />
              </div>
            </div>
          )}
          cardSkeletonClassName="h-[5.25rem]"
          empty={
            hasTaskFilters(filters) || search.status ? (
              <EmptyState
                kind="no-results"
                title={search.q ? t`No tasks match “${search.q}”` : t`No tasks match these filters`}
                onClearFilters={() => list.clearFilters(["q", "pic", "due", "label", "status"])}
              />
            ) : (
              <EmptyState kind="no-data" compact title={t`No tasks yet`} />
            )
          }
        />
      )}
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
