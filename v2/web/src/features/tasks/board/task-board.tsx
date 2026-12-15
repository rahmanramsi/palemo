import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import {
  useInfiniteQuery,
  useQueryClient,
  type InfiniteData,
  type QueryClient,
} from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { EllipsisIcon, Loader2Icon } from "lucide-react";
import { Suspense, useState, type DragEvent } from "react";

import { ifMatch } from "@/api/client";
import { getListTasksQueryKey, listTasks, updateTask } from "@/api/generated/endpoints/tasks/tasks";
import type { ListTasksParams } from "@/api/generated/model/listTasksParams";
import type { Task } from "@/api/generated/model/task";
import type { TaskDetail } from "@/api/generated/model/taskDetail";
import type { TaskList } from "@/api/generated/model/taskList";
import type { TaskStatus } from "@/api/generated/model/taskStatus";
import { problemMessage } from "@/api/problem-messages";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "@/components/ui/toast-manager";
import { BoardDue } from "@/features/tasks/board/board-due";
import {
  BOARD_PAGE_SIZE,
  boardColumns,
  boardColumnsWithRejected,
  planMove,
  type BoardScope,
  type RefuseReason,
} from "@/features/tasks/board/board-model";
import { fetchLatestTask, storeTask } from "@/features/tasks/queries";
import { ErrorState } from "@/shared/async/error-state";
import { SkeletonBlock } from "@/shared/async/skeletons";
import { nextCursorParam } from "@/shared/data-table/load-more";
import { PicAvatars } from "@/shared/display/pic-avatars";
import { TaskParent } from "@/shared/display/task-parent";
import { taskStatusLabels } from "@/shared/display/task-status";
import { lazyWithRetry } from "@/shared/lib/lazy";
import { invalidateAfterTaskChange } from "@/shared/lib/task-cache";
import { cn } from "@/shared/lib/utils";

const SubmitReviewDialog = lazyWithRetry(
  () => import("@/features/reviews/components/submit-review-dialog"),
);
const BoardDecisionDialog = lazyWithRetry(
  () => import("@/features/tasks/board/board-decision-dialog"),
);

const BOARD_SUFFIX = "board";
const DRAG_TYPE = "application/x-palemo-task";

const refuseMessages: Record<RefuseReason, MessageDescriptor> = {
  closed: msg`Done and rejected tasks stay where they are.`,
  in_review: msg`This task is in review. Only a reviewer’s decision moves it.`,
  no_status_permission: msg`You can’t change the status of this task.`,
  no_submit_permission: msg`Only a PIC of this task or its supervisor can submit it for review.`,
  needs_review: msg`Submit the task for review first. Done and Needs revision follow a reviewer’s decision.`,
  not_allowed: msg`This task can’t move there.`,
};

type Page = InfiniteData<TaskList, string | undefined>;

function columnParams(scope: BoardScope, status: TaskStatus): ListTasksParams {
  return { ...scope, status, limit: BOARD_PAGE_SIZE };
}

function columnKey(scope: BoardScope, status: TaskStatus) {
  return [...getListTasksQueryKey(columnParams(scope, status)), BOARD_SUFFIX] as const;
}

