import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";

import { listMyAssignedTasks } from "@/api/generated/endpoints/me/me";
import type { ListMyAssignedTasksParams } from "@/api/generated/model/listMyAssignedTasksParams";
import type { MyTaskGroup } from "@/api/generated/model/myTaskGroup";
import type { MyTaskGroupName } from "@/api/generated/model/myTaskGroupName";
import { BOARD_KEPT_MS } from "@/features/tasks/board/board-model";
import type { TaskPaging } from "@/features/tasks/board/load-more-mark";
import type { TaskFilters } from "@/features/tasks/filters/filter-model";
import {
  groupOfTask,
  mineKey,
  mineParams,
  stepNeedsMore,
  withKeptRows,
  withNextPage,
  type MineTasks,
} from "@/features/tasks/mine/mine-model";
import { changedTasks } from "@/shared/lib/changed-tasks";

const CATCH_UP_SIZE = 100;

async function loadedUpTo(
  first: MyTaskGroup,
  count: number,
  params: ListMyAssignedTasksParams,
  signal: AbortSignal,
): Promise<MyTaskGroup> {
  let group = first;
  while (group.next_cursor && group.items.length < count) {
    const { groups } = await listMyAssignedTasks(
      { ...params, group: group.group, cursor: group.next_cursor, limit: CATCH_UP_SIZE },
      { signal },
    );
    const next = groups[0];
    if (!next) break;
    group = { ...next, items: [...group.items, ...next.items] };
  }
  return group;
}

export function useMineTasks(divisionId: string, filters: TaskFilters) {
  const queryClient = useQueryClient();
  const params = mineParams(divisionId, filters);
  const key = mineKey(params);
  const [loading, setLoading] = useState<Readonly<Record<string, "loading" | "failed">>>({});
  const unsettled = useRef<ReadonlySet<string> | "all" | null>(null);
  const query = useQuery({
    queryKey: key,
    queryFn: async ({ signal }): Promise<MineTasks> => {
      const reason = params.due ? null : changedTasks();
      const owed = unsettled.current;
      const changed = reason && owed !== "all" ? new Set([...(owed ?? []), ...reason]) : null;
      unsettled.current = changed ?? "all";
      const { groups } = await listMyAssignedTasks(params, { signal });
      const shown = queryClient.getQueryData<MineTasks>(key);
      const pages = await Promise.all(
        groups.map((first) => {
          const before = shown?.pages.find((page) => page.group === first.group);
          return (
            withKeptRows(first, before, changed) ??
            loadedUpTo(first, before?.items.length ?? 0, params, signal)
          );
        }),
      );
      signal.throwIfAborted();
      unsettled.current = null;
      return { pages };
    },
    gcTime: BOARD_KEPT_MS,
    refetchOnWindowFocus: true,
  });

  const loadMore = async (group: MyTaskGroupName, cursor: string) => {
    const mark = (state: "loading" | "failed" | null) =>
      setLoading(({ [cursor]: _done, ...rest }) => (state ? { ...rest, [cursor]: state } : rest));
    mark("loading");
    try {
      const { groups } = await listMyAssignedTasks({ ...params, group, cursor });
      const next = groups[0];
      if (next)
        queryClient.setQueryData<MineTasks>(key, (data) => withNextPage(data, cursor, next));
      mark(null);
    } catch {
      mark("failed");
    }
  };

  const loadAfter = async (taskId: string): Promise<MineTasks | undefined> => {
    for (;;) {
      const data = queryClient.getQueryData<MineTasks>(key);
      if (!data) return undefined;
      const page = groupOfTask(data, taskId);
      if (!page?.next_cursor || !stepNeedsMore(data, taskId, 1)) return data;
      await loadMore(page.group, page.next_cursor);
      const after = queryClient.getQueryData<MineTasks>(key);
      if (after && groupOfTask(after, taskId)?.next_cursor === page.next_cursor) return undefined;
    }
  };

  const pagingOf = ({ group, next_cursor: cursor }: MyTaskGroup): TaskPaging => ({
    hasNextPage: cursor !== null,
    isFetchingNextPage: cursor !== null && loading[cursor] === "loading",
    isFetchNextPageError: cursor !== null && loading[cursor] === "failed",
    fetchNextPage: () => (cursor ? loadMore(group, cursor) : undefined),
  });

  return { query, key, pagingOf, loadAfter };
}
