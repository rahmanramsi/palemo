// Tasks of one project (GET /tasks?project_id=). The detail shows the first 10 (limit=10, no pager)
// and "View all (n)" (D-12); `tasks=all` opens the full list in place: title search `q`, cursor and
// limit in the detail page URL. First in the main column (DetailPage `childList`, D-4); cards while
// the column is narrower than the table.
import { Plural, useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { UserPlusIcon } from "lucide-react";
import { Suspense, useRef, useState, type ReactNode } from "react";

import { lazyWithRetry } from "@/shared/lib/lazy";
import type { Task } from "@/api/generated/model/task";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/shared/display/status-badge";
import { TaskStatusBadge } from "@/shared/display/task-status";
import {
  isProjectTasksPreview,
  PROJECT_TASKS_PREVIEW,
  useProjectTasks,
} from "@/features/projects/queries";
import { SkeletonBlock } from "@/shared/async/skeletons";
import { EmptyState } from "@/shared/async/empty-state";
import { DataTable } from "@/shared/data-table/data-table";
import { ListSearchBox } from "@/shared/data-table/list-search-box";
import { useListSearch } from "@/shared/data-table/use-list-search";
import { useFormat } from "@/shared/lib/format";
import type { PageSize } from "@/shared/lib/search";
import { cn } from "@/shared/lib/utils";
import { useIsMobile } from "@/shared/overlays/use-media-query";
import { ViewAllLabel, viewAllLinkClass } from "@/shared/detail/view-all-link";

const AssigneeEditor = lazyWithRetry(
  () => import("@/features/projects/components/project-task-assignee-editor"),
);
const preloadAssigneeEditor = () => void AssigneeEditor.preload();

const CLOSED: readonly string[] = ["done", "rejected"];

/**
 * Task title link. `dir="auto"` keeps a title in another script readable when truncated;
 * `stretched` makes the whole phone card one target (my-task-card pattern).
 */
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

/** Bare date under the "Due" column header; "Due Dec 11, 2026" on cards (W-1, W-12, F-r5-038). */
function DueDate({ task, label = false }: { task: Task; label?: boolean }) {
  const { t } = useLingui();
  const format = useFormat();
  if (!task.due_date) {
    // "None" under the "Due" header, "No due date" on cards (F-r8-037).
    return <span className="text-muted-foreground">{label ? t`No due date` : t`None`}</span>;
  }
  const date = format.date(task.due_date);
  return (
    <time dateTime={task.due_date} className="font-numeric tabular-nums whitespace-nowrap">
      {label ? t`Due ${date}` : date}
    </time>
  );
}

function Assignee({ task }: { task: Task }) {
  const { t } = useLingui();
  if (!task.assignee) return <span className="text-muted-foreground">{t`Unassigned`}</span>;
  return (
    // Wraps instead of truncating: the full name is never hover-only (UX §6.5).
    <span className="block min-w-0 wrap-anywhere" dir="auto">
      {task.assignee.name}
    </span>
  );
}

/** The API's display hint for PATCH assignee (fail closed without `permissions`). */
function canAssign(task: Task): boolean {
  return task.permissions?.can_edit === true && !CLOSED.includes(task.status);
}

/**
 * Assignee with an inline "Assign"/"Reassign" action (W-30, F-r8-016: never a bare "Edit" that
 * reads as editing the task; J-M2: template tasks start unassigned). The
 * editor (people picker + PATCH) is a lazy chunk, preloaded on hover/focus of the button.
 */
function AssigneeCell({ task, assignable }: { task: Task; assignable: boolean }) {
  const { t } = useLingui();
  const [editing, setEditing] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const title = task.title;
  // Desktop: the picker opens in a popover anchored to the button, so it is never squeezed into
  // the 10rem column (F-1, F-5); phones: inline in the full-width card.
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
      <Button
        ref={buttonRef}
        type="button"
        variant="ghost"
        size="sm"
        className="relative z-10 shrink-0 text-tone-text pointer-coarse:h-11"
        aria-label={task.assignee ? t`Reassign ${title}` : t`Assign ${title}`}
        onPointerEnter={preloadAssigneeEditor}
        onFocus={preloadAssigneeEditor}
        onClick={() => setEditing(true)}
      >
        {task.assignee ? null : <UserPlusIcon aria-hidden="true" data-icon="inline-start" />}
        {task.assignee ? t`Reassign` : t`Assign`}
      </Button>
    </div>
  );
}

export function ProjectTasksSection({
  projectId,
  search,
  addButton,
  assignable,
  total,
}: {
  projectId: string;
  /** `tasks_total` of the project, for "View all (n)". */
  total: number;
  /** Offer inline assignment (active project); each row still needs `permissions.can_edit`. */
  assignable: boolean;
  search: {
    cursor?: string | undefined;
    limit: PageSize;
    q?: string | undefined;
    tasks?: "all" | undefined;
  };
  /** "Add task" button (only when the caller may add tasks and the project is active). */
  addButton: ReactNode;
}) {
  const { t } = useLingui();
  const query = useProjectTasks(projectId, search);
  const list = useListSearch();
  const preview = isProjectTasksPreview(search);
  // The preview has no pager: "View all (n)" is the way to the rest.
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
          {/* Count chip in the heading row (W-38), so the table below never moves. */}
          {unassigned > 0 ? (
            <StatusBadge tone="neutral" icon={UserPlusIcon}>
              <Plural value={unassigned} one="# unassigned" other="# unassigned" />
            </StatusBadge>
          ) : null}
        </div>
        {addButton}
      </div>
      {preview ? null : (
        <ListSearchBox
          q={search.q}
          maxLength={200}
          placeholder={t`Task title`}
          className="grid gap-1.5 sm:max-w-xs"
        />
      )}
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
            cell: (task) => <TaskStatusBadge status={task.status} />,
          },
          {
            id: "assignee",
            header: t`Assignee`,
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
              <TaskStatusBadge status={task.status} />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-x-3 text-sm text-muted-foreground">
              <AssigneeCell task={task} assignable={assignable} />
              <DueDate task={task} label />
            </div>
          </div>
        )}
        cardSkeletonClassName="h-[5.25rem]"
        empty={
          search.q ? (
            <EmptyState
              kind="no-results"
              title={t`No tasks match “${search.q}”`}
              onClearFilters={() => list.clearFilters(["q"])}
            />
          ) : (
            <EmptyState
              kind="no-data"
              title={t`No tasks yet`}
              {...(addButton ? { action: addButton } : {})}
            />
          )
        }
      />
      {preview && total > PROJECT_TASKS_PREVIEW ? (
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
