import type { QueryClient } from "@tanstack/react-query";

import { getListTasksQueryKey } from "@/api/generated/endpoints/tasks/tasks";
import type { Task } from "@/api/generated/model/task";
import type { TaskList } from "@/api/generated/model/taskList";
import type { BoardPages } from "@/features/tasks/board/board-pages";

export type KnownTask = Pick<Task, "key" | "title">;

export function findKnownTask(queryClient: QueryClient, idOrKey: string): KnownTask | undefined {
  const wanted = idOrKey.toLowerCase();
  const lists = queryClient.getQueriesData<TaskList | BoardPages>({
    queryKey: getListTasksQueryKey(),
  });
  for (const [, data] of lists) {
    if (!data) continue;
    for (const { items } of "pages" in data ? data.pages : [data]) {
      const task = items.find((t) => t.id === wanted || t.key.toLowerCase() === wanted);
      if (task) return task;
    }
  }
  return undefined;
}