function useColumn(scope: BoardScope, status: TaskStatus) {
  const params = columnParams(scope, status);
  return useInfiniteQuery({
    queryKey: columnKey(scope, status),
    queryFn: ({ pageParam, signal }) =>
      listTasks({ ...params, ...(pageParam ? { cursor: pageParam } : {}) }, { signal }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: nextCursorParam,
  });
}

function withoutTask(data: Page | undefined, id: string): Page | undefined {
  if (!data) return data;
  return {
    ...data,
    pages: data.pages.map((p) => ({ ...p, items: p.items.filter((t) => t.id !== id) })),
  };
}

function withTaskFirst(data: Page | undefined, task: Task): Page | undefined {
  if (!data || data.pages.length === 0) return data;
  const [first, ...rest] = data.pages;
  if (!first) return data;
  return {
    ...data,
    pages: [{ ...first, items: [task, ...first.items.filter((t) => t.id !== task.id)] }, ...rest],
  };
}

function moveInCache(
  queryClient: QueryClient,
  scope: BoardScope,
  task: Task,
  to: TaskStatus,
): () => void {
  const fromKey = columnKey(scope, task.status);
  const toKey = columnKey(scope, to);
  const fromBefore = queryClient.getQueryData<Page>(fromKey);
  const toBefore = queryClient.getQueryData<Page>(toKey);
  queryClient.setQueryData<Page>(fromKey, (d) => withoutTask(d, task.id));
  queryClient.setQueryData<Page>(toKey, (d) => withTaskFirst(d, { ...task, status: to }));
  return () => {
    queryClient.setQueryData(fromKey, fromBefore);
    queryClient.setQueryData(toKey, toBefore);
  };
}

type Pending =
  | { kind: "submit"; task: TaskDetail }
  | {
      kind: "decide";
      task: TaskDetail;
      reviewId: string;
      decision: "approve" | "request_revision" | "reject";
    };

export default function TaskBoard({
  scope,
  showRejected = false,
  label,
}: {
  scope: BoardScope;
  showRejected?: boolean;
  label: string;
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const queryClient = useQueryClient();
  const [dragging, setDragging] = useState<Task | null>(null);
  const [over, setOver] = useState<TaskStatus | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const columns = showRejected ? boardColumnsWithRejected : boardColumns;
  const showProject = scope.project_id === undefined;

  const refuse = (reason: RefuseReason) =>
    toast.add({ type: "error", title: i18n._(refuseMessages[reason]) });

  const fail = (e: unknown) => toast.add({ type: "error", title: i18n._(problemMessage(e)) });

  const loadDetail = (task: Task) => fetchLatestTask(queryClient, task.id);

  const move = async (task: Task, to: TaskStatus) => {
    const plan = planMove(task, to);
    if (plan.kind === "none") return;
    if (plan.kind === "refuse") return refuse(plan.reason);
    if (plan.kind === "status") {
      const statusName = i18n._(taskStatusLabels[plan.status]);
      const movedTextBuiltOutsideTryForReactCompiler = t`Moved to ${statusName}`;
      const rollback = moveInCache(queryClient, scope, task, to);
      setBusy(task.id);
      try {
        const updated = await updateTask(
          task.id,
          { status: plan.status },
          { "If-Match": ifMatch(task.version) },
        );
        storeTask(queryClient, updated);
        toast.add({ type: "success", title: movedTextBuiltOutsideTryForReactCompiler });
      } catch (e) {
        rollback();
        fail(e);
      } finally {
        setBusy(null);
        void invalidateAfterTaskChange(queryClient, task);
      }
      return;
    }
    setBusy(task.id);
    try {
      const detail = await loadDetail(task);
      if (plan.kind === "submit") {
        if (detail.permissions?.can_submit !== true) return refuse("no_submit_permission");
        setPending({ kind: "submit", task: detail });
        return;
      }
      const review = detail.reviews.find((r) => r.status === "pending");
      const allowed =
        plan.decision === "approve"
          ? review?.permissions?.can_approve === true
          : review?.permissions?.can_decide === true;
      if (!review || !allowed) {
        toast.add({
          type: "error",
          title: t`Only a reviewer of this task can decide it.`,
        });
        return;
      }
      setPending({ kind: "decide", task: detail, reviewId: review.id, decision: plan.decision });
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  };

  const closePending = () => {
    setPending(null);
    void invalidateAfterTaskChange(queryClient, pending?.task);
  };

  return (
    <div className="grid gap-3" data-task-board="">
      <ul
        aria-label={label}
        className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 md:mx-0 md:px-0"
      >
        {columns.map((status) => (
          <BoardColumn
            key={status}
            scope={scope}
            status={status}
            columns={columns}
            showProject={showProject}
            dragging={dragging}
            over={over === status}
            busy={busy}
            onDragStart={setDragging}
            onDragEnd={() => {
              setDragging(null);
              setOver(null);
            }}
            onDragOver={() => setOver(status)}
            onDrop={(task) => {
              setDragging(null);
              setOver(null);
              void move(task, status);
            }}
            onMove={(task, to) => void move(task, to)}
          />
        ))}
      </ul>
      <Suspense fallback={null}>
        {pending?.kind === "submit" ? (
          <SubmitReviewDialog
            task={pending.task}
            open
            onOpenChange={(open) => {
              if (!open) closePending();
            }}
          />
        ) : null}
        {pending?.kind === "decide" ? (
          <BoardDecisionDialog
            task={pending.task}
            reviewId={pending.reviewId}
            decision={pending.decision}
            onClose={closePending}
          />
        ) : null}
      </Suspense>
    </div>
  );
}

function BoardColumn({
  scope,
  status,
  columns,
  showProject,
  dragging,
  over,
  busy,
  onDragStart,
  onDragEnd,
  onDragOver,
  onDrop,
  onMove,
}: {
  scope: BoardScope;
  status: TaskStatus;
  columns: readonly TaskStatus[];
  showProject: boolean;
  dragging: Task | null;
  over: boolean;
  busy: string | null;
  onDragStart: (task: Task) => void;
  onDragEnd: () => void;
  onDragOver: () => void;
  onDrop: (task: Task) => void;
  onMove: (task: Task, to: TaskStatus) => void;
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const query = useColumn(scope, status);
  const tasks = query.data ? query.data.pages.flatMap((p) => p.items) : [];
  const name = i18n._(taskStatusLabels[status]);
  const headingId = `board-${status}`;
  const canDrop = dragging !== null && dragging.status !== status;
  const empty =
    query.isSuccess && tasks.length === 0 && !query.hasNextPage && !(over && canDrop);
  const handleDragOver = (e: DragEvent) => {
    if (!canDrop) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    onDragOver();
  };
  return (
    <li
      className={cn(
        "grid shrink-0 snap-start content-start gap-2 rounded-xl bg-muted/60",
        empty
          ? "w-12 justify-items-center px-1 py-3"
          : "w-[min(85vw,18rem)] p-2 md:w-auto md:max-w-80 md:min-w-40 md:flex-1",
        over && canDrop ? "ring-2 ring-ring" : null,
      )}
      data-board-column={status}
      data-board-empty={empty || undefined}
      onDragOver={handleDragOver}
      onDrop={(e) => {
        e.preventDefault();
        if (dragging && canDrop) onDrop(dragging);
      }}
    >
      <h3
        id={headingId}
        className={cn(
          "flex items-center justify-between gap-2 text-sm font-semibold",
          empty ? "[writing-mode:vertical-rl]" : "px-1",
        )}
      >
        <span>{name}</span>
        {query.data ? (
          <span className="font-numeric text-xs font-medium text-muted-foreground tabular-nums">
            {query.hasNextPage ? `${tasks.length}+` : tasks.length}
          </span>
        ) : null}
      </h3>
      {query.isPending ? (
        <div className="grid gap-2" aria-hidden="true">
          <SkeletonBlock className="h-20 rounded-lg" />
          <SkeletonBlock className="h-20 rounded-lg" />
        </div>
      ) : query.error && tasks.length === 0 ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : empty ? null : (
        <ul aria-labelledby={headingId} className="grid min-h-12 content-start gap-2">
          {tasks.map((task) => (
            <BoardCard
              key={task.id}
              task={task}
              columns={columns}
              showProject={showProject}
              busy={busy === task.id}
              dragging={dragging?.id === task.id}
              onDragStart={() => onDragStart(task)}
              onDragEnd={onDragEnd}
              onMove={(to) => onMove(task, to)}
            />
          ))}
        </ul>
      )}
      {query.hasNextPage ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="pointer-coarse:h-11"
          disabled={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
        >
          {query.isFetchingNextPage ? (
            <Loader2Icon aria-hidden="true" className="animate-spin motion-reduce:animate-none" />
          ) : null}
          {t`Load more`}
        </Button>
      ) : null}
    </li>
  );
}

function BoardCard({
  task,
  columns,
  showProject,
  busy,
  dragging,
  onDragStart,
  onDragEnd,
  onMove,
}: {
  task: Task;
  columns: readonly TaskStatus[];
  showProject: boolean;
  busy: boolean;
  dragging: boolean;
  onDragStart: () => void;
  onDragEnd: () => void;
  onMove: (to: TaskStatus) => void;
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const title = task.title;
  const closed = task.status === "done" || task.status === "rejected";
  return (
    <li className="grid min-w-0">
      <article
        draggable={!closed && !busy}
        onDragStart={(e) => {
          e.dataTransfer.setData(DRAG_TYPE, task.id);
          e.dataTransfer.effectAllowed = "move";
          onDragStart();
        }}
        onDragEnd={onDragEnd}
        aria-busy={busy || undefined}
        data-board-card={task.id}
        className={cn(
          "relative grid min-w-0 gap-2 rounded-lg border bg-card p-3 text-sm has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-ring",
          closed ? null : "cursor-grab active:cursor-grabbing",
          dragging || busy ? "opacity-60" : null,
        )}
      >
        <h4 className="line-clamp-3 min-w-0 font-medium [overflow-wrap:anywhere]" title={title}>
          <Link
            to="/tasks/$taskId"
            params={{ taskId: task.id }}
            draggable={false}
            className="outline-none after:absolute after:inset-0 after:rounded-lg hover:underline underline-offset-4"
          >
            {title}
          </Link>
        </h4>
        {task.context.type === "kpi" || (showProject && task.context.type === "project") ? (
          <TaskParent context={task.context} compact className="relative z-10 w-fit max-w-full" />
        ) : null}
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
          <BoardDue dueDate={task.due_date} closed={closed} />
          <div className="ms-auto flex items-center gap-1">
            <PicAvatars people={task.assignees} className="relative z-10" />
            {closed ? null : (
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="relative z-10 -me-1 size-8 shrink-0 text-muted-foreground pointer-coarse:size-11"
                      aria-label={t`Move ${title} to…`}
                      data-board-move={task.id}
                    />
                  }
                >
                  {busy ? (
                    <Loader2Icon
                      aria-hidden="true"
                      className="animate-spin motion-reduce:animate-none"
                    />
                  ) : (
                    <EllipsisIcon aria-hidden="true" />
                  )}
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-52">
                  <DropdownMenuGroup>
                    <DropdownMenuLabel>{t`Move to`}</DropdownMenuLabel>
                    {columns
                      .filter((s) => s !== task.status)
                      .map((s) => (
                        <DropdownMenuItem key={s} onClick={() => onMove(s)} data-board-target={s}>
                          {i18n._(taskStatusLabels[s])}
                        </DropdownMenuItem>
                      ))}
                  </DropdownMenuGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        </div>
      </article>
    </li>
  );
}
