import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { hashKey, useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArchiveIcon, Columns3Icon, Loader2Icon, PlusIcon, TagIcon } from "lucide-react";
import { Fragment, Suspense, useEffect, useRef, useState, type DragEvent } from "react";

import { createIdempotencyKey } from "@/api/client";
import { useGetProject, useListBoardColumns } from "@/api/generated/endpoints/projects/projects";
import {
  createTask,
  getListTasksQueryKey,
  listTasks,
  moveTask,
  unarchiveTask,
} from "@/api/generated/endpoints/tasks/tasks";
import type { Task } from "@/api/generated/model/task";
import type { TaskCreate } from "@/api/generated/model/taskCreate";
import { problemMessage } from "@/api/problem-messages";
import { holdRealtimeUpdates } from "@/app/realtime/stream";
import { useSession } from "@/app/session";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast-manager";
import { BoardDue } from "@/features/tasks/board/board-due";
import { BoardPriority } from "@/features/tasks/board/board-priority";
import { RejectedToggle } from "@/features/tasks/board/rejected-toggle";
import { edgeScroll, fillHeight } from "@/features/tasks/board/board-fill";
import { openReviewNote } from "@/features/tasks/board/review-note-store";
import {
  ARCHIVE_SUFFIX,
  BOARD_COLUMN_W,
  BOARD_FILL_H,
  BOARD_KEPT_MS,
  BOARD_SUFFIX,
  appendToPages,
  boardLanes,
  canReorder,
  laneOf,
  laneParams,
  moveBody,
  placementAt,
  planLaneMove,
  quickAddTarget,
  samePlace,
  standardLanes,
  withSessionCards,
  type BoardBar,
  type BoardBarDialog,
  type BoardLane,
  type BoardScope,
  type Placement,
  type RefuseReason,
} from "@/features/tasks/board/board-model";
import {
  asTask,
  cachedIds,
  withoutTask,
  withTaskAt,
  withTaskReplaced,
  type BoardPages,
} from "@/features/tasks/board/board-pages";
import { useBoardMemory } from "@/features/tasks/board/use-board-memory";
import type { TaskFilters } from "@/features/tasks/filters/filter-model";
import { useDivisionLabels } from "@/features/tasks/labels/queries";
import { useFlip } from "@/features/tasks/board/use-flip";
import { originalPlacement, submittedReviewId } from "@/features/tasks/undo/task-undo-model";
import { useTaskUndo } from "@/features/tasks/undo/use-task-undo";
import { openedFromBoard } from "@/features/tasks/opened-from";
import { storeTask } from "@/features/tasks/queries";
import { ErrorState } from "@/shared/async/error-state";
import { SkeletonBlock } from "@/shared/async/skeletons";
import { nextCursorParam } from "@/shared/data-table/load-more";
import { PicAvatars } from "@/shared/display/pic-avatars";
import { TaskNumber } from "@/shared/display/task-number";
import { TaskParent } from "@/shared/display/task-parent";
import { taskStatusLabels } from "@/shared/display/task-status";
import { useIdempotentAction } from "@/shared/forms/use-idempotency-key";
import { isPlainClick } from "@/shared/lib/plain-click";
import { lazyWithRetry } from "@/shared/lib/lazy";
import { invalidateAfterTaskChange } from "@/shared/lib/task-cache";
import { enterAfterMove } from "@/shared/lib/motion";
import { cn } from "@/shared/lib/utils";
import { divisionsWhere, useDivisionLookup } from "@/shared/lookups/divisions";
import { TASK_TITLE_MAX } from "@/shared/tasks/schema";

const BoardColumnsDialog = lazyWithRetry(
  () => import("@/features/tasks/board/board-columns-dialog"),
);
const BoardArchiveSheet = lazyWithRetry(() => import("@/features/tasks/board/board-archive-sheet"));
const ManageLabelsDialog = lazyWithRetry(
  () => import("@/features/tasks/labels/manage-labels-dialog"),
);

