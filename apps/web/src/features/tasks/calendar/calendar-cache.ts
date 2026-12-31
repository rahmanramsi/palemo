import { hashKey, type QueryClient } from "@tanstack/react-query";

import { getListTasksQueryKey } from "@/api/generated/endpoints/tasks/tasks";
import type { ListTasksParams } from "@/api/generated/model/listTasksParams";
import type { Task } from "@/api/generated/model/task";
import type { TaskDetail } from "@/api/generated/model/taskDetail";
import { asTask } from "@/features/tasks/board/board-pages";
import { clampWeek, mondayAt, weekNo } from "@/features/tasks/calendar/calendar-dates";
import { overlaps } from "@/features/tasks/calendar/calendar-layout";
import { taskFilterParams, type TaskFilters } from "@/features/tasks/filters/filter-model";
import { isClosedStatus } from "@/features/tasks/labels";
import { addDays } from "@/shared/lib/org-date";

export const CALENDAR_SUFFIX = "calendar";
export const CHUNK_WEEKS = 6;
export const CHUNK_PAGE_SIZE = 100;
export const CHUNK_PAGES = 3;

export type CalendarChunk = {
  chunk: number;
  items: Task[];
  next_cursor: string | null;
  pageLimit: number;
};

export type CalendarScope = {
  divisionId: string;
  filters: TaskFilters;
  withSubtasks: boolean;
};

export const chunkOf = (week: number): number => Math.floor(week / CHUNK_WEEKS);

export function chunksOf(firstWeek: number, lastWeek: number): number[] {
  const first = chunkOf(clampWeek(firstWeek));
  return Array.from({ length: chunkOf(clampWeek(lastWeek)) - first + 1 }, (_, i) => first + i);
}

export function chunkParams(scope: CalendarScope, chunk: number): ListTasksParams {
  const first = clampWeek(chunk * CHUNK_WEEKS);
  const last = clampWeek(chunk * CHUNK_WEEKS + CHUNK_WEEKS - 1);
  const { due: _due, ...filters } = scope.filters;
  return {
    division_id: scope.divisionId,
    ...taskFilterParams(filters),
    ...(scope.withSubtasks ? { include_subtasks: true } : {}),
    range_from: mondayAt(first),
    range_to: addDays(mondayAt(last), 6),
    limit: CHUNK_PAGE_SIZE,
  };
}

export const chunkKey = (scope: CalendarScope, chunk: number) =>
  [...getListTasksQueryKey(chunkParams(scope, chunk)), CALENDAR_SUFFIX] as const;

const isCalendarKey = (key: readonly unknown[]) => key.at(-1) === CALENDAR_SUFFIX;

function calendarOf(params: ListTasksParams): string {
  const { range_from: _from, range_to: _to, ...calendar } = params;
  return hashKey([calendar]);
}

type Cached = { key: readonly unknown[]; params: ListTasksParams; data: CalendarChunk };

function cachedChunks(queryClient: QueryClient): Cached[] {
  return queryClient
    .getQueriesData<CalendarChunk>({
      queryKey: getListTasksQueryKey(),
      predicate: ({ queryKey }) => isCalendarKey(queryKey),
    })
    .flatMap(([key, data]) => (data ? [{ key, params: key[1] as ListTasksParams, data }] : []));
}

export function cancelCalendarLoads(queryClient: QueryClient): Promise<void> {
  return queryClient.cancelQueries({
    queryKey: getListTasksQueryKey(),
    predicate: ({ queryKey, state }) => isCalendarKey(queryKey) && state.data !== undefined,
  });
}

function inChunk(params: ListTasksParams, task: Task): boolean {
  return (
    !isClosedStatus(task.status) &&
    !task.archived_at &&
    overlaps(task, params.range_from ?? "", params.range_to ?? "")
  );
}

export function showOnCalendars(queryClient: QueryClient, task: Task): void {
  const chunks = cachedChunks(queryClient);
  const holds = ({ data }: Cached) => data.items.some((item) => item.id === task.id);
  const calendars = new Set(chunks.filter(holds).map(({ params }) => calendarOf(params)));
  for (const chunk of chunks) {
    const { key, params, data } = chunk;
    const held = holds(chunk);
    const shown = inChunk(params, task);
    if (held && shown) {
      const items = data.items.map((item) =>
        item.id === task.id ? { ...task, parent: task.parent ?? item.parent ?? null } : item,
      );
      queryClient.setQueryData(key, { ...data, items });
    } else if (held) {
      const items = data.items.filter((item) => item.id !== task.id);
      queryClient.setQueryData(key, { ...data, items });
    } else if (shown && calendars.has(calendarOf(params))) {
      queryClient.setQueryData(key, { ...data, items: [...data.items, task] });
    }
  }
}

export function chunksOfTask(task: Task): number[] {
  if (!task.due_date) return [];
  const due = weekNo(task.due_date);
  return chunksOf(task.start_date ? Math.min(weekNo(task.start_date), due) : due, due);
}

export function addToCalendar(queryClient: QueryClient, scope: CalendarScope, task: Task): void {
  for (const chunk of chunksOfTask(task)) {
    queryClient.setQueryData<CalendarChunk>(chunkKey(scope, chunk), (data) =>
      data && !data.items.some((item) => item.id === task.id)
        ? { ...data, items: [...data.items, task] }
        : data,
    );
  }
}

export const detailAsTask = (detail: TaskDetail, before: Pick<Task, "parent">): Task => ({
  ...asTask(detail),
  parent: before.parent ?? null,
});
