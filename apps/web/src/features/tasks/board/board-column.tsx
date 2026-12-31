import { useLingui } from "@lingui/react/macro";
import { PlusIcon } from "lucide-react";
import { Fragment, memo, useRef, useState } from "react";

import type { Task } from "@/api/generated/model/task";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { BoardCard, type CardActions } from "@/features/tasks/board/board-card";
import {
  BOARD_COLUMN_W,
  laneCountText,
  uniqueCards,
  withSessionCards,
  type BoardLane,
  type BoardScope,
} from "@/features/tasks/board/board-model";
import {
  boardCardSkeletonClass,
  boardColumnClass,
  CardSkeletons,
} from "@/features/tasks/board/board-skeleton";
import { useLane } from "@/features/tasks/board/lane-query";
import { LoadMoreMark } from "@/features/tasks/board/load-more-mark";
import { QuickAdd } from "@/features/tasks/board/quick-add";
import { useFlip } from "@/features/tasks/board/use-flip";
import type { TaskFilters } from "@/features/tasks/filters/filter-model";
import { ErrorState } from "@/shared/async/error-state";
import { TaskStatusIcon } from "@/shared/display/task-status";
import { cn } from "@/shared/lib/utils";

const noTasks: Task[] = [];

function DropGap({ height }: { height: number }) {
  return (
    <li
      aria-hidden="true"
      className="rounded-lg bg-foreground/10"
      style={{ height }}
      data-board-drop=""
      data-board-still=""
    />
  );
}

export const BoardColumn = memo(function BoardColumn({
  scope,
  lane,
  targets,
  name,
  filters,
  added = noTasks,
  canAdd,
  showProject,
  liftedId,
  dropIndex,
  dropHeight,
  busy,
  moved,
  actions,
  onCreate,
}: {
  scope: BoardScope;
  lane: BoardLane;
  targets: readonly BoardLane[];
  name: string;
  filters: TaskFilters;
  added?: Task[] | undefined;
  canAdd: boolean;
  showProject: boolean;
  liftedId: string | null;
  dropIndex: number | null;
  dropHeight: number;
  busy: readonly string[];
  moved: string | null;
  actions: CardActions;
  onCreate: (lane: BoardLane, title: string) => Promise<boolean>;
}) {
  const { t } = useLingui();
  const [adding, setAdding] = useState(false);
  const query = useLane(scope, lane, filters);
  const loaded = query.data ? query.data.pages.flatMap((p) => p.items) : noTasks;
  const tasks = withSessionCards(uniqueCards(loaded), added);
  const resting = tasks.filter((task) => task.id !== liftedId);
  const Heading = showProject ? "h2" : "h3";
  const headingId = `board-${lane.key}`;
  const over = dropIndex !== null;
  const empty = query.isSuccess && tasks.length === 0 && !query.hasNextPage && !over && !adding;
  const listRef = useRef<HTMLUListElement>(null);
  const addRef = useRef<HTMLButtonElement>(null);
  useFlip(listRef, `${dropIndex ?? ""}|${tasks.map((task) => task.id).join()}`);
  const gapBefore = (task: Task) =>
    over && task.id !== liftedId && resting[dropIndex]?.id === task.id;
  return (
    <li
      className={cn(
        "flex snap-center flex-col",
        boardColumnClass,
        BOARD_COLUMN_W,
        over && "outline-2 -outline-offset-2 outline-ring",
      )}
      data-board-column={lane.key}
      data-board-status={lane.status}
      data-board-empty={empty || undefined}
    >
      <div className="flex h-10 shrink-0 items-center gap-2 ps-3 pe-1.5 pointer-coarse:h-11 pointer-coarse:pe-0">
        <Heading id={headingId} className="flex min-w-0 items-center gap-2 text-sm font-semibold">
          <TaskStatusIcon status={lane.status} />
          <span className="min-w-0 truncate" title={name}>
            {name}
          </span>
          {query.data ? (
            <span className="font-medium text-muted-foreground tabular-nums">
              {laneCountText(tasks.length, query.data.pages.length, query.hasNextPage)}
            </span>
          ) : null}
        </Heading>
        {canAdd ? (
          <Button
            ref={addRef}
            type="button"
            variant="ghost"
            size="icon"
            className={cn(
              "ms-auto size-7 shrink-0 text-muted-foreground pointer-coarse:size-11",
              adding && "invisible",
            )}
            aria-label={t`Add card to ${name}`}
            disabled={!query.isSuccess}
            onClick={() => setAdding(true)}
            data-board-add={lane.key}
          >
            <PlusIcon aria-hidden="true" />
          </Button>
        ) : null}
      </div>
      <ScrollArea
        className="flex-1"
        viewportProps={{ className: "overscroll-y-contain px-2 pt-0.5 pb-2" }}
        contentClassName="flex flex-col gap-1.5 *:shrink-0"
      >
        {query.isPending ? (
          <CardSkeletons />
        ) : query.error && tasks.length === 0 ? (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        ) : empty ? null : (
          <ul
            ref={listRef}
            aria-labelledby={headingId}
            className="relative grid grid-cols-[minmax(0,1fr)] content-start gap-1.5"
          >
            {tasks.map((task) => (
              <Fragment key={task.id}>
                {gapBefore(task) ? <DropGap height={dropHeight} /> : null}
                <BoardCard
                  task={task}
                  lane={lane}
                  targets={targets}
                  showProject={showProject}
                  busy={busy.includes(task.id)}
                  moved={moved === task.id}
                  lifted={liftedId === task.id}
                  actions={actions}
                />
              </Fragment>
            ))}
            {over && dropIndex >= resting.length ? <DropGap height={dropHeight} /> : null}
          </ul>
        )}
        {adding ? null : (
          <LoadMoreMark
            paging={query}
            count={tasks.length}
            skeletonClassName={boardCardSkeletonClass}
          />
        )}
        {canAdd && adding ? (
          <QuickAdd
            name={name}
            onCreate={(title) => onCreate(lane, title)}
            onClose={() => {
              setAdding(false);
              requestAnimationFrame(() => addRef.current?.focus({ preventScroll: true }));
            }}
          />
        ) : null}
      </ScrollArea>
    </li>
  );
});
