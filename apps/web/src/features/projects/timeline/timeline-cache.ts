import { hashKey, type QueryClient } from "@tanstack/react-query";

import { getListTasksQueryKey } from "@/api/generated/endpoints/tasks/tasks";
import type { GetProjectTimelineParams } from "@/api/generated/model/getProjectTimelineParams";
import type { ListTasksParams } from "@/api/generated/model/listTasksParams";
import type { ProjectTimeline } from "@/api/generated/model/projectTimeline";
import type { ProjectTimelineGroup } from "@/api/generated/model/projectTimelineGroup";
import type { Task } from "@/api/generated/model/task";
import type { TaskStatus } from "@/api/generated/model/taskStatus";
import { dateAt, dayNo } from "@/features/projects/timeline/timeline-days";
import {
  emptyGroup,
  groupKeysOf,
  withGroup,
  type TimelineGroupBy,
} from "@/features/projects/timeline/timeline-rows";
import {
  findOnPages,
  withoutTask,
  withTaskAt,
  withTaskReplaced,
  type BoardPages,
} from "@/features/tasks/board/board-pages";
import { dueOf, overlaps, startOfTask } from "@/features/tasks/calendar/calendar-layout";
import { taskFilterParams, type TaskFilters } from "@/features/tasks/filters/filter-model";
import { TIMELINE_SUFFIX } from "@/shared/lib/task-list-kinds";

const UNDATED_SUFFIX = "undated";
export const CHUNK_DAYS = 26 * 7;
export const TIMELINE_PAGE_SIZE = 100;
export const TIMELINE_PAGES = 3;
export const UNDATED_PAGE_SIZE = 50;

export type TimelineChunk = Omit<ProjectTimeline, "tasks"> & {
  chunk: number;
  items: Task[];
  pageLimit: number;
};

export type TimelineScope = {
  divisionId: string;
  projectId: string;
  groupBy: TimelineGroupBy;
  filters: TaskFilters;
  status: TaskStatus | undefined;
};

type TimelineKeyParams = GetProjectTimelineParams & { project_id: string };

export const chunkOfDay = (day: number): number => Math.floor(day / CHUNK_DAYS);

export function chunksBetween(from: number, to: number): number[] {
  const first = chunkOfDay(from);
  return Array.from({ length: chunkOfDay(to) - first + 1 }, (_, i) => first + i);
}

const filterParams = ({ filters, status }: TimelineScope) => {
  const { project: _project, followed: _followed, ...own } = filters;
  const params = taskFilterParams(own);
  return {
    ...(params.q ? { q: params.q } : {}),
    ...(params.due ? { due: params.due as NonNullable<GetProjectTimelineParams["due"]> } : {}),
    ...(params.unassigned ? { unassigned: true } : {}),
    ...(params.assignee_id ? { assignee_id: params.assignee_id } : {}),
    ...(params.label_id ? { label_id: params.label_id } : {}),
    ...(status ? { status: [status] } : {}),
  };
};

export function timelineParams(scope: TimelineScope, chunk: number): GetProjectTimelineParams {
  return {
    from: dateAt(chunk * CHUNK_DAYS),
    to: dateAt((chunk + 1) * CHUNK_DAYS - 1),
    group_by: scope.groupBy,
    ...filterParams(scope),
    limit: TIMELINE_PAGE_SIZE,
  };
}

type Bounds = { first: string | null; last: string | null };

export function holdsTasks({ first, last }: Bounds, chunk: number): boolean {
  if (!first || !last) return false;
  return chunkOfDay(dayNo(first)) <= chunk && chunk <= chunkOfDay(dayNo(last));
}

const tasksPath = () => getListTasksQueryKey()[0];

export const timelineKey = (scope: TimelineScope, chunk: number) =>
  [
    tasksPath(),
    { project_id: scope.projectId, ...timelineParams(scope, chunk) } satisfies TimelineKeyParams,
    TIMELINE_SUFFIX,
  ] as const;