const DRAG_TYPE = "application/x-palemo-task";

const refuseMessages: Record<RefuseReason, MessageDescriptor> = {
  no_permission: msg`You can’t move this task.`,
};

function laneKey(scope: BoardScope, lane: BoardLane, filters: TaskFilters) {
  return [...getListTasksQueryKey(laneParams(scope, lane, filters)), BOARD_SUFFIX] as const;
}

function useLane(scope: BoardScope, lane: BoardLane, filters: TaskFilters) {
  const params = laneParams(scope, lane, filters);
  return useInfiniteQuery({
    queryKey: laneKey(scope, lane, filters),
    queryFn: ({ pageParam, signal }) =>
      listTasks({ ...params, ...(pageParam ? { cursor: pageParam } : {}) }, { signal }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: nextCursorParam,
    enabled: Boolean(scope.division_id),
    gcTime: BOARD_KEPT_MS,
  });
}

type CardState = ReturnType<typeof openedFromBoard>;

type DropAt = { lane: string; index: number };

type QuickAddContext = {
  base: Pick<TaskCreate, "division_id" | "project_id" | "assignee_ids">;
};

export default function TaskBoard({
  scope,
  showRejected = false,
  label,
  filters = noFilters,
  bar,
  highlight = false,
}: {
  scope: BoardScope;
  showRejected?: boolean;
  label: string;
  filters?: TaskFilters | undefined;
  bar?: BoardBar | undefined;
  highlight?: boolean;
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const queryClient = useQueryClient();
  const { me } = useSession();
  const { offerMove } = useTaskUndo();
  const projectId = scope.project_id;
  const [dragging, setDragging] = useState<Task | null>(null);
  const [dropAt, setDropAt] = useState<DropAt | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [moved, setMoved] = useState<string | null>(null);
  const [ownDialog, setOwnDialog] = useState<"columns" | BoardBarDialog | null>(null);
  const dialog = bar ? bar.dialog : ownDialog;
  const closeDialog = () => (bar ? bar.onClose() : setOwnDialog(null));
  const holdingLiveUpdates = dragging !== null || busy !== null;
  useEffect(() => (holdingLiveUpdates ? holdRealtimeUpdates() : undefined), [holdingLiveUpdates]);

  const project = useGetProject(projectId ?? "", { query: { enabled: Boolean(projectId) } });
  const columns = useListBoardColumns(projectId ?? "", {
    query: { enabled: Boolean(projectId) },
  });
  const divisions = useDivisionLookup({ enabled: !projectId });
  const boardRef = useRef<HTMLDivElement>(null);
  const { added, setAdded, rememberOpened } = useBoardMemory(
    [scope, filters, showRejected],
    boardRef,
    !projectId || columns.data !== undefined,
  );
  const cardState = openedFromBoard(projectId ? project.data?.name : undefined);

  const lanes =
    projectId && columns.data?.customized
      ? boardLanes(columns.data.items, showRejected)
      : standardLanes(showRejected);
  const showProject = projectId === undefined;
  const boardKeys = new Set(lanes.map((lane) => hashKey(laneKey(scope, lane, filters))));
  const isBoardKey = (key: readonly unknown[]) => boardKeys.has(hashKey(key));

  const memberOfScope = me?.memberships.some((m) => m.division_id === scope.division_id) === true;
  const manageDivisionId = projectId ? project.data?.division_id : scope.division_id || undefined;
  const labels = useDivisionLabels(manageDivisionId);

  let quickAdd: QuickAddContext | null = null;
  if (projectId) {
    const p = project.data;
    if (p && p.status === "active" && p.permissions?.can_create_tasks === true) {
      quickAdd = {
        base: { division_id: p.division_id, project_id: p.id, assignee_ids: [] },
      };
    }
  } else if (divisions.data && me && scope.division_id) {
    const creatable = divisionsWhere(divisions.data.options, "can_create_task");
    if (creatable.some((d) => d.id === scope.division_id)) {
      quickAdd = {
        base: {
          division_id: scope.division_id,
          assignee_ids: memberOfScope ? [me.user.id] : [],
        },
      };
    }
  }

  const refuse = (reason: RefuseReason) =>
    toast.add({ type: "error", title: i18n._(refuseMessages[reason]) });

  const fail = (e: unknown) => toast.add({ type: "error", title: i18n._(problemMessage(e)) });

  const laneName = (lane: BoardLane) => lane.name ?? i18n._(taskStatusLabels[lane.status]);

  const dropAdded = (id: string) =>
    setAdded((prev) => {
      const entries = Object.entries(prev);
      if (!entries.some(([, list]) => list.some((x) => x.id === id))) return prev;
      return Object.fromEntries(entries.map(([k, list]) => [k, list.filter((x) => x.id !== id)]));
    });

  const send = async (
    task: Task,
    from: BoardLane,
    to: BoardLane,
    placement: Placement,
    submit: boolean,
  ) => {
    const statusName = laneName(to);
    const movedText = t`Moved to ${statusName}`;
    const submittedText = t`Submitted for review`;
    const addNoteText = t`Add note`;
    const changesLane = from.key !== to.key;
    const fromKey = laneKey(scope, from, filters);
    const toKey = laneKey(scope, to, filters);
    const fromBefore = queryClient.getQueryData<BoardPages>(fromKey);
    const toBefore = queryClient.getQueryData<BoardPages>(toKey);
    const origin = originalPlacement(cachedIds(queryClient, fromKey), task.id);
    const optimistic: Task = {
      ...task,
      status: to.status,
      board_column_id: to.columnId ?? (from.status === to.status ? task.board_column_id : null),
    };
    setMoved(task.id);
    dropAdded(task.id);
    if (changesLane) queryClient.setQueryData<BoardPages>(fromKey, (d) => withoutTask(d, task.id));
    queryClient.setQueryData<BoardPages>(toKey, (d) => withTaskAt(d, optimistic, placement));
    setBusy(task.id);
    try {
      const updated = await moveTask(task.id, moveBody(from, to, placement), {
        "Idempotency-Key": createIdempotencyKey(),
      });
      storeTask(queryClient, updated);
      const lane = laneOf(updated, lanes) ?? to;
      queryClient.setQueryData<BoardPages>(laneKey(scope, lane, filters), (d) =>
        withTaskReplaced(d, asTask(updated)),
      );
      const reviewId = submittedReviewId(submit, updated);
      const title = reviewId ? submittedText : movedText;
      const addNote = reviewId
        ? {
            children: addNoteText,
            onClick: () => openReviewNote({ taskId: task.id, title: task.title, reviewId }),
          }
        : undefined;
      if (!offerMove(title, task, updated, origin, addNote) && changesLane) {
        toast.add({ type: "success", title });
      }
    } catch (e) {
      queryClient.setQueryData(fromKey, fromBefore);
      queryClient.setQueryData(toKey, toBefore);
      fail(e);
    } finally {
      setBusy(null);
      if (changesLane) void invalidateAfterTaskChange(queryClient, task);
    }
  };

  const move = async (
    task: Task,
    from: BoardLane,
    to: BoardLane,
    placement: Placement,
    ids: readonly string[],
  ) => {
    if (from.key === to.key) {
      if (!canReorder(task)) return refuse("no_permission");
      if (samePlace(ids, task.id, placement)) return;
      return send(task, from, to, placement, false);
    }
    const plan = planLaneMove(task, from, to);
    if (plan.kind === "none") return;
    if (plan.kind !== "move") return refuse("no_permission");
    return send(task, from, to, placement, plan.submit);
  };

  const create = useIdempotentAction((body: TaskCreate, key) =>
    createTask(body, { "Idempotency-Key": key }),
  );

  const quickCreate = async (lane: BoardLane, title: string): Promise<boolean> => {
    if (!quickAdd) return false;
    try {
      const detail = await create({ ...quickAdd.base, title, ...quickAddTarget(lane) });
      storeTask(queryClient, detail);
      const task = asTask(detail);
      const key = laneKey(scope, laneOf(task, lanes) ?? lane, filters);
      queryClient.setQueryData<BoardPages>(key, (d) => appendToPages(d, task));
      setAdded((prev) => ({ ...prev, [lane.key]: [...(prev[lane.key] ?? []), task] }));
      void invalidateAfterTaskChange(queryClient, detail, isBoardKey);
      return true;
    } catch (e) {
      fail(e);
      return false;
    }
  };

  const restore = async (taskId: string) => {
    try {
      const updated = await unarchiveTask(taskId, { "Idempotency-Key": createIdempotencyKey() });
      storeTask(queryClient, updated);
      toast.add({ type: "success", title: t`Restored` });
    } catch (e) {
      fail(e);
    } finally {
      void queryClient.invalidateQueries({
        predicate: (q) => isBoardKey(q.queryKey) || q.queryKey.at(-1) === ARCHIVE_SUFFIX,
      });
    }
  };

  const endDrag = () => {
    setDragging(null);
    setDropAt(null);
  };

  if (projectId && (columns.isPending || columns.error)) {
    return columns.error ? (
      <ErrorState error={columns.error} onRetry={() => void columns.refetch()} />
    ) : (
      <BoardSkeleton />
    );
  }

  const canEditColumns =
    Boolean(projectId) && columns.data?.can_manage === true && project.data?.status === "active";
  const canManageLabels = Boolean(manageDivisionId) && labels.data?.can_manage === true;

  return (
    <div className="grid gap-4" data-task-board="">
      {bar ? null : (
        <div className="flex flex-wrap items-end gap-3" data-board-toolbar="">
          <RejectedToggle shown={showRejected} />
          {canManageLabels ? (
            <Button
              type="button"
              variant="outline"
              className="pointer-coarse:h-11"
              onClick={() => setOwnDialog("labels")}
              data-board-labels=""
            >
              <TagIcon aria-hidden="true" data-icon="inline-start" />
              {t`Labels`}
            </Button>
          ) : null}
          {canEditColumns ? (
            <Button
              type="button"
              variant="outline"
              className="pointer-coarse:h-11"
              onClick={() => setOwnDialog("columns")}
              data-board-edit-columns=""
            >
              <Columns3Icon aria-hidden="true" data-icon="inline-start" />
              {t`Edit columns`}
            </Button>
          ) : null}
          <Button
            type="button"
            variant="outline"
            className="pointer-coarse:h-11"
            onClick={() => setOwnDialog("archive")}
            data-board-archive=""
          >
            <ArchiveIcon aria-hidden="true" data-icon="inline-start" />
            {t({ message: "Archive", context: "board archived cards" })}
          </Button>
        </div>
      )}
      <ScrollArea
        ref={fillHeight}
        orientation="horizontal"
        className={cn("-mx-4 md:mx-0", BOARD_FILL_H)}
        viewportProps={{
          ref: boardRef,
          className: dragging ? undefined : "snap-x snap-mandatory",
          onDragOverCapture: (e) => {
            if (dragging) edgeScroll(e.currentTarget, "x", e.clientX, e.clientY);
          },
        }}
      >
        <ul aria-label={label} data-board="" className="flex h-full gap-3 px-4 pb-2 md:px-0">
          {lanes.map((lane) => (
            <BoardColumn
              key={lane.key}
              scope={scope}
              lane={lane}
              lanes={lanes}
              name={laneName(lane)}
              filters={filters}
              added={added[lane.key]}
              canAdd={quickAdd !== null}
              showProject={showProject}
              highlight={highlight}
              dragging={dragging}
              dropIndex={dropAt?.lane === lane.key ? dropAt.index : null}
              busy={busy}
              moved={moved}
              onDragStart={setDragging}
              onDragEnd={endDrag}
              onDragOver={(index) => setDropAt({ lane: lane.key, index })}
              onDrop={(task, from, ids) => {
                const index = dropAt?.lane === lane.key ? dropAt.index : ids.length;
                endDrag();
                void move(task, from, lane, placementAt(ids, task.id, index), ids);
              }}
              cardState={cardState}
              onOpen={rememberOpened}
              onCreate={(title) => quickCreate(lane, title)}
            />
          ))}
        </ul>
      </ScrollArea>
      <Suspense fallback={null}>
        {dialog === "columns" && projectId && columns.data ? (
          <BoardColumnsDialog projectId={projectId} columns={columns.data} onClose={closeDialog} />
        ) : null}
        {dialog === "labels" && manageDivisionId ? (
          <ManageLabelsDialog
            divisionId={manageDivisionId}
            open
            onOpenChange={(open: boolean) => {
              if (!open) closeDialog();
            }}
          />
        ) : null}
        {dialog === "archive" ? (
          <BoardArchiveSheet
            scope={scope}
            filters={filters}
            onRestore={restore}
            onClose={closeDialog}
          />
        ) : null}
      </Suspense>
    </div>
  );
}

export function BoardSkeleton() {
  return (
    <div
      ref={fillHeight}
      className={cn("flex gap-3 overflow-hidden pb-2", BOARD_FILL_H)}
      aria-hidden="true"
    >
      {Array.from({ length: 6 }, (_, i) => (
        <SkeletonBlock key={i} className={cn("h-full rounded-xl", BOARD_COLUMN_W)} />
      ))}
    </div>
  );
}

const noTasks: Task[] = [];
const noFilters: TaskFilters = {};

function BoardColumn({
  scope,
  lane,
  lanes,
  name,
  filters,
  added = noTasks,
  canAdd,
  showProject,
  highlight,
  dragging,
  dropIndex,
  busy,
  moved,
  onDragStart,
  onDragEnd,
  onDragOver,
  onDrop,
  cardState,
  onOpen,
  onCreate,
}: {
  scope: BoardScope;
  lane: BoardLane;
  lanes: readonly BoardLane[];
  name: string;
  filters: TaskFilters;
  added?: Task[] | undefined;
  canAdd: boolean;
  showProject: boolean;
  highlight: boolean;
  dragging: Task | null;
  dropIndex: number | null;
  busy: string | null;
  moved: string | null;
  onDragStart: (task: Task) => void;
  onDragEnd: () => void;
  onDragOver: (index: number) => void;
  onDrop: (task: Task, from: BoardLane, ids: string[]) => void;
  cardState: CardState;
  onOpen: (taskId: string) => void;
  onCreate: (title: string) => Promise<boolean>;
}) {
  const { t } = useLingui();
  const [adding, setAdding] = useState(false);
  const query = useLane(scope, lane, filters);
  const loaded = query.data ? query.data.pages.flatMap((p) => p.items) : noTasks;
  const tasks = withSessionCards(loaded, added);
  const ids = tasks.map((task) => task.id);
  const headingId = `board-${lane.key}`;
  const canDrop = dragging !== null;
  const over = dropIndex !== null && canDrop;
  const empty = query.isSuccess && tasks.length === 0 && !query.hasNextPage && !over && !adding;
  const handleDragOver = (e: DragEvent) => {
    if (!canDrop) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    if (dropIndex === null) onDragOver(tasks.length);
  };
  const cardDragOver = (e: DragEvent<HTMLElement>, index: number) => {
    if (!canDrop) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = "move";
    const box = e.currentTarget.getBoundingClientRect();
    const at = e.clientY > box.top + box.height / 2 ? index + 1 : index;
    if (at !== dropIndex) onDragOver(at);
  };
  const listRef = useRef<HTMLUListElement>(null);
  useFlip(listRef, `${over ? dropIndex : ""}|${ids.join()}`);
  const indicator = (index: number) =>
    over && dropIndex === index ? (
      <li
        aria-hidden="true"
        className="h-[var(--board-drag-h,4.5rem)] rounded-lg bg-foreground/10"
        data-board-drop=""
      />
    ) : null;
  return (
    <li
      className={cn(
        "flex min-h-0 shrink-0 snap-start flex-col gap-2 rounded-xl bg-muted/60 p-2 pb-0 ring-primary ring-inset transition-shadow duration-150 ease-out",
        BOARD_COLUMN_W,
        over ? "ring-2" : null,
      )}
      data-board-column={lane.key}
      data-board-status={lane.status}
      data-board-empty={empty || undefined}
      onDragOver={handleDragOver}
      onDrop={(e) => {
        e.preventDefault();
        if (!dragging || !canDrop) return;
        const from = laneOf(dragging, lanes);
        if (from) onDrop(dragging, from, ids);
      }}
    >
      <div className="flex min-h-8 min-w-0 items-center gap-2 px-1">
        <h3 id={headingId} className="flex min-w-0 flex-1 items-center gap-2 text-sm font-semibold">
          <span className="min-w-0 flex-1 truncate" title={name}>
            {name}
          </span>
          {query.data ? (
            <span className="font-numeric text-xs font-medium text-muted-foreground tabular-nums">
              {query.hasNextPage ? `${tasks.length}+` : tasks.length}
            </span>
          ) : null}
        </h3>
        {canAdd && query.isSuccess && !adding ? (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-8 shrink-0 text-muted-foreground pointer-coarse:size-11"
            aria-label={t`Add card to ${name}`}
            onClick={() => setAdding(true)}
            data-board-add={lane.key}
          >
            <PlusIcon aria-hidden="true" />
          </Button>
        ) : null}
      </div>
      <ScrollArea
        className="-mx-2 -mt-1 flex-1"
        viewportProps={{
          className: "overscroll-y-contain px-2 pt-1 pb-2",
          onDragOverCapture: (e) => {
            if (dragging) edgeScroll(e.currentTarget, "y", e.clientX, e.clientY);
          },
        }}
        contentClassName="flex flex-col gap-2 *:shrink-0"
      >
        {query.isPending ? (
          <div className="grid gap-2" aria-hidden="true">
            <SkeletonBlock className="h-20 rounded-lg" />
            <SkeletonBlock className="h-20 rounded-lg" />
          </div>
        ) : query.error && tasks.length === 0 ? (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        ) : empty ? null : (
          <ul
            ref={listRef}
            aria-labelledby={headingId}
            className="grid min-h-12 content-start gap-2"
          >
            {tasks.map((task, index) => (
              <Fragment key={task.id}>
                {indicator(index)}
                <BoardCard
                  task={task}
                  lane={lane}
                  showProject={showProject}
                  highlight={highlight}
                  busy={busy === task.id}
                  moved={moved === task.id}
                  dragging={dragging?.id === task.id}
                  onDragStart={() => onDragStart(task)}
                  onDragEnd={onDragEnd}
                  onDragOver={(e) => cardDragOver(e, index)}
                  cardState={cardState}
                  onOpen={() => onOpen(task.id)}
                />
              </Fragment>
            ))}
            {indicator(tasks.length)}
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
        {canAdd && adding ? (
          <QuickAdd name={name} onCreate={onCreate} onClose={() => setAdding(false)} />
        ) : null}
      </ScrollArea>
    </li>
  );
}

function QuickAdd({
  name,
  onCreate,
  onClose,
}: {
  name: string;
  onCreate: (title: string) => Promise<boolean>;
  onClose: () => void;
}) {
  const { t } = useLingui();
  const [title, setTitle] = useState("");
  const [saving, setSaving] = useState(false);
  const fieldRef = useRef<HTMLTextAreaElement | null>(null);
  const submit = async () => {
    const value = title.trim();
    if (!value || saving) return;
    setSaving(true);
    const ok = await onCreate(value);
    setSaving(false);
    if (ok) setTitle("");
    fieldRef.current?.focus();
  };
  return (
    <div className="grid gap-2" data-board-composer="">
      <Textarea
        ref={(el) => {
          if (el && !fieldRef.current) el.focus();
          fieldRef.current = el;
        }}
        aria-label={t`Card title in ${name}`}
        dir="auto"
        rows={2}
        maxLength={TASK_TITLE_MAX}
        enterKeyHint="done"
        className="min-h-16 resize-none bg-card"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            void submit();
          } else if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            onClose();
          }
        }}
      />
      <div className="flex items-center gap-2">
        <Button
          type="button"
          size="sm"
          className="pointer-coarse:h-11"
          disabled={saving || title.trim() === ""}
          onClick={() => void submit()}
        >
          {saving ? (
            <Loader2Icon aria-hidden="true" className="animate-spin motion-reduce:animate-none" />
          ) : null}
          {t`Add card`}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="pointer-coarse:h-11"
          onClick={onClose}
        >
          {t`Cancel`}
        </Button>
      </div>
    </div>
  );
}

