import { useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { ChevronRightIcon } from "lucide-react";
import { memo, useEffect, useEffectEvent, useId, type ReactNode, type RefObject } from "react";

import type { Task } from "@/api/generated/model/task";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { uniqueCards, type BoardLane } from "@/features/tasks/board/board-model";
import { BoardPriority } from "@/features/tasks/board/board-priority";
import { useLane } from "@/features/tasks/board/lane-query";
import { LoadMoreMark, type TaskPaging } from "@/features/tasks/board/load-more-mark";
import type { TaskFilters } from "@/features/tasks/filters/filter-model";
import {
  isSameMineRow,
  mineLineAboveClass,
  mineLineBelowClass,
  mineRowClass,
  mineRowProps,
  ParentName,
  type MineRow,
} from "@/features/tasks/mine/mine-row";
import { RowMenu } from "@/features/tasks/mine/row-menu";
import type { openedFromBoard } from "@/features/tasks/opened-from";
import { EmptyState } from "@/shared/async/empty-state";
import { ErrorState } from "@/shared/async/error-state";
import { SkeletonText } from "@/shared/async/skeletons";
import { DueDate } from "@/shared/display/due-date";
import { PicCell } from "@/shared/display/pic-avatars";
import { TaskNumber } from "@/shared/display/task-number";
import { TaskParent } from "@/shared/display/task-parent";
import { TaskStatusMark } from "@/shared/display/task-status";
import { isPlainClick } from "@/shared/lib/plain-click";
import { cn } from "@/shared/lib/utils";
import { keyAreaOf } from "@/shared/list-reader/dom";

export const taskColumnsClass =
  "@3xl/tasks:grid @3xl/tasks:grid-cols-[minmax(14rem,1fr)_8.5rem_minmax(8rem,14rem)_15rem] @3xl/tasks:items-center @3xl/tasks:gap-x-4";
export const rowSkeletonClass = "h-15 w-full rounded-none";

export const rowLinks = (list: HTMLElement) => [
  ...list.querySelectorAll<HTMLElement>("a[data-task-open]"),
];

function useStepKeys(onStep: (delta: 1 | -1, target: EventTarget | null) => boolean) {
  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented || event.isComposing) return;
    if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    if (keyAreaOf(event.target, document.body) === null) return;
    const key = event.key.toLowerCase();
    const delta =
      key === "j" || key === "arrowdown" ? 1 : key === "k" || key === "arrowup" ? -1 : 0;
    if (delta !== 0 && onStep(delta, event.target)) event.preventDefault();
  });
  useEffect(() => {
    const listen = (event: KeyboardEvent) => onKeyDown(event);
    document.addEventListener("keydown", listen);
    return () => document.removeEventListener("keydown", listen);
  }, []);
}

export function useRowKeys(listRef: RefObject<HTMLElement | null>) {
  useStepKeys((delta, target) => {
    const list = listRef.current;
    if (!list) return false;
    const links = rowLinks(list);
    const row = target instanceof Element ? target.closest("[data-task-row]") : null;
    if (!row && target instanceof Element && target !== document.body && target.id !== "main") {
      return false;
    }
    const at = row ? links.findIndex((link) => row.contains(link)) : -1;
    const next = at < 0 ? links[0] : links[at + delta];
    if (!next) return false;
    next.focus({ preventScroll: true });
    next.closest("[data-task-row]")?.scrollIntoView({ block: "nearest" });
    return true;
  });
}

export type RowState = ReturnType<typeof openedFromBoard>;

type RowProps = {
  task: Task;
  state: RowState;
  onOpen: (taskId: string) => void;
  mine?: MineRow | undefined;
};

const isSameRow = (a: RowProps, b: RowProps) =>
  a.task === b.task &&
  a.state === b.state &&
  a.onOpen === b.onOpen &&
  isSameMineRow(a.mine, b.mine);

export const TaskRow = memo(function TaskRow({ task, state, onOpen, mine }: RowProps) {
  const closed = task.status === "done" || task.status === "rejected";
  const partOf = task.context.type === "kpi" || task.context.type === "project";
  return (
    <li
      data-task-row={task.id}
      {...(mine ? mineRowProps(task, mine.actions) : {})}
      className={cn(
        "relative grid min-h-15 content-center gap-y-1.5 border-b px-3 py-2 text-sm -outline-offset-2 last:border-b-0 has-[a[data-task-open]:active]:bg-muted has-[a[data-task-open]:focus-visible]:bg-muted has-[a[data-task-open]:focus-visible]:outline-2 has-[a[data-task-open]:focus-visible]:outline-ring pointer-fine:hover:bg-muted/60",
        taskColumnsClass,
        mine && mineRowClass,
        mine?.lifted && "opacity-40",
        mine?.line === "above" && mineLineAboveClass,
        mine?.line === "below" && mineLineBelowClass,
      )}
    >
      <div className="grid min-w-0 gap-0.5">
        <Link
          to="/tasks/$taskId"
          params={{ taskId: task.id }}
          state={state}
          title={task.title}
          draggable={mine ? false : undefined}
          aria-keyshortcuts={mine ? "Alt+ArrowUp Alt+ArrowDown" : undefined}
          data-task-open=""
          onClick={(e) => {
            if (isPlainClick(e)) onOpen(task.id);
          }}
          className="line-clamp-2 font-medium outline-none [overflow-wrap:anywhere] after:absolute after:inset-0"
        >
          {task.title}
        </Link>
        <div className="flex min-w-0 items-center gap-2.5">
          <TaskNumber value={task.key} className="shrink-0" />
          <BoardPriority priority={task.priority} />
          {mine && task.parent ? <ParentName parent={task.parent.title} /> : null}
          {partOf ? (
            <TaskParent
              context={task.context}
              compact
              className="relative z-10 min-w-0 text-[0.8125rem] text-muted-foreground pointer-coarse:[&_a]:after:absolute pointer-coarse:[&_a]:after:inset-x-0 pointer-coarse:[&_a]:after:-inset-y-2 [&_a]:relative [&_a]:font-normal"
            />
          ) : null}
        </div>
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 @3xl/tasks:contents">
        <TaskStatusMark status={task.status} showTodo className="justify-self-start" />
        <div className="min-w-0">
          <PicCell people={task.assignees} className="relative z-10" />
        </div>
        <DueDate
          dueDate={task.due_date}
          closed={closed}
          label={false}
          className={task.due_date ? "" : "sr-only"}
        />
      </div>
      {mine ? (
        <RowMenu task={task} group={mine.group} open={mine.menuOpen} actions={mine.actions} />
      ) : null}
    </li>
  );
}, isSameRow);

