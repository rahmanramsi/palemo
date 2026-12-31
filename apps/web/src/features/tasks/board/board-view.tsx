import { Suspense } from "react";

import type { BoardBar, BoardScope } from "@/features/tasks/board/board-model";
import { BoardSkeleton } from "@/features/tasks/board/board-skeleton";
import { ViewTabs, type TaskView } from "@/features/tasks/board/view-tabs";
import type { TaskFilters } from "@/features/tasks/filters/filter-model";
import { lazyWithRetry } from "@/shared/lib/lazy";

const TaskBoard = lazyWithRetry(() => import("@/features/tasks/board/task-board"));

export type { TaskView };

export function preloadTaskBoard() {
  void TaskBoard.preload();
}

export function TaskViewSwitch({ view }: { view: TaskView }) {
  return (
    <ViewTabs
      view={view}
      order={["list", "board"]}
      onBoardIntent={preloadTaskBoard}
      replace
      searchFor={(next) => ({
        view: next === "board" ? "board" : undefined,
        cursor: undefined,
      })}
    />
  );
}

export function TaskBoardView({
  scope,
  label,
  showRejected = false,
  filters,
  bar,
}: {
  scope: BoardScope;
  label: string;
  showRejected?: boolean;
  filters?: TaskFilters | undefined;
  bar: BoardBar;
}) {
  return (
    <Suspense fallback={<BoardSkeleton />}>
      <TaskBoard
        scope={scope}
        label={label}
        showRejected={showRejected}
        filters={filters}
        bar={bar}
      />
    </Suspense>
  );
}