function BoardCard({
  task,
  lane,
  showProject,
  highlight,
  busy,
  moved,
  dragging,
  onDragStart,
  onDragEnd,
  onDragOver,
  cardState,
  onOpen,
}: {
  task: Task;
  lane: BoardLane;
  showProject: boolean;
  highlight: boolean;
  busy: boolean;
  moved: boolean;
  dragging: boolean;
  onDragStart: () => void;
  onDragEnd: () => void;
  onDragOver: (e: DragEvent<HTMLElement>) => void;
  cardState: CardState;
  onOpen: () => void;
}) {
  const title = task.title;
  const closed = task.status === "done" || task.status === "rejected";
  const movable = !busy && canReorder(task);
  return (
    <li className="grid min-w-0" onDragOver={onDragOver}>
      <article
        draggable={movable}
        onDragStart={(e) => {
          e.dataTransfer.setData(DRAG_TYPE, task.id);
          e.dataTransfer.effectAllowed = "move";
          e.currentTarget
            .closest<HTMLElement>("[data-board]")
            ?.style.setProperty("--board-drag-h", `${e.currentTarget.offsetHeight}px`);
          onDragStart();
        }}
        onDragEnd={onDragEnd}
        aria-busy={busy || undefined}
        data-board-card={task.id}
        data-board-lane={lane.key}
        className={cn(
          "relative grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2 rounded-lg border bg-card p-3 text-sm transition-[opacity,scale,background-color] duration-200 ease-out has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-ring",
          moved ? enterAfterMove : null,
          movable ? "cursor-grab active:cursor-grabbing" : null,
          dragging ? "opacity-40" : busy ? "opacity-60" : null,
          highlight && !dragging ? "pointer-fine:hover:bg-muted/40" : null,
        )}
      >
        <div className="flex min-w-0 items-center gap-2">
          <TaskNumber value={task.key} />
          <BoardPriority priority={task.priority} className="ms-auto" />
        </div>
        <h4 className="line-clamp-3 min-w-0 font-medium [overflow-wrap:anywhere]" title={title}>
          <Link
            to="/tasks/$taskId"
            params={{ taskId: task.id }}
            draggable={false}
            state={cardState}
            onClick={(e) => {
              if (dragging) e.preventDefault();
              else if (isPlainClick(e)) onOpen();
            }}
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
            {busy ? (
              <Loader2Icon
                aria-hidden="true"
                className="size-4 animate-spin text-muted-foreground motion-reduce:animate-none"
              />
            ) : null}
            <PicAvatars people={task.assignees} className="relative z-10" />
          </div>
        </div>
      </article>
    </li>
  );
}