export function TaskGroup({
  id,
  label,
  count,
  late = false,
  closed,
  onClosedChange,
  over,
  children,
}: {
  id: string;
  label: string;
  count: string | null;
  late?: boolean;
  closed: boolean;
  onClosedChange: (closed: boolean) => void;
  over?: boolean | undefined;
  children: ReactNode;
}) {
  const headingId = useId();
  return (
    <Collapsible
      open={!closed}
      onOpenChange={(open) => onClosedChange(!open)}
      render={
        <section
          aria-labelledby={headingId}
          data-task-group={id}
          {...(over === undefined
            ? {}
            : { "data-mine-group": id, ...(closed ? { "data-folded": "" } : {}) })}
        />
      }
    >
      <h2>
        <CollapsibleTrigger
          className={cn(
            "group/fold flex min-h-9 w-full items-center gap-1.5 rounded-lg px-3 text-start text-[0.8125rem] font-semibold text-muted-foreground tabular-nums focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring active:bg-muted pointer-coarse:min-h-11 pointer-fine:hover:bg-muted",
            over && "bg-mark/20 pointer-fine:hover:bg-mark/20",
          )}
        >
          <ChevronRightIcon
            aria-hidden="true"
            className="-ms-0.5 size-3.5 shrink-0 group-aria-expanded/fold:rotate-90 rtl:-scale-x-100"
          />
          <span id={headingId} className={cn(late && "text-status-late")}>
            {label}
          </span>
          {count === null ? null : <span className="font-medium">{count}</span>}
        </CollapsibleTrigger>
      </h2>
      <CollapsibleContent>
        {children === null ? (
          <div className="h-1" />
        ) : (
          <div className="mt-1 mb-3 overflow-hidden rounded-lg border bg-card">{children}</div>
        )}
      </CollapsibleContent>
    </Collapsible>
  );
}

export function TaskRows({
  tasks,
  paging,
  state,
  onOpen,
  mineOf,
}: {
  tasks: readonly Task[];
  paging?: TaskPaging | undefined;
  state: RowState;
  onOpen: (taskId: string) => void;
  mineOf?: ((task: Task, index: number) => MineRow) | undefined;
}) {
  return (
    <>
      <ul>
        {tasks.map((task, index) => {
          const mine = mineOf?.(task, index);
          return (
            <TaskRow
              key={task.id}
              task={task}
              state={state}
              onOpen={onOpen}
              {...(mine ? { mine } : {})}
            />
          );
        })}
      </ul>
      {paging ? (
        <LoadMoreMark paging={paging} count={tasks.length} skeletonClassName={rowSkeletonClass} />
      ) : null}
    </>
  );
}

export function RowSkeletons({ count }: { count: number }) {
  return (
    <div aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <div
          key={i}
          data-row-skeleton=""
          className={cn(
            "grid min-h-15 content-center gap-y-1.5 border-b px-3 py-2 text-sm last:border-b-0",
            taskColumnsClass,
          )}
        >
          <div className="grid gap-0.5">
            <SkeletonText width="60%" />
            <SkeletonText width="35%" />
          </div>
          <SkeletonText width="5rem" />
          <SkeletonText width="7rem" className="@max-3xl/tasks:hidden" />
          <SkeletonText width="6rem" className="@max-3xl/tasks:hidden" />
        </div>
      ))}
    </div>
  );
}

export function ClosedGroup({
  divisionId,
  lane,
  label,
  filters,
  closed,
  onClosedChange,
  state,
  onOpen,
}: {
  divisionId: string;
  lane: BoardLane;
  label: string;
  filters: TaskFilters;
  closed: boolean;
  onClosedChange: (closed: boolean) => void;
  state: RowState;
  onOpen: (taskId: string) => void;
}) {
  const { t } = useLingui();
  const query = useLane({ division_id: divisionId }, lane, filters, !closed);
  const tasks = uniqueCards(query.data ? query.data.pages.flatMap((page) => page.items) : []);
  let rows = <TaskRows tasks={tasks} paging={query} state={state} onOpen={onOpen} />;
  if (query.isPending) rows = <RowSkeletons count={2} />;
  else if (query.error && tasks.length === 0)
    rows = <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  else if (tasks.length === 0)
    rows = <EmptyState compact title={t`No tasks`} className="min-h-15 px-3" />;
  return (
    <TaskGroup
      id={lane.key}
      label={label}
      count={query.data ? `${tasks.length}${query.hasNextPage ? "+" : ""}` : null}
      closed={closed}
      onClosedChange={onClosedChange}
    >
      {rows}
    </TaskGroup>
  );
}
