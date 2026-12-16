import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import {
  hashKey,
  useInfiniteQuery,
  useQueryClient,
  type InfiniteData,
  type QueryClient,
} from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  ArchiveIcon,
  Columns3Icon,
  EllipsisIcon,
  Loader2Icon,
  PlusIcon,
  TagIcon,
} from "lucide-react";
import {
  Fragment,
  Suspense,
  useEffect,
  useRef,
  useState,
  type DragEvent,
  type MouseEvent,
} from "react";

import { createIdempotencyKey } from "@/api/client";
import { useGetProject, useListBoardColumns } from "@/api/generated/endpoints/projects/projects";
import {
  archiveTask,
  createTask,
  getListTasksQueryKey,
  listTasks,
  moveTask,
  unarchiveTask,
} from "@/api/generated/endpoints/tasks/tasks";
import type { Task } from "@/api/generated/model/task";
import type { TaskCreate } from "@/api/generated/model/taskCreate";
import type { TaskDetail } from "@/api/generated/model/taskDetail";
import type { TaskList } from "@/api/generated/model/taskList";
import { problemMessage } from "@/api/problem-messages";
import { holdRealtimeUpdates } from "@/app/realtime/stream";
import { useSession } from "@/app/session";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast-manager";
import { BoardAttachments } from "@/features/tasks/board/board-attachments";
import { BoardDue } from "@/features/tasks/board/board-due";
import { BoardReviewMark } from "@/features/tasks/board/board-review-mark";
import { RejectedToggle } from "@/features/tasks/board/rejected-toggle";
import {
  ARCHIVE_SUFFIX,
  BOARD_SUFFIX,
  appendToPages,
  boardLanes,
  canArchive,
  hidesArchived,
  canReorder,
  laneOf,
  laneParams,
  laneTargets,
  moveBody,
  placementAt,
  planLaneMove,
  quickAddTarget,
  reorderMoves,
  samePlace,
  standardLanes,
  withSessionCards,
  type BoardLane,
  type BoardScope,
  type Decision,
  type Placement,
  type RefuseReason,
  type ReorderMoves,
} from "@/features/tasks/board/board-model";
import type { TaskFilters } from "@/features/tasks/filters/filter-model";
import { LabelChips } from "@/features/tasks/labels/label-chips";
import { useDivisionLabels } from "@/features/tasks/labels/queries";
import { useTaskSheet } from "@/features/tasks/sheet/use-task-sheet";
import { useFlip } from "@/features/tasks/board/use-flip";
import { fetchLatestTask, storeTask } from "@/features/tasks/queries";
import { ErrorState } from "@/shared/async/error-state";
import { SkeletonBlock } from "@/shared/async/skeletons";
import { nextCursorParam } from "@/shared/data-table/load-more";
import { PicAvatars } from "@/shared/display/pic-avatars";
import { TaskParent } from "@/shared/display/task-parent";
import { taskStatusLabels } from "@/shared/display/task-status";
import { useIdempotentAction } from "@/shared/forms/use-idempotency-key";
import { lazyWithRetry } from "@/shared/lib/lazy";
import { invalidateAfterTaskChange } from "@/shared/lib/task-cache";
import { enterAfterMove } from "@/shared/lib/motion";
import { cn } from "@/shared/lib/utils";
import { defaultDivisionId, divisionsWhere, useDivisionLookup } from "@/shared/lookups/divisions";
import { TASK_TITLE_MAX } from "@/shared/tasks/schema";

const BoardNoteDialog = lazyWithRetry(() => import("@/features/tasks/board/board-note-dialog"));
const BoardDecisionDialog = lazyWithRetry(
  () => import("@/features/tasks/board/board-decision-dialog"),
);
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

type Page = InfiniteData<TaskList, string | undefined>;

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
  });
}

function withoutTask(data: Page | undefined, id: string): Page | undefined {
  if (!data) return data;
  return {
    ...data,
    pages: data.pages.map((p) => ({ ...p, items: p.items.filter((t) => t.id !== id) })),
  };
}

