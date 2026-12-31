import type { ListTasksParams } from "@/api/generated/model/listTasksParams";
import type { Task } from "@/api/generated/model/task";
import { MINE_SUFFIX, TIMELINE_SUFFIX } from "@/shared/lib/task-list-kinds";

type Page = { items?: unknown; next_cursor?: unknown };

function pagesOf(data: unknown): Page[] {
  if (typeof data !== "object" || data === null) return [];
  const { pages } = data as { pages?: unknown };
  return Array.isArray(pages) ? (pages as Page[]) : [data as Page];
}

function tasksIn(data: unknown): Task[] {
  return pagesOf(data).flatMap(({ items }) => (Array.isArray(items) ? (items as Task[]) : []));
}

const isTask = (task: Pick<Task, "id">, id: string) => task.id.toLowerCase() === id;

export function taskInList(data: unknown, id: string): Task | undefined {
  return tasksIn(data).find((task) => isTask(task, id));
}

function showsAnyOf(data: unknown, ids: ReadonlySet<string>): boolean {
  return tasksIn(data).some(
    (task) =>
      ids.has(task.id.toLowerCase()) ||
      (task.parent ? ids.has(task.parent.id.toLowerCase()) : false),
  );
}

function countsUnseenTasks(queryKey: readonly unknown[], data: unknown): boolean {
  const kind = queryKey.at(-1);
  if (kind === TIMELINE_SUFFIX) return true;
  return kind === MINE_SUFFIX && pagesOf(data).some((page) => Boolean(page.next_cursor));
}

export function mayHoldNow(
  queryKey: readonly unknown[],
  data: unknown,
  ids: ReadonlySet<string>,
): boolean {
  return data === undefined || countsUnseenTasks(queryKey, data) || showsAnyOf(data, ids);
}

function overlapsRange(task: Task, { range_from, range_to }: ListTasksParams): boolean {
  if (!range_from || !range_to) return true;
  if (!task.due_date) return false;
  return (task.start_date ?? task.due_date) <= range_to && task.due_date >= range_from;
}

const isClosed = ({ status }: Task) => status === "done" || status === "rejected";

const hasPic = (task: Task, userId: string | undefined) =>
  task.assignees.some(({ id }) => id === userId);

function isInMine(task: Task, viewerId: string | undefined): boolean {
  return !isClosed(task) && !task.archived_at && hasPic(task, viewerId);
}

export function mayReceive(
  queryKey: readonly unknown[],
  task: Task,
  viewerId: string | undefined,
): boolean {
  const params = (queryKey[1] ?? {}) as Partial<ListTasksParams> as ListTasksParams;
  if (queryKey.at(-1) === MINE_SUFFIX && !isInMine(task, viewerId)) return false;
  return (
    (!params.division_id || params.division_id === task.division_id) &&
    (!params.project_id || params.project_id === task.project_id) &&
    (!params.kpi_id || params.kpi_id === task.kpi_id) &&
    (!params.parent_id || params.parent_id === task.parent_task_id) &&
    !(params.sort === "board" && !params.parent_id && task.parent_task_id) &&
    !(params.no_project && task.project_id) &&
    !(params.open && isClosed(task)) &&
    (params.archived === undefined || params.archived === Boolean(task.archived_at)) &&
    (!params.status?.length || params.status.includes(task.status)) &&
    (!params.board_column_id ||
      !task.board_column_id ||
      params.board_column_id === task.board_column_id) &&
    (!params.assignee_id || hasPic(task, params.assignee_id)) &&
    !(params.unassigned && task.assignees.length > 0) &&
    (!params.label_id || task.labels.some(({ id }) => id === params.label_id)) &&
    overlapsRange(task, params)
  );
}
