import { useQueries, useQueryClient, type QueryClient } from "@tanstack/react-query";

import { listTasks } from "@/api/generated/endpoints/tasks/tasks";
import type { Task } from "@/api/generated/model/task";
import {
  CHUNK_PAGES,
  chunkKey,
  chunkParams,
  type CalendarChunk,
  type CalendarScope,
} from "@/features/tasks/calendar/calendar-cache";
import { inCalendarOrder } from "@/features/tasks/calendar/calendar-layout";
import { useDebouncedValue } from "@/shared/lib/use-debounced-value";

const SETTLE_MS = 200;
const noTasks: readonly Task[] = [];

async function loadChunk(
  queryClient: QueryClient,
  scope: CalendarScope,
  chunk: number,
  signal: AbortSignal,
): Promise<CalendarChunk> {
  const params = chunkParams(scope, chunk);
  const known = queryClient.getQueryData<CalendarChunk>(chunkKey(scope, chunk));
  const pageLimit = known?.pageLimit ?? CHUNK_PAGES;
  const items = new Map<string, Task>();
  let cursor: string | null = null;
  for (let page = 0; page < pageLimit; page++) {
    const list = await listTasks({ ...params, ...(cursor ? { cursor } : {}) }, { signal });
    for (const task of list.items) items.set(task.id, task);
    cursor = list.next_cursor ?? null;
    if (!cursor) break;
  }
  return { chunk, items: [...items.values()], next_cursor: cursor, pageLimit };
}

type ChunkResult = {
  data: CalendarChunk | undefined;
  error: Error | null;
  isFetching: boolean;
};

function combineChunks(results: ChunkResult[]) {
  const loaded = results.flatMap(({ data }) => (data ? [data] : []));
  const items = new Map<string, Task>();
  for (const { items: tasks } of loaded) {
    for (const task of tasks) {
      const shown = items.get(task.id);
      if (!shown || shown.version < task.version) items.set(task.id, task);
    }
  }
  return {
    tasks: items.size > 0 ? inCalendarOrder([...items.values()]) : (noTasks as Task[]),
    ready: loaded.map(({ chunk }) => chunk),
    cut: loaded.flatMap(({ chunk, next_cursor }) => (next_cursor ? [chunk] : [])),
    error: results.find(({ data, error }) => error && !data)?.error ?? null,
    fetching: results.some(({ isFetching }) => isFetching),
  };
}

export type CalendarTasks = ReturnType<typeof combineChunks> & {
  loadMore: () => void;
  retry: () => void;
};

export function useCalendarTasks(
  scope: CalendarScope,
  wanted: readonly number[],
  drawn: readonly number[],
): CalendarTasks {
  const queryClient = useQueryClient();
  const settled = useDebouncedValue(wanted.join(), SETTLE_MS).split(",").map(Number);
  const chunks = [...new Set([...settled, ...wanted, ...drawn])].toSorted((a, b) => a - b);
  const result = useQueries({
    queries: chunks.map((chunk) => ({
      queryKey: chunkKey(scope, chunk),
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        loadChunk(queryClient, scope, chunk, signal),
      enabled: Boolean(scope.divisionId) && settled.includes(chunk),
    })),
    combine: combineChunks,
  });
  const refetch = (chunk: number) =>
    void queryClient.refetchQueries({ queryKey: chunkKey(scope, chunk), exact: true });
  return {
    ...result,
    loadMore: () => {
      for (const chunk of result.cut) {
        queryClient.setQueryData<CalendarChunk>(
          chunkKey(scope, chunk),
          (data) => data && { ...data, pageLimit: data.pageLimit + CHUNK_PAGES },
        );
        refetch(chunk);
      }
    },
    retry: () => {
      for (const chunk of settled) if (!result.ready.includes(chunk)) refetch(chunk);
    },
  };
}
