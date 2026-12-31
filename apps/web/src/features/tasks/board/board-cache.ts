import { hashKey, type QueryClient } from "@tanstack/react-query";

import { getListTasksQueryKey } from "@/api/generated/endpoints/tasks/tasks";
import type { ListTasksParams } from "@/api/generated/model/listTasksParams";
import type { Task } from "@/api/generated/model/task";
import type { TaskDetail } from "@/api/generated/model/taskDetail";
import { BOARD_SUFFIX } from "@/features/tasks/board/board-model";
import {
  asTask,
  findOnPages,
  withoutTask,
  withTaskAt,
  withTaskReplaced,
  type BoardPages,
} from "@/features/tasks/board/board-pages";

type Lane = { key: readonly unknown[]; params: ListTasksParams; data: BoardPages };

function cachedLanes(queryClient: QueryClient): Lane[] {
  return queryClient
    .getQueriesData<BoardPages>({
      queryKey: getListTasksQueryKey(),
      predicate: ({ queryKey }) => queryKey.at(-1) === BOARD_SUFFIX,
    })
    .flatMap(([key, data]) => (data ? [{ key, params: key[1] as ListTasksParams, data }] : []));
}

function boardOf(params: ListTasksParams): string {
  const { status: _s, board_column_id: _c, archived: _a, open: _o, ...board } = params;
  return hashKey([board]);
}

function belongs(params: ListTasksParams, task: Task): boolean {
  const inLane = params.board_column_id
    ? params.board_column_id === task.board_column_id
    : params.status?.includes(task.status) === true;
  return (
    inLane &&
    !(params.archived === false && task.archived_at) &&
    (!params.division_id || params.division_id === task.division_id) &&
    (!params.project_id || params.project_id === task.project_id) &&
    (!params.assignee_id || task.assignees.some((a) => a.id === params.assignee_id))
  );
}

function sameCard(shown: Task, task: Task): boolean {
  return (Object.keys(shown) as (keyof Task)[]).every(
    (field) => JSON.stringify(shown[field]) === JSON.stringify(task[field]),
  );
}

function write(queryClient: QueryClient, key: readonly unknown[], data: unknown) {
  queryClient.setQueryData(key, data);
  void queryClient.invalidateQueries({ queryKey: key, exact: true, refetchType: "none" });
}

export function showOnBoards(queryClient: QueryClient, detail: TaskDetail): void {
  const task = asTask(detail);
  const lanes = cachedLanes(queryClient);
  for (const { key, params, data } of lanes) {
    const shown = findOnPages(data, task.id);
    if (!shown) continue;
    if (belongs(params, task)) {
      if (!sameCard(shown, task)) write(queryClient, key, withTaskReplaced(data, task));
      continue;
    }
    write(queryClient, key, withoutTask(data, task.id));
    const target = lanes.find(
      (lane) => boardOf(lane.params) === boardOf(params) && belongs(lane.params, task),
    );
    if (target && !findOnPages(target.data, task.id)) {
      write(queryClient, target.key, withTaskAt(target.data, task, {}));
    }
  }
}

type CachedList = { items?: readonly Task[]; pages?: unknown };

export function removeFromTaskLists(queryClient: QueryClient, taskId: string): void {
  const others = (tasks: readonly Task[]) => tasks.filter((task) => task.id !== taskId);
  const lists = queryClient.getQueriesData<CachedList>({ queryKey: getListTasksQueryKey() });
  for (const [key, data] of lists) {
    if (Array.isArray(data?.pages)) {
      const paged = data as BoardPages;
      if (findOnPages(paged, taskId)) write(queryClient, key, withoutTask(paged, taskId));
    } else if (data?.items?.some((task) => task.id === taskId)) {
      write(queryClient, key, { ...data, items: others(data.items) });
    }
  }
}
