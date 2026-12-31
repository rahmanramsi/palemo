import { useQueryClient } from "@tanstack/react-query";

import type { Task } from "@/api/generated/model/task";
import {
  cancelTimelineLoads,
  showOnTimelines,
  undatedKey,
  type TimelineScope,
} from "@/features/projects/timeline/timeline-cache";
import { findOnPages, type BoardPages } from "@/features/tasks/board/board-pages";
import { useBarChanges } from "@/features/tasks/calendar/use-bar-changes";

export function useTimelineChanges(scope: TimelineScope) {
  const queryClient = useQueryClient();
  const changes = useBarChanges({
    show: (task) => showOnTimelines(queryClient, task),
    cancelLoads: () => cancelTimelineLoads(queryClient),
    add: (task) => showOnTimelines(queryClient, task, { created: true }),
  });
  return {
    ...changes,
    undated: (taskId: string): Task | undefined =>
      findOnPages(queryClient.getQueryData<BoardPages>(undatedKey(scope)), taskId),
  };
}
