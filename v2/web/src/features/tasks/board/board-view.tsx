import { useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { Columns3Icon, EyeIcon, EyeOffIcon, Rows3Icon } from "lucide-react";
import { Suspense, useId } from "react";

import type { BoardScope } from "@/features/tasks/board/board-model";
import { SkeletonBlock } from "@/shared/async/skeletons";
import { lazyWithRetry } from "@/shared/lib/lazy";
import { cn } from "@/shared/lib/utils";

const TaskBoard = lazyWithRetry(() => import("@/features/tasks/board/task-board"));

export type TaskView = "list" | "board";

export function preloadTaskBoard() {
  void TaskBoard.preload();
}

export function TaskViewSwitch({ view }: { view: TaskView }) {
  const { t } = useLingui();
  const labelId = useId();
  const item = (active: boolean) =>
    cn(
      "inline-flex h-9 items-center gap-1.5 rounded-md px-3 text-sm font-medium pointer-coarse:h-11",
      active
        ? "bg-background text-foreground shadow-sm"
        : "text-muted-foreground hover:text-foreground",
    );
  return (
    <div className="grid gap-1.5">
      <span id={labelId} className="text-sm font-medium">
        {t`View`}
      </span>
      <div
        role="group"
        aria-labelledby={labelId}
        className="inline-flex w-fit gap-1 rounded-lg bg-muted p-1"
        data-task-view-switch=""
      >
        <Link
          to="."
          search={(prev: Record<string, unknown>) => ({
            ...prev,
            view: undefined,
            cursor: undefined,
          })}
          aria-current={view === "list" ? "true" : undefined}
          className={item(view === "list")}
          resetScroll={false}
          replace
        >
          <Rows3Icon aria-hidden="true" className="size-4" />
          {t`List`}
        </Link>
        <Link
          to="."
          search={(prev: Record<string, unknown>) => ({
            ...prev,
            view: "board" as const,
            cursor: undefined,
          })}
          aria-current={view === "board" ? "true" : undefined}
          className={item(view === "board")}
          resetScroll={false}
          replace
          onPointerEnter={preloadTaskBoard}
          onFocus={preloadTaskBoard}
        >
          <Columns3Icon aria-hidden="true" className="size-4" />
          {t`Board`}
        </Link>
      </div>
    </div>
  );
}

export function TaskBoardView({
  scope,
  label,
  showRejected = false,
}: {
  scope: BoardScope;
  label: string;
  showRejected?: boolean;
}) {
  return (
    <Suspense
      fallback={
        <div className="flex gap-3 overflow-hidden" aria-hidden="true">
          {Array.from({ length: 5 }, (_, i) => (
            <SkeletonBlock
              key={i}
              className="h-64 w-[min(85vw,18rem)] shrink-0 rounded-xl md:w-auto md:min-w-40 md:flex-1"
            />
          ))}
        </div>
      }
    >
      <TaskBoard scope={scope} label={label} showRejected={showRejected} />
    </Suspense>
  );
}

export function RejectedToggle({ shown }: { shown: boolean }) {
  const { t } = useLingui();
  return (
    <Link
      to="."
      search={(prev: Record<string, unknown>) => ({
        ...prev,
        rejected: shown ? undefined : ("show" as const),
      })}
      resetScroll={false}
      replace
      aria-pressed={shown}
      className={cn(
        "inline-flex h-9 items-center gap-1.5 rounded-md border px-3 text-sm font-medium pointer-coarse:h-11",
        shown ? "bg-accent text-accent-foreground" : "text-muted-foreground hover:text-foreground",
      )}
      data-board-rejected=""
    >
      {shown ? (
        <EyeOffIcon aria-hidden="true" className="size-4" />
      ) : (
        <EyeIcon aria-hidden="true" className="size-4" />
      )}
      {t`Rejected`}
    </Link>
  );
}
