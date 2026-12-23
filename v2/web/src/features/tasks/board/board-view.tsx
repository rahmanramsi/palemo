import { useLingui } from "@lingui/react/macro";
import { Columns3Icon, Rows3Icon } from "lucide-react";
import { Suspense } from "react";

import { fillHeight } from "@/features/tasks/board/board-fill";
import {
  BOARD_COLUMN_W,
  BOARD_FILL_H,
  type BoardBar,
  type BoardScope,
} from "@/features/tasks/board/board-model";
import type { TaskFilters } from "@/features/tasks/filters/filter-model";
import { SkeletonBlock } from "@/shared/async/skeletons";
import { ViewToggle } from "@/shared/components/view-toggle";
import { lazyWithRetry } from "@/shared/lib/lazy";
import { cn } from "@/shared/lib/utils";

const TaskBoard = lazyWithRetry(() => import("@/features/tasks/board/task-board"));

export type TaskView = "list" | "board";

export function preloadTaskBoard() {
  void TaskBoard.preload();
}

export function TaskViewSwitch({ view }: { view: TaskView }) {
  const { t } = useLingui();
  return (
    <ViewToggle
      label={t`View`}
      value={view}
      options={[
        {
          value: "list",
          label: t`List`,
          icon: Rows3Icon,
          search: (prev) => ({ ...prev, view: undefined, cursor: undefined }),
        },
        {
          value: "board",
          label: t`Board`,
          icon: Columns3Icon,
          search: (prev) => ({ ...prev, view: "board", cursor: undefined }),
          onIntent: preloadTaskBoard,
        },
      ]}
    />
  );
}

export function TaskBoardView({
  scope,
  label,
  showRejected = false,
  filters,
  bar,
  highlight = false,
}: {
  scope: BoardScope;
  label: string;
  showRejected?: boolean;
  filters?: TaskFilters | undefined;
  bar?: BoardBar | undefined;
  highlight?: boolean;
}) {
  return (
    <Suspense
      fallback={
        <div
          ref={fillHeight}
          className={cn("flex gap-3 overflow-hidden pb-2", BOARD_FILL_H)}
          aria-hidden="true"
        >
          {Array.from({ length: 5 }, (_, i) => (
            <SkeletonBlock key={i} className={cn("h-full rounded-xl", BOARD_COLUMN_W)} />
          ))}
        </div>
      }
    >
      <TaskBoard
        scope={scope}
        label={label}
        showRejected={showRejected}
        filters={filters}
        bar={bar}
        highlight={highlight}
      />
    </Suspense>
  );
}