export const undatedParams = (scope: TimelineScope): ListTasksParams => ({
  division_id: scope.divisionId,
  project_id: scope.projectId,
  ...filterParams(scope),
  due: "none",
  sort: "board",
  archived: false,
  limit: UNDATED_PAGE_SIZE,
});

export const undatedKey = (scope: TimelineScope) =>
  [...getListTasksQueryKey(undatedParams(scope)), UNDATED_SUFFIX] as const;

const isTimelineKey = (key: readonly unknown[]) => key.at(-1) === TIMELINE_SUFFIX;
const isUndatedKey = (key: readonly unknown[]) => key.at(-1) === UNDATED_SUFFIX;

export function cancelTimelineLoads(queryClient: QueryClient): Promise<void> {
  return queryClient.cancelQueries({
    queryKey: getListTasksQueryKey(),
    predicate: ({ queryKey, state }) =>
      (isTimelineKey(queryKey) || isUndatedKey(queryKey)) && state.data !== undefined,
  });
}

type Layout = Pick<TimelineChunk, "groups" | "rows">;

function withoutRow({ groups, rows }: Layout, group: string, row: number): Layout {
  return {
    groups: groups.flatMap((item) => {
      if (item.key !== group) return [item];
      return item.total > 1 ? [{ ...item, total: item.total - 1 }] : [];
    }),
    rows: rows.flatMap((item) => {
      if (item.group !== group || item.row < row) return [item];
      return item.row === row ? [] : [{ ...item, row: item.row - 1 }];
    }),
  };
}

function withRowAdded(groups: ProjectTimelineGroup[], group: ProjectTimelineGroup) {
  const known = groups.some(({ key }) => key === group.key);
  return (known ? groups : withGroup(groups, group)).map((item) =>
    item.key === group.key ? { ...item, total: item.total + 1 } : item,
  );
}

export type Placed = { group: string; row: number }[];

export function placesOf(chunks: readonly TimelineChunk[], taskId: string): Placed {
  const places = new Map<string, number>();
  for (const { rows } of chunks) {
    for (const { group, row, task_id: id } of rows) {
      if (id === taskId && !places.has(group)) places.set(group, row);
    }
  }
  return [...places].map(([group, row]) => ({ group, row }));
}

export function withTaskShown(
  data: TimelineChunk,
  range: { from: string; to: string; groupBy: TimelineGroupBy },
  task: Task,
  held: Placed,
): TimelineChunk {
  const dated = task.due_date !== null && !task.archived_at;
  const wanted = dated ? groupKeysOf(task, range.groupBy) : [];
  let layout: Layout = data;
  for (const { group, row } of held) {
    if (!wanted.includes(group)) layout = withoutRow(layout, group, row);
  }
  const places = held.filter(({ group }) => wanted.includes(group));
  for (const key of wanted) {
    if (places.some(({ group }) => group === key)) continue;
    const row = layout.groups.find((group) => group.key === key)?.total ?? 0;
    const added = emptyGroup(key, range.groupBy, task.assignees);
    layout = { ...layout, groups: withRowAdded(layout.groups, added) };
    places.push({ group: key, row });
  }
  const inRange = dated && overlaps(task, range.from, range.to);
  const others = layout.rows.filter((row) => row.task_id !== task.id);
  const known = data.items.some(({ id }) => id === task.id);
  return {
    ...data,
    groups: layout.groups,
    rows: inRange
      ? [...others, ...places.map((place) => ({ ...place, task_id: task.id }))]
      : others,
    items: !inRange
      ? data.items.filter(({ id }) => id !== task.id)
      : known
        ? data.items.map((item) => (item.id === task.id ? task : item))
        : [...data.items, task],
  };
}

const earlier = (a: string | null, b: string) => (a !== null && a < b ? a : b);
const later = (a: string | null, b: string) => (a !== null && a > b ? a : b);

