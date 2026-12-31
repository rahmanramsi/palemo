import { Plural, useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { UserPlusIcon } from "lucide-react";
import { useState } from "react";

import { useListBoardColumns } from "@/api/generated/endpoints/projects/projects";
import type { Task } from "@/api/generated/model/task";
import { TaskStatus } from "@/api/generated/model/taskStatus";
import type { UserSummary } from "@/api/generated/model/userSummary";
import type { ProjectDetail } from "@/api/generated/model/projectDetail";
import {
  canAssignTask,
  isTaskClosed,
  ProjectTaskLink,
  ProjectTaskPic,
} from "@/features/projects/components/project-task-cells";
import {
  ProjectViewTabs,
  type ProjectView,
} from "@/features/projects/components/project-view-tabs";
import {
  isProjectTasksPreview,
  PROJECT_TASKS_PREVIEW,
  useProjectTasks,
} from "@/features/projects/queries";
import { ProjectTimelineView } from "@/features/projects/timeline/timeline-view";
import type { TimelineScale } from "@/features/projects/timeline/timeline-days";
import { TaskBoardMenu } from "@/features/tasks/board/board-menu";
import type { BoardBarDialog } from "@/features/tasks/board/board-model";
import { TaskBoardView } from "@/features/tasks/board/board-view";
import {
  LabelFilterField,
  PicFilterField,
  StatusFilterField,
} from "@/features/tasks/filters/filter-fields";
import {
  hasTaskFilters,
  type TaskFilters,
  type TaskSort,
} from "@/features/tasks/filters/filter-model";
import {
  DueFilterField,
  SortField,
  TaskFilterButton,
} from "@/features/tasks/filters/task-filter-bar";
import { useDivisionLabels } from "@/features/tasks/labels/queries";
import { EmptyState } from "@/shared/async/empty-state";
import { DataTable } from "@/shared/data-table/data-table";
import { ListSearchBox } from "@/shared/data-table/list-search-box";
import { useListSearch } from "@/shared/data-table/use-list-search";
import { ViewAllLabel, viewAllLinkClass } from "@/shared/detail/view-all-link";
import { DueDate } from "@/shared/display/due-date";
import { StatusBadge } from "@/shared/display/status-badge";
import { TaskNumber } from "@/shared/display/task-number";
import { TaskStatusMark } from "@/shared/display/task-status";
import type { PageSize } from "@/shared/lib/search";
import { useIsMobile } from "@/shared/overlays/use-media-query";

const noPeople: readonly UserSummary[] = [];
const allTaskStatuses: readonly TaskStatus[] = Object.values(TaskStatus);
const listFilterKeys = ["pic", "due", "label", "status"] as const;
const wideViews: readonly ProjectView[] = ["list", "board", "timeline"];
const phoneViews: readonly ProjectView[] = ["list", "board"];
const boardFilterKeys = ["pic", "due", "label"] as const;

export function ProjectTasksSection({
  project,
  search,
  assignable,
  canAddTask,
  people = noPeople,
}: {
  project: ProjectDetail;
  assignable: boolean;
  canAddTask: boolean;
  people?: readonly UserSummary[] | undefined;
  search: TaskFilters & {
    cursor?: string | undefined;
    limit: PageSize;
    tasks?: "all" | undefined;
    view?: "board" | "timeline" | undefined;
    scale?: TimelineScale | undefined;
    group?: "pic" | undefined;
    date?: string | undefined;
    rejected?: "show" | undefined;
    status?: TaskStatus | undefined;
    sort?: TaskSort | undefined;
  };
}) {
  const { t } = useLingui();
  const { id: projectId, division_id: divisionId, tasks_total: total } = project;
  const phone = useIsMobile();
  const board = search.view === "board";
  const timeline = search.view === "timeline" && !phone;
  const listed = !board && !timeline;
  const view: ProjectView = board ? "board" : timeline ? "timeline" : "list";
  const [boardDialog, setBoardDialog] = useState<BoardBarDialog | null>(null);
  const labels = useDivisionLabels(board ? divisionId : undefined);
  const columns = useListBoardColumns(projectId, { query: { enabled: board } });
  const labelDivisions = [divisionId];
  const filterKeys = board ? boardFilterKeys : listFilterKeys;
  const filterCount = filterKeys.filter((key) => search[key] !== undefined).length;
  const filters: TaskFilters = {
    q: search.q,
    due: search.due,
    pic: search.pic,
    label: search.label,
  };
  const query = useProjectTasks(divisionId, projectId, search, listed);
  const list = useListSearch();
  const preview = isProjectTasksPreview(search);
  const tableQuery = preview
    ? { ...query, data: query.data && { ...query.data, next_cursor: null, prev_cursor: null } }
    : query;
  const unassigned = assignable
    ? (query.data?.items.filter((task) => !task.assignee && canAssignTask(task)).length ?? 0)
    : 0;

  return (
    <section aria-labelledby="project-tasks-heading" className="grid grid-cols-1 gap-3">
      <div
        role="search"
        aria-label={t`Filter tasks`}
        data-task-filters=""
        className="flex flex-wrap items-center gap-2"
      >
        <div className="me-auto flex min-h-9 flex-wrap items-center gap-2 max-md:w-full">
          <h2 id="project-tasks-heading" className="text-sm font-semibold">
            {t`Tasks`}
          </h2>
          {total > 0 ? (
            <span className="text-sm text-muted-foreground tabular-nums">{total}</span>
          ) : null}
          {unassigned > 0 ? (
            <StatusBadge tone="neutral" icon={UserPlusIcon}>
              <Plural value={unassigned} one="# without PIC" other="# without PIC" />
            </StatusBadge>
          ) : null}
        </div>
        {board ? (
          <TaskBoardMenu
            label={t`Board options`}
            showRejected={search.rejected === "show"}
            canManageLabels={labels.data?.can_manage === true}
            canEditColumns={assignable && columns.data?.can_manage === true}
            onDialog={setBoardDialog}
          />
        ) : null}
        <ProjectViewTabs view={view} views={phone ? phoneViews : wideViews} />
        <ListSearchBox
          q={search.q}
          maxLength={200}
          placeholder={t`Title or number`}
          className="w-52 max-md:order-last max-md:w-full"
        />
        <div className="max-md:ms-auto">
          <TaskFilterButton
            count={filterCount}
            clearKeys={filterKeys}
            panel={
              <>
                <PicFilterField value={search.pic} people={people} />
                <DueFilterField value={search.due} />
                <LabelFilterField divisionIds={labelDivisions} value={search.label} />
                {board ? null : (
                  <StatusFilterField value={search.status} statuses={allTaskStatuses} />
                )}
                {listed ? <SortField value={search.sort} defaultLabel={t`Project order`} /> : null}
              </>
            }
          />
        </div>
      </div>
      <div className="grid grid-cols-1 gap-4">
        {board ? (
          <TaskBoardView
            scope={{ division_id: divisionId, project_id: projectId }}
            label={t`Tasks of this project`}
            showRejected={search.rejected === "show"}
            bar={{ dialog: boardDialog, onClose: () => setBoardDialog(null) }}
            filters={filters}
          />
        ) : null}
        {timeline ? (
          <ProjectTimelineView
            key={projectId}
            project={project}
            canAdd={canAddTask}
            filters={filters}
            status={search.status}
            scale={search.scale ?? "month"}
            groupBy={search.group === "pic" ? "assignee" : "status"}
            date={search.date}
          />
        ) : null}
        {listed ? (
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
                id: "number",
                header: t`Number`,
                width: "7.25rem",
                skeletonWidth: "3.5rem",
                cell: (task) => <TaskNumber value={task.key} className="whitespace-nowrap" />,
              },
              {
                id: "title",
                header: t`Task`,
                minWidth: "12rem",
                rowHeader: true,
                cell: (task) => <ProjectTaskLink task={task} />,
              },
              {
                id: "status",
                header: t`Status`,
                width: "9rem",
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
                cell: (task) => <ProjectTaskPic task={task} assignable={assignable} />,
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
                    closed={isTaskClosed(task)}
                    label={false}
                    className={task.due_date ? "" : "sr-only"}
                  />
                ),
              },
            ]}
            renderCard={(task) => (
              <div className="relative grid grid-cols-1 gap-2 rounded-xl border bg-card p-3 has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-ring">
                <ProjectTaskLink task={task} stretched />
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                  <TaskNumber value={task.key} />
                  <TaskStatusMark status={task.status} showTodo />
                  {task.due_date ? (
                    <DueDate dueDate={task.due_date} closed={isTaskClosed(task)} />
                  ) : null}
                </div>
                <div className="flex min-w-0 text-sm">
                  <ProjectTaskPic task={task} assignable={assignable} />
                </div>
              </div>
            )}
            cardSkeletonClassName="h-[7.25rem]"
            empty={
              hasTaskFilters(filters) || search.status ? (
                <EmptyState
                  kind="no-results"
                  title={
                    search.q ? t`No tasks match “${search.q}”` : t`No tasks match these filters`
                  }
                  onClearFilters={() => list.clearFilters(["q", ...listFilterKeys])}
                />
              ) : (
                <EmptyState kind="no-data" compact title={t`No tasks yet`} />
              )
            }
          />
        ) : null}
      </div>
      {listed && preview && total > PROJECT_TASKS_PREVIEW ? (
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