function withTaskAt(data: Page | undefined, task: Task, placement: Placement): Page | undefined {
  const base = withoutTask(data, task.id);
  if (!base || base.pages.length === 0) return base;
  const anchor = placement.after_id ?? placement.before_id;
  let at = anchor ? base.pages.findIndex((p) => p.items.some((t) => t.id === anchor)) : -1;
  if (at < 0) at = 0;
  const pages = base.pages.map((p, i) => {
    if (i !== at) return p;
    const items = p.items;
    const after = placement.after_id ? items.findIndex((t) => t.id === placement.after_id) : -1;
    const before = placement.before_id ? items.findIndex((t) => t.id === placement.before_id) : -1;
    const index = after >= 0 ? after + 1 : before >= 0 ? before : 0;
    return { ...p, items: [...items.slice(0, index), task, ...items.slice(index)] };
  });
  return { ...base, pages };
}

function cachedIds(queryClient: QueryClient, key: readonly unknown[]): string[] {
  const data = queryClient.getQueryData<Page>(key);
  return data ? data.pages.flatMap((p) => p.items.map((t) => t.id)) : [];
}

function replaceInCache(queryClient: QueryClient, key: readonly unknown[], task: Task) {
  queryClient.setQueryData<Page>(key, (d) =>
    d
      ? {
          ...d,
          pages: d.pages.map((p) => ({
            ...p,
            items: p.items.map((t) => (t.id === task.id ? task : t)),
          })),
        }
      : d,
  );
}

type Pending = { task: TaskDetail; reviewId: string; decision: Decision };

type Note = { taskId: string; title: string; reviewId: string };

type DropAt = { lane: string; index: number };

type QuickAddContext = {
  base: Pick<TaskCreate, "division_id" | "project_id" | "assignee_ids">;
};

function asTask(detail: TaskDetail): Task {
  const {
    checklist: _c,
    reviews: _r,
    reviewers: _rv,
    reviewer_source: _s,
    related_knowledge: _k,
    review_required_by_parent: _p,
    ...task
  } = detail;
  return task;
}

function uniq(ids: readonly string[]): string[] {
  return [...new Set(ids)];
}

