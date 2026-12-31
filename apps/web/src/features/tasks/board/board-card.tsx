import { Link } from "@tanstack/react-router";
import { memo } from "react";

import type { Task } from "@/api/generated/model/task";
import { BoardDue } from "@/features/tasks/board/board-due";
import { isArrowKey, nextCardLink } from "@/features/tasks/board/board-keys";
import { canReorder, type BoardLane } from "@/features/tasks/board/board-model";
import { BoardPriority } from "@/features/tasks/board/board-priority";
import { CardMenu } from "@/features/tasks/board/card-menu";
import {
  cardTitleCellClass,
  CardTick,
  tickedTitleClass,
  TickMark,
} from "@/features/tasks/board/card-tick";
import { finishActionOf, type FinishAction } from "@/features/tasks/calendar/use-bar-changes";
import type { openedFromBoard } from "@/features/tasks/opened-from";
import { PicAvatars } from "@/shared/display/pic-avatars";
import { TaskNumber } from "@/shared/display/task-number";
import { TaskParent } from "@/shared/display/task-parent";
import { enterAfterMove } from "@/shared/lib/motion";
import { isPlainClick } from "@/shared/lib/plain-click";
import { cn } from "@/shared/lib/utils";

export type CardActions = {
  cardState: ReturnType<typeof openedFromBoard>;
  onOpen: (taskId: string) => void;
  onGrab: (event: PointerEvent, card: HTMLElement) => void;
  takeSwallowedClick: () => boolean;
  onPick: (task: Task, from: BoardLane, to: BoardLane) => void;
  onFinish: (task: Task, from: BoardLane, action: FinishAction) => void;
  viewerId: string | undefined;
};

const cardClass = "relative grid min-w-0 gap-1.5 rounded-lg bg-raised px-3 pt-2 pb-2.5 text-sm";

function CardTop({ task }: { task: Task }) {
  return (
    <div className="flex min-h-5 min-w-0 items-center gap-2 pe-7 pointer-coarse:pe-9">
      <TaskNumber value={task.key} />
      <BoardPriority priority={task.priority} />
    </div>
  );
}

function CardFacts({ task, showProject }: { task: Task; showProject: boolean }) {
  const closed = task.status === "done" || task.status === "rejected";
  const partOf = task.context.type === "kpi" || (showProject && task.context.type === "project");
  return (
    <>
      {partOf ? (
        <TaskParent
          context={task.context}
          compact
          className="relative z-10 w-fit max-w-full text-[0.8125rem] text-muted-foreground pointer-coarse:[&_a]:after:absolute pointer-coarse:[&_a]:after:inset-x-0 pointer-coarse:[&_a]:after:-inset-y-2 [&_a]:relative [&_a]:font-normal"
        />
      ) : null}
      {task.due_date || task.assignees.length > 0 ? (
        <div className="flex min-h-6 flex-wrap items-center justify-between gap-x-2 gap-y-1">
          <BoardDue dueDate={task.due_date} closed={closed} />
          <PicAvatars people={task.assignees} className="relative z-10 ms-auto" />
        </div>
      ) : null}
    </>
  );
}

const titleClass = cn(
  cardTitleCellClass,
  "line-clamp-3 min-w-0 font-medium [overflow-wrap:anywhere]",
);

export function CardGhost({
  task,
  showProject,
  viewerId,
}: {
  task: Task;
  showProject: boolean;
  viewerId: string | undefined;
}) {
  const ticked = finishActionOf(task, viewerId) !== null;
  return (
    <div className={cn(cardClass, "shadow-lg ring-1 ring-foreground/10")}>
      <CardTop task={task} />
      <p className={cn(titleClass, ticked && tickedTitleClass)}>{task.title}</p>
      {ticked ? <TickMark /> : null}
      <CardFacts task={task} showProject={showProject} />
    </div>
  );
}

export const BoardCard = memo(function BoardCard({
  task,
  lane,
  targets,
  showProject,
  busy,
  moved,
  lifted,
  actions,
}: {
  task: Task;
  lane: BoardLane;
  targets: readonly BoardLane[];
  showProject: boolean;
  busy: boolean;
  moved: boolean;
  lifted: boolean;
  actions: CardActions;
}) {
  const title = task.title;
  const Title = showProject ? "h3" : "h4";
  const movable = canReorder(task) || task.status === "review";
  const finish = finishActionOf(task, actions.viewerId);
  return (
    <li
      className={cn(
        "grid min-w-0",
        lifted && "pointer-events-none absolute top-0 left-0 size-px overflow-hidden opacity-0",
      )}
      {...(lifted ? { "data-board-still": "" } : {})}
    >
      <article
        aria-busy={busy || undefined}
        data-board-card={task.id}
        data-board-lane={lane.key}
        onPointerDown={(e) => {
          if (busy || !movable) return;
          if (
            !(e.target instanceof Element) ||
            e.target.closest("[data-board-card-menu], [data-board-card-tick]")
          )
            return;
          if (!e.currentTarget.contains(e.target)) return;
          actions.onGrab(e.nativeEvent, e.currentTarget);
        }}
        onClickCapture={(e) => {
          if (e.detail === 0 || !actions.takeSwallowedClick()) return;
          e.preventDefault();
          e.stopPropagation();
        }}
        onDragStart={(e) => e.preventDefault()}
        onContextMenu={(e) => {
          if (movable && window.matchMedia("(pointer: coarse)").matches) e.preventDefault();
        }}
        className={cn(
          cardClass,
          "ring-ring transition-[opacity,scale] duration-150 ease-(--ease-out) select-none [-webkit-touch-callout:none] has-[a[data-board-open]:active]:bg-muted has-[a[data-board-open]:focus-visible]:ring-2 pointer-fine:hover:not-has-[a[data-board-open]:focus-visible]:ring-1 pointer-fine:hover:not-has-[a[data-board-open]:focus-visible]:ring-input",
          moved && enterAfterMove,
          busy && "opacity-60",
        )}
      >
        <CardTop task={task} />
        <Title className={cn(titleClass, finish && tickedTitleClass)} title={title}>
          <Link
            to="/tasks/$taskId"
            params={{ taskId: task.id }}
            draggable={false}
            state={actions.cardState}
            data-board-open=""
            onClick={(e) => {
              if (isPlainClick(e)) actions.onOpen(task.id);
            }}
            onKeyDown={(e) => {
              if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || !isArrowKey(e.key)) return;
              e.preventDefault();
              nextCardLink(e.key, e.currentTarget)?.focus();
            }}
            className="outline-none after:absolute after:inset-0 after:rounded-lg"
          >
            {title}
          </Link>
        </Title>
        {finish ? (
          <CardTick
            task={task}
            action={finish}
            busy={busy}
            onFinish={() => actions.onFinish(task, lane, finish)}
          />
        ) : null}
        <CardFacts task={task} showProject={showProject} />
        <CardMenu
          task={task}
          lane={lane}
          targets={targets}
          disabled={busy || !movable}
          onPick={(to) => actions.onPick(task, lane, to)}
        />
      </article>
    </li>
  );
});