function withDatesOf(data: TimelineChunk, task: Task): TimelineChunk {
  if (task.due_date === null || task.archived_at) return data;
  return {
    ...data,
    first_date: earlier(data.first_date, startOfTask(task)),
    last_date: later(data.last_date, dueOf(task)),
  };
}

const timelineOf = ({ from: _from, to: _to, ...timeline }: TimelineKeyParams): string =>
  hashKey([timeline]);

export const timelineName = (scope: TimelineScope): string => timelineOf(timelineKey(scope, 0)[1]);

type Cached = { key: readonly unknown[]; params: TimelineKeyParams; data: TimelineChunk };

function emptyChunk(known: TimelineChunk, { from }: TimelineKeyParams): TimelineChunk {
  const chunk = chunkOfDay(dayNo(from));
  return {
    ...known,
    rows: [],
    items: [],
    next_cursor: null,
    chunk,
    pageLimit: TIMELINE_PAGES,
  };
}

function cachedTimelines(queryClient: QueryClient, task: Task): Cached[][] {
  const timelines = new Map<string, { loaded: Cached[]; skipped: Omit<Cached, "data">[] }>();
  const queries = queryClient.getQueryCache().findAll({
    queryKey: getListTasksQueryKey(),
    predicate: ({ queryKey }) => isTimelineKey(queryKey),
  });
  const byAge = queries.toSorted((a, b) => a.state.dataUpdatedAt - b.state.dataUpdatedAt);
  for (const { queryKey: key, state } of byAge) {
    const params = key[1] as TimelineKeyParams;
    if (params.project_id !== task.project_id) continue;
    const name = timelineOf(params);
    const timeline = timelines.get(name) ?? { loaded: [], skipped: [] };
    timelines.set(name, timeline);
    const data = state.data as TimelineChunk | undefined;
    if (data) timeline.loaded.push({ key, params, data });
    else if (state.fetchStatus === "idle" && overlaps(task, params.from, params.to)) {
      timeline.skipped.push({ key, params });
    }
  }
  return [...timelines.values()].map(({ loaded, skipped }) => {
    const latest = loaded.at(-1)?.data;
    if (!latest) return [];
    const bounds = { first: latest.first_date, last: latest.last_date };
    const empty = skipped
      .filter(({ params }) => !holdsTasks(bounds, chunkOfDay(dayNo(params.from))))
      .map((query) => ({ ...query, data: emptyChunk(latest, query.params) }));
    return [...loaded, ...empty];
  });
}

function showUndated(queryClient: QueryClient, task: Task): void {
  const lists = queryClient.getQueriesData<BoardPages>({
    queryKey: getListTasksQueryKey(),
    predicate: ({ queryKey }) =>
      isUndatedKey(queryKey) && (queryKey[1] as ListTasksParams).project_id === task.project_id,
  });
  for (const [key, data] of lists) {
    if (!data) continue;
    const held = findOnPages(data, task.id) !== undefined;
    if (task.due_date !== null) {
      if (held) queryClient.setQueryData(key, withoutTask(data, task.id));
      continue;
    }
    queryClient.setQueryData(key, held ? withTaskReplaced(data, task) : withTaskAt(data, task, {}));
  }
}

export function showOnTimelines(
  queryClient: QueryClient,
  task: Task,
  { created = false }: { created?: boolean } = {},
): void {
  const shown = { ...task };
  for (const chunks of cachedTimelines(queryClient, task)) {
    const held = placesOf(
      chunks.map(({ data }) => data),
      task.id,
    );
    const dated = task.due_date !== null;
    const undatedBy = created
      ? 0
      : Number(!dated && held.length > 0) - Number(dated && !held.length);
    for (const { key, params, data } of chunks) {
      const range = { from: params.from, to: params.to, groupBy: params.group_by ?? "status" };
      queryClient.setQueryData<TimelineChunk>(key, {
        ...withDatesOf(withTaskShown(data, range, shown, held), shown),
        undated_total: Math.max(0, data.undated_total + undatedBy),
      });
    }
  }
  showUndated(queryClient, shown);
}