export default function TaskBoard({
  scope,
  showRejected = false,
  label,
  filters = noFilters,
}: {
  scope: BoardScope;
  showRejected?: boolean;
  label: string;
  filters?: TaskFilters | undefined;
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const queryClient = useQueryClient();
  const { me } = useSession();
  const sheet = useTaskSheet();
  const projectId = scope.project_id;
  const [dragging, setDragging] = useState<Task | null>(null);
  const [dropAt, setDropAt] = useState<DropAt | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [moved, setMoved] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [note, setNote] = useState<Note | null>(null);
  const [added, setAdded] = useState<Record<string, Task[]>>({});
  const [dialog, setDialog] = useState<"columns" | "labels" | "archive" | null>(null);
  const holdingLiveUpdates = dragging !== null || busy !== null;
  useEffect(() => (holdingLiveUpdates ? holdRealtimeUpdates() : undefined), [holdingLiveUpdates]);

  const project = useGetProject(projectId ?? "", { query: { enabled: Boolean(projectId) } });
  const columns = useListBoardColumns(projectId ?? "", {
    query: { enabled: Boolean(projectId) },
  });
  const divisions = useDivisionLookup({ enabled: !projectId });

  const lanes =
    projectId && columns.data?.customized
      ? boardLanes(columns.data.items, showRejected)
      : standardLanes(showRejected);
  const showProject = projectId === undefined;
  const boardKeys = new Set(lanes.map((lane) => hashKey(laneKey(scope, lane, filters))));
  const isBoardKey = (key: readonly unknown[]) => boardKeys.has(hashKey(key));

  const ownDivisionIds = me ? uniq([...me.member_division_ids, ...me.supervised_division_ids]) : [];
  const labelDivisionIds = projectId
    ? project.data
      ? [project.data.division_id]
      : []
    : scope.division_id
      ? [scope.division_id]
      : ownDivisionIds;
  const manageDivisionId =
    labelDivisionIds.length === 1
      ? labelDivisionIds[0]
      : labelDivisionIds.length > 1
        ? (me?.default_division_id ?? undefined)
        : undefined;
  const labels = useDivisionLabels(manageDivisionId);

  let quickAdd: QuickAddContext | null = null;
  if (projectId) {
    const p = project.data;
    if (p && p.status === "active" && p.permissions?.can_create_tasks === true) {
      quickAdd = {
        base: { division_id: p.division_id, project_id: p.id, assignee_ids: [] },
      };
    }
  } else if (divisions.data && me) {
    const creatable = divisionsWhere(divisions.data.options, "can_create_task");
    const divisionId = scope.division_id
      ? creatable.some((d) => d.id === scope.division_id)
        ? scope.division_id
        : ""
      : defaultDivisionId(creatable, me);
    if (divisionId) {
      quickAdd = {
        base: {
          division_id: divisionId,
          assignee_ids: ownDivisionIds.includes(divisionId) ? [me.user.id] : [],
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
    const fromBefore = queryClient.getQueryData<Page>(fromKey);
    const toBefore = queryClient.getQueryData<Page>(toKey);
    const optimistic: Task = {
      ...task,
      status: to.status,
      board_column_id: to.columnId ?? (from.status === to.status ? task.board_column_id : null),
    };
    setMoved(task.id);
    dropAdded(task.id);
    if (changesLane) queryClient.setQueryData<Page>(fromKey, (d) => withoutTask(d, task.id));
    queryClient.setQueryData<Page>(toKey, (d) => withTaskAt(d, optimistic, placement));
    setBusy(task.id);
    try {
      const updated = await moveTask(task.id, moveBody(from, to, placement), {
        "Idempotency-Key": createIdempotencyKey(),
      });
      storeTask(queryClient, updated);
      const lane = laneOf(updated, lanes) ?? to;
      replaceInCache(queryClient, laneKey(scope, lane, filters), asTask(updated));
      const review = submit ? updated.reviews.find((r) => r.status === "pending") : undefined;
      if (review) {
        toast.add({
          type: "success",
          title: submittedText,
          timeout: 8000,
          actionProps: {
            children: addNoteText,
            onClick: () => setNote({ taskId: task.id, title: task.title, reviewId: review.id }),
          },
        });
      } else if (changesLane) {
        toast.add({ type: "success", title: movedText });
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
    if (plan.kind === "refuse") return refuse(plan.reason);
    if (plan.kind === "move") return send(task, from, to, placement, plan.submit);
    setBusy(task.id);
    try {
      const detail = await fetchLatestTask(queryClient, task.id);
      const review = detail.reviews.find((r) => r.status === "pending");
      const allowed =
        plan.decision === "approve"
          ? review?.permissions?.can_approve === true
          : review?.permissions?.can_decide === true;
      if (!review || !allowed) {
        toast.add({ type: "error", title: t`Only a reviewer of this task can decide it.` });
        return;
      }
      setPending({ task: detail, reviewId: review.id, decision: plan.decision });
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  };

  const moveToLane = (task: Task, from: BoardLane, to: BoardLane) => {
    const first = cachedIds(queryClient, laneKey(scope, to, filters)).find((id) => id !== task.id);
    void move(task, from, to, first ? { before_id: first } : {}, []);
  };

  const create = useIdempotentAction((body: TaskCreate, key) =>
    createTask(body, { "Idempotency-Key": key }),
  );

  const quickCreate = async (lane: BoardLane, title: string): Promise<boolean> => {
    const target = quickAdd ? quickAddTarget(lane) : null;
    if (!quickAdd || !target) return false;
    try {
      const detail = await create({ ...quickAdd.base, title, ...target });
      storeTask(queryClient, detail);
      const task = asTask(detail);
      const key = laneKey(scope, laneOf(task, lanes) ?? lane, filters);
      queryClient.setQueryData<Page>(key, (d) => appendToPages(d, task));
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

  const archive = async (task: Task, lane: BoardLane) => {
    const archivedText = t`Archived`;
    const undoText = t`Undo`;
    const key = laneKey(scope, lane, filters);
    const before = queryClient.getQueryData<Page>(key);
    queryClient.setQueryData<Page>(key, (d) => withoutTask(d, task.id));
    dropAdded(task.id);
    setBusy(task.id);
    try {
      const updated = await archiveTask(task.id, { "Idempotency-Key": createIdempotencyKey() });
      storeTask(queryClient, updated);
      toast.add({
        type: "success",
        title: archivedText,
        timeout: 8000,
        actionProps: { children: undoText, onClick: () => void restore(task.id) },
      });
      void queryClient.invalidateQueries({
        predicate: (q) => q.queryKey.at(-1) === ARCHIVE_SUFFIX,
      });
    } catch (e) {
      queryClient.setQueryData(key, before);
      fail(e);
    } finally {
      setBusy(null);
    }
  };

  const closePending = () => {
    setPending(null);
    void invalidateAfterTaskChange(queryClient, pending?.task);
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
    <div className="grid gap-3" data-task-board="">
      <div className="flex flex-wrap items-end gap-3" data-board-toolbar="">
        <RejectedToggle shown={showRejected} />
        {canManageLabels ? (
          <Button
            type="button"
            variant="outline"
            className="pointer-coarse:h-11"
            onClick={() => setDialog("labels")}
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
            onClick={() => setDialog("columns")}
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
          onClick={() => setDialog("archive")}
          data-board-archive=""
        >
          <ArchiveIcon aria-hidden="true" data-icon="inline-start" />
          {t({ message: "Archive", context: "board archived cards" })}
        </Button>
      </div>
      <ul
        aria-label={label}
        data-board=""
        className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 md:mx-0 md:px-0"
      >
        {lanes.map((lane) => (
          <BoardColumn
            key={lane.key}
            scope={scope}
            lane={lane}
            lanes={lanes}
            name={laneName(lane)}
            filters={filters}
            added={added[lane.key]}
            canAdd={quickAdd ? quickAddTarget(lane) !== null : false}
            showProject={showProject}
            dragging={dragging}
            dropIndex={dropAt?.lane === lane.key ? dropAt.index : null}
            busy={busy}
            moved={moved}
            laneName={laneName}
            onDragStart={setDragging}
            onDragEnd={endDrag}
            onDragOver={(index) => setDropAt({ lane: lane.key, index })}
            onDrop={(task, from, ids) => {
              const index = dropAt?.lane === lane.key ? dropAt.index : ids.length;
              endDrag();
              void move(task, from, lane, placementAt(ids, task.id, index), ids);
            }}
            onMove={moveToLane}
            onReorder={(task, placement, ids) => void move(task, lane, lane, placement, ids)}
            onArchive={(task) => void archive(task, lane)}
            onOpen={sheet.open}
            onCreate={(title) => quickCreate(lane, title)}
          />
        ))}
      </ul>
      <Suspense fallback={null}>
        {pending ? (
          <BoardDecisionDialog
            task={pending.task}
            reviewId={pending.reviewId}
            decision={pending.decision}
            onClose={closePending}
          />
        ) : null}
        {note ? (
          <BoardNoteDialog
            taskId={note.taskId}
            taskTitle={note.title}
            reviewId={note.reviewId}
            onClose={() => setNote(null)}
          />
        ) : null}
        {dialog === "columns" && projectId && columns.data ? (
          <BoardColumnsDialog
            projectId={projectId}
            columns={columns.data}
            onClose={() => setDialog(null)}
          />
        ) : null}
        {dialog === "labels" && manageDivisionId ? (
          <ManageLabelsDialog
            divisionId={manageDivisionId}
            open
            onOpenChange={(open: boolean) => {
              if (!open) setDialog(null);
            }}
          />
        ) : null}
        {dialog === "archive" ? (
          <BoardArchiveSheet
            scope={scope}
            filters={filters}
            onRestore={restore}
            onClose={() => setDialog(null)}
          />
        ) : null}
      </Suspense>
    </div>
  );
}

export function BoardSkeleton() {
  return (
    <div className="flex gap-3 overflow-hidden" aria-hidden="true">
      {Array.from({ length: 5 }, (_, i) => (
        <SkeletonBlock
          key={i}
          className="h-64 w-[min(85vw,18rem)] shrink-0 rounded-xl md:w-auto md:min-w-40 md:flex-1"
        />
      ))}
    </div>
  );
}

function canDropIn(dragging: Task | null, lane: BoardLane, lanes: readonly BoardLane[]): boolean {
  if (!dragging) return false;
  const from = laneOf(dragging, lanes);
  return from?.key !== lane.key || canReorder(dragging);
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
  dragging,
  dropIndex,
  busy,
  moved,
  laneName,
  onDragStart,
  onDragEnd,
  onDragOver,
  onDrop,
  onMove,
  onReorder,
  onArchive,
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
  dragging: Task | null;
  dropIndex: number | null;
  busy: string | null;
  moved: string | null;
  laneName: (lane: BoardLane) => string;
  onDragStart: (task: Task) => void;
  onDragEnd: () => void;
  onDragOver: (index: number) => void;
  onDrop: (task: Task, from: BoardLane, ids: string[]) => void;
  onMove: (task: Task, from: BoardLane, to: BoardLane) => void;
  onReorder: (task: Task, placement: Placement, ids: readonly string[]) => void;
  onArchive: (task: Task) => void;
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
  const canDrop = canDropIn(dragging, lane, lanes);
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
        "grid shrink-0 snap-start content-start gap-2 rounded-xl bg-muted/60 ring-primary ring-inset transition-shadow duration-150 ease-out",
        empty
          ? "w-12 justify-items-center px-1 py-3"
          : "w-[min(85vw,18rem)] p-2 md:w-auto md:max-w-80 md:min-w-40 md:flex-1",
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
      <h3
        id={headingId}
        className={cn(
          "flex min-w-0 items-center justify-between gap-2 text-sm font-semibold",
          empty ? "[writing-mode:vertical-rl]" : "px-1",
        )}
      >
        <span className="min-w-0 truncate" title={name}>
          {name}
        </span>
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
        <ul ref={listRef} aria-labelledby={headingId} className="grid min-h-12 content-start gap-2">
          {tasks.map((task, index) => (
            <Fragment key={task.id}>
              {indicator(index)}
              <BoardCard
                task={task}
                lane={lane}
                targets={laneTargets(task, lane, lanes)}
                laneName={laneName}
                reorder={canReorder(task) ? reorderMoves(ids, task.id) : {}}
                showProject={showProject}
                busy={busy === task.id}
                moved={moved === task.id}
                dragging={dragging?.id === task.id}
                onDragStart={() => onDragStart(task)}
                onDragEnd={onDragEnd}
                onDragOver={(e) => cardDragOver(e, index)}
                onMove={(to) => onMove(task, lane, to)}
                onReorder={(placement) => onReorder(task, placement, ids)}
                onArchive={() => onArchive(task)}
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
      {canAdd && query.isSuccess ? (
        adding ? (
          <QuickAdd name={name} onCreate={onCreate} onClose={() => setAdding(false)} />
        ) : empty ? (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-8 text-muted-foreground pointer-coarse:size-11"
            aria-label={t`Add card to ${name}`}
            onClick={() => setAdding(true)}
            data-board-add={lane.key}
          >
            <PlusIcon aria-hidden="true" />
          </Button>
        ) : (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="justify-start text-muted-foreground pointer-coarse:h-11"
            aria-label={t`Add card to ${name}`}
            onClick={() => setAdding(true)}
            data-board-add={lane.key}
          >
            <PlusIcon aria-hidden="true" data-icon="inline-start" />
            {t`Add card`}
          </Button>
        )
      ) : null}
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
          variant="ghost"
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

function openInSheet(e: MouseEvent<HTMLAnchorElement>, open: () => void) {
  if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  open();
}

function BoardCard({
  task,
  lane,
  targets,
  laneName,
  reorder,
  showProject,
  busy,
  moved,
  dragging,
  onDragStart,
  onDragEnd,
  onDragOver,
  onMove,
  onReorder,
  onArchive,
  onOpen,
}: {
  task: Task;
  lane: BoardLane;
  targets: BoardLane[];
  laneName: (lane: BoardLane) => string;
  reorder: ReorderMoves;
  showProject: boolean;
  busy: boolean;
  moved: boolean;
  dragging: boolean;
  onDragStart: () => void;
  onDragEnd: () => void;
  onDragOver: (e: DragEvent<HTMLElement>) => void;
  onMove: (to: BoardLane) => void;
  onReorder: (placement: Placement) => void;
  onArchive: () => void;
  onOpen: () => void;
}) {
  const { t } = useLingui();
  const title = task.title;
  const closed = task.status === "done" || task.status === "rejected";
  const archivable = canArchive(task);
  const orderItems = [
    { key: "top", label: t`Top of column`, placement: reorder.top },
    { key: "up", label: t`Move up`, placement: reorder.up },
    { key: "down", label: t`Move down`, placement: reorder.down },
    { key: "bottom", label: t`Bottom of column`, placement: reorder.bottom },
  ].filter(
    (item): item is { key: string; label: string; placement: Placement } => !!item.placement,
  );
  const movable = !busy && (canReorder(task) || task.status === "review");
  const hasMenu = targets.length > 0 || orderItems.length > 0 || archivable;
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
          "relative grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2 rounded-lg border bg-card p-3 text-sm transition-[opacity,scale] duration-200 ease-out has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-ring",
          moved ? enterAfterMove : null,
          movable ? "cursor-grab active:cursor-grabbing" : null,
          dragging ? "opacity-40" : busy ? "opacity-60" : null,
        )}
      >
        {task.labels.length > 0 ? <LabelChips labels={task.labels} max={3} /> : null}
        <h4 className="line-clamp-3 min-w-0 font-medium [overflow-wrap:anywhere]" title={title}>
          <Link
            to="/tasks/$taskId"
            params={{ taskId: task.id }}
            draggable={false}
            onClick={(e) => openInSheet(e, onOpen)}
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
          <BoardAttachments count={task.attachment_count} />
          <BoardReviewMark task={task} />
          <div className="ms-auto flex items-center gap-1">
            <PicAvatars people={task.assignees} className="relative z-10" />
            {hasMenu ? (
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
                  {targets.length > 0 ? (
                    <DropdownMenuGroup>
                      <DropdownMenuLabel>{t`Move to`}</DropdownMenuLabel>
                      {targets.map((to) => (
                        <DropdownMenuItem
                          key={to.key}
                          onClick={() => onMove(to)}
                          data-board-target={to.key}
                        >
                          <span className="min-w-0 truncate">{laneName(to)}</span>
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuGroup>
                  ) : null}
                  {targets.length > 0 && orderItems.length > 0 ? <DropdownMenuSeparator /> : null}
                  {orderItems.length > 0 ? (
                    <DropdownMenuGroup>
                      <DropdownMenuLabel>{t`Order`}</DropdownMenuLabel>
                      {orderItems.map((item) => (
                        <DropdownMenuItem
                          key={item.key}
                          onClick={() => onReorder(item.placement)}
                          data-board-order={item.key}
                        >
                          {item.label}
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuGroup>
                  ) : null}
                  {archivable ? (
                    <>
                      {targets.length > 0 || orderItems.length > 0 ? (
                        <DropdownMenuSeparator />
                      ) : null}
                      <DropdownMenuItem onClick={onArchive} data-board-archive-card={task.id}>
                        <ArchiveIcon aria-hidden="true" />
                        {t`Archive`}
                      </DropdownMenuItem>
                    </>
                  ) : null}
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
          </div>
        </div>
      </article>
    </li>
  );
}
