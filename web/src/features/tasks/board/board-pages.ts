import type { InfiniteData, QueryClient } from "@tanstack/react-query";

import type { Task } from "@/api/generated/model/task";
import type { TaskDetail } from "@/api/generated/model/taskDetail";
import type { TaskList } from "@/api/generated/model/taskList";
import type { Placement } from "@/features/tasks/board/board-model";

export type BoardPages = InfiniteData<TaskList, string | undefined>;

export function withoutTask(data: BoardPages | undefined, id: string): BoardPages | undefined {
  if (!data) return data;
  return {
    ...data,
    pages: data.pages.map((p) => ({ ...p, items: p.items.filter((t) => t.id !== id) })),
  };
}

export function withTaskAt(
  data: BoardPages | undefined,
  task: Task,
  placement: Placement,
): BoardPages | undefined {
  const base = withoutTask(data, task.id);
  if (!base || base.pages.length === 0) return base;
  const anchor = placement.after_id ?? placement.before_id;
  let at = anchor ? base.pages.findIndex((p) => p.items.some((t) => t.id === anchor)) : -1;
  if (at < 0) at = 0;
  const pages = base.pages.map((p, i) => {
    if (i !== at) return p;
    const items = p.items;
    const after = placement.after_id ? items.findIndex((t) => t.id === placement.after_id) : -1;
    const before = placement.before_id ? items.findIndex((t) => t.id === placement.before_id) : -1;
    const index = after >= 0 ? after + 1 : before >= 0 ? before : 0;
    return { ...p, items: [...items.slice(0, index), task, ...items.slice(index)] };
  });
  return { ...base, pages };
}

export function withTaskReplaced(data: BoardPages | undefined, task: Task): BoardPages | undefined {
  if (!data) return data;
  return {
    ...data,
    pages: data.pages.map((p) => ({
      ...p,
      items: p.items.map((t) => (t.id === task.id ? task : t)),
    })),
  };
}

export function findOnPages(data: BoardPages | undefined, id: string): Task | undefined {
  for (const page of data?.pages ?? []) {
    const task = page.items.find((t) => t.id === id);
    if (task) return task;
  }
  return undefined;
}

export function cachedIds(queryClient: QueryClient, key: readonly unknown[]): string[] {
  const data = queryClient.getQueryData<BoardPages>(key);
  return data ? data.pages.flatMap((p) => p.items.map((t) => t.id)) : [];
}

export function asTask(detail: TaskDetail): Task {
  const { reviews: _r, reviewers: _rv, reviewer_source: _s, ...task } = detail;
  return task;
}
