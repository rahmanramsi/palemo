import {
  useInfiniteQuery,
  useQueries,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { useState } from "react";

import { getProjectTimeline } from "@/api/generated/endpoints/projects/projects";
import { listTasks } from "@/api/generated/endpoints/tasks/tasks";
import type { ProjectTimelineGroup } from "@/api/generated/model/projectTimelineGroup";
import type { Task } from "@/api/generated/model/task";
import {
  holdsTasks,
  TIMELINE_PAGES,
  timelineName,
  timelineKey,
  timelineParams,
  undatedKey,
  undatedParams,
  type TimelineChunk,
  type TimelineScope,
} from "@/features/projects/timeline/timeline-cache";
import { rowKey } from "@/features/projects/timeline/timeline-rows";
import { nextCursorParam } from "@/shared/data-table/load-more";
import { useDebouncedValue } from "@/shared/lib/use-debounced-value";

const SETTLE_MS = 200;

async function loadChunk(
  queryClient: QueryClient,
  scope: TimelineScope,
  chunk: number,
  signal: AbortSignal,
): Promise<TimelineChunk> {
  const params = timelineParams(scope, chunk);
  const known = queryClient.getQueryData<TimelineChunk>(timelineKey(scope, chunk));
  const pageLimit = known?.pageLimit ?? TIMELINE_PAGES;
  let { tasks, ...page } = await getProjectTimeline(scope.projectId, params, { signal });
  const items = new Map(tasks.map((task) => [task.id, task]));
  const rows = [...page.rows];
  for (let read = 1; page.next_cursor && read < pageLimit; read++) {
    const cursor = page.next_cursor;
    ({ tasks, ...page } = await getProjectTimeline(
      scope.projectId,
      { ...params, cursor },
      { signal },
    ));
    for (const task of tasks) items.set(task.id, task);
    rows.push(...page.rows);
  }
  return { ...page, rows, items: [...items.values()], chunk, pageLimit };
}

type ChunkResult = {
  data: TimelineChunk | undefined;
  dataUpdatedAt: number;
  error: Error | null;
  isFetching: boolean;
};

const noGroups: ProjectTimelineGroup[] = [];

function combineChunks(results: ChunkResult[]) {
  const loaded = results
    .flatMap(({ data, dataUpdatedAt }) => (data ? [{ data, dataUpdatedAt }] : []))
    .toSorted((a, b) => a.dataUpdatedAt - b.dataUpdatedAt)
    .map(({ data }) => data);
  const tasks = new Map<string, Task>();
  const rows: Record<string, number> = {};
  for (const chunk of loaded) {
    for (const task of chunk.items) {
      const shown = tasks.get(task.id);
      if (!shown || shown.version <= task.version) tasks.set(task.id, task);
    }
    for (const { group, row, task_id: id } of chunk.rows) rows[rowKey(group, id)] = row;
  }
  const latest = loaded.at(-1);
  return {
    known: latest !== undefined,
    tasks: [...tasks.values()],
    rows,
    groups: latest?.groups ?? noGroups,
    undatedTotal: latest?.undated_total ?? 0,
    firstDate: latest?.first_date ?? null,
    lastDate: latest?.last_date ?? null,
    ready: loaded.map(({ chunk }) => chunk),
    cut: loaded.flatMap(({ chunk, next_cursor: cursor }) => (cursor ? [chunk] : [])),
    errors: results.map(({ data, error }) => (data ? null : error)),
    fetching: results.some(({ isFetching }) => isFetching),
  };
}

export type TimelineTasks = Omit<ReturnType<typeof combineChunks>, "errors"> & {
  error: Error | null;
  loadMore: () => void;
  retry: () => void;
};

type Known = {
  name: string;
  first: string | null;
  last: string | null;
  ready: readonly number[];
};

const isSame = (a: Known, b: Known) =>
  a.name === b.name &&
  a.first === b.first &&
  a.last === b.last &&
  a.ready.join() === b.ready.join();

export function useTimelineTasks(scope: TimelineScope, wanted: readonly number[]): TimelineTasks {
  const queryClient = useQueryClient();
  const settled = useDebouncedValue(wanted.join(), SETTLE_MS).split(",").map(Number);
  const chunks = [...new Set([...settled, ...wanted])].toSorted((a, b) => a - b);
  const name = timelineName(scope);
  const [known, setKnown] = useState<Known | null>(null);
  const isEmpty = (chunk: number) =>
    known?.name === name && !known.ready.includes(chunk) && !holdsTasks(known, chunk);
  const { errors, ...result } = useQueries({
    queries: chunks.map((chunk) => ({
      queryKey: timelineKey(scope, chunk),
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        loadChunk(queryClient, scope, chunk, signal),
      enabled: settled.includes(chunk) && !isEmpty(chunk),
    })),
    combine: combineChunks,
  });
  if (result.known) {
    const next = { name, first: result.firstDate, last: result.lastDate, ready: result.ready };
    if (!known || !isSame(known, next)) setKnown(next);
  }
  const refetch = (chunk: number) =>
    void queryClient.refetchQueries({ queryKey: timelineKey(scope, chunk), exact: true });
  return {
    ...result,
    ready: [...result.ready, ...chunks.filter(isEmpty)],
    error: errors.find((error, i) => error && !isEmpty(chunks[i]!)) ?? null,
    loadMore: () => {
      for (const chunk of result.cut) {
        queryClient.setQueryData<TimelineChunk>(
          timelineKey(scope, chunk),
          (data) => data && { ...data, pageLimit: data.pageLimit + TIMELINE_PAGES },
        );
        refetch(chunk);
      }
    },
    retry: () => {
      for (const chunk of settled) if (!result.ready.includes(chunk)) refetch(chunk);
    },
  };
}

export function useUndatedTasks(scope: TimelineScope, enabled: boolean) {
  return useInfiniteQuery({
    queryKey: undatedKey(scope),
    queryFn: ({ pageParam, signal }) =>
      listTasks(
        { ...undatedParams(scope), ...(pageParam ? { cursor: pageParam } : {}) },
        { signal },
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: nextCursorParam,
    enabled,
  });
}
