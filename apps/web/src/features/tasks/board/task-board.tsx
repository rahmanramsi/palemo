import { useLingui as useLinguiRuntime } from "@lingui/react";
import { hashKey, useQueryClient } from "@tanstack/react-query";
import { Suspense, useEffect, useRef } from "react";
import { createPortal } from "react-dom";

import { useGetProject, useListBoardColumns } from "@/api/generated/endpoints/projects/projects";
import { createTask } from "@/api/generated/endpoints/tasks/tasks";
import type { Task } from "@/api/generated/model/task";
import type { TaskCreate } from "@/api/generated/model/taskCreate";
import { holdRealtimeUpdates } from "@/app/realtime/stream";
import { useSession } from "@/app/session";
import { ScrollArea } from "@/components/ui/scroll-area";
import { CardGhost, type CardActions } from "@/features/tasks/board/board-card";
import { BoardColumn } from "@/features/tasks/board/board-column";
import { BoardDialogs } from "@/features/tasks/board/board-dialogs";
import { fillHeight } from "@/features/tasks/board/board-fill";
import {
  BOARD_FILL_H,
  appendToPages,
  boardLanes,
  laneOf,
  placementAt,
  quickAddTarget,
  standardLanes,
  type BoardBar,
  type BoardLane,
  type BoardScope,
} from "@/features/tasks/board/board-model";
import { asTask, findOnPages, type BoardPages } from "@/features/tasks/board/board-pages";
import { BoardSkeleton } from "@/features/tasks/board/board-skeleton";
import { laneKey } from "@/features/tasks/board/lane-query";
import { useBoardMemory } from "@/features/tasks/board/use-board-memory";
import { useCardDrag, type CardDrop } from "@/features/tasks/board/use-card-drag";
import { useCardMoves } from "@/features/tasks/board/use-card-moves";
import type { TaskFilters } from "@/features/tasks/filters/filter-model";
import { openedFromBoard } from "@/features/tasks/opened-from";
import { storeTask } from "@/features/tasks/queries";
import { useDivisionQuickAdd, type QuickAddBase } from "@/features/tasks/quick-add";
import { showErrorToast } from "@/shared/async/action-error-toast";
import { ErrorState } from "@/shared/async/error-state";
import { taskStatusLabels } from "@/shared/display/task-status";
import { useIdempotentAction } from "@/shared/forms/use-idempotency-key";
import { lazyWithRetry } from "@/shared/lib/lazy";
import { invalidateAfterTaskChange } from "@/shared/lib/task-cache";
import { cn } from "@/shared/lib/utils";

const BoardDecisionDialog = lazyWithRetry(
  () => import("@/features/tasks/board/board-decision-dialog"),
);

const noFilters: TaskFilters = {};

function useQuickAddBase(scope: BoardScope): QuickAddBase | null {
  const projectId = scope.project_id;
  const project = useGetProject(projectId ?? "", { query: { enabled: Boolean(projectId) } }).data;
  const inDivision = useDivisionQuickAdd(projectId ? undefined : scope.division_id);
  if (!projectId) return inDivision;
  if (project?.status !== "active" || project.permissions?.can_create_tasks !== true) return null;
  return { division_id: project.division_id, project_id: project.id, assignee_ids: [] };
}

export default function TaskBoard({
  scope,
  showRejected = false,
  label,
  filters = noFilters,
  bar,
}: {
  scope: BoardScope;
  showRejected?: boolean;
  label: string;
  filters?: TaskFilters | undefined;
  bar: BoardBar;
}) {
  const { i18n } = useLinguiRuntime();
  const queryClient = useQueryClient();
  const projectId = scope.project_id;
  const project = useGetProject(projectId ?? "", { query: { enabled: Boolean(projectId) } });
  const columns = useListBoardColumns(projectId ?? "", {
    query: { enabled: Boolean(projectId) },
  });
  const boardRef = useRef<HTMLDivElement>(null);
  const shown = !projectId || columns.data !== undefined;
  const { added, setAdded, rememberOpened } = useBoardMemory(
    [scope, filters, showRejected],
    boardRef,
    shown,
  );
  const cardState = openedFromBoard(projectId ? project.data?.name : undefined);
  const custom = projectId && columns.data?.customized ? columns.data.items : null;
  const lanes = custom ? boardLanes(custom, showRejected) : standardLanes(showRejected);
  const targets = custom ? boardLanes(custom, true) : standardLanes(true);
  const showProject = projectId === undefined;
  const quickAdd = useQuickAddBase(scope);
  const viewerId = useSession().me?.user.id;

  const dropAdded = (id: string) =>
    setAdded((prev) => {
      const entries = Object.entries(prev);
      if (!entries.some(([, list]) => list.some((x) => x.id === id))) return prev;
      return Object.fromEntries(entries.map(([k, list]) => [k, list.filter((x) => x.id !== id)]));
    });

  const { move, busy, moved, deciding, closeDecision } = useCardMoves({
    scope,
    filters,
    lanes,
    onPlaced: dropAdded,
  });

  const cardOf = (id: string): Task | undefined => {
    for (const lane of lanes) {
      const pages = queryClient.getQueryData<BoardPages>(laneKey(scope, lane, filters));
      const task = findOnPages(pages, id);
      if (task) return task;
    }
    return Object.values(added)
      .flat()
      .find((task) => task.id === id);
  };

  const onDrop = ({ id, from, to, ids }: CardDrop) => {
    const task = cardOf(id);
    const fromLane = lanes.find((lane) => lane.key === from.lane);
    const toLane = lanes.find((lane) => lane.key === to.lane);
    if (!task || !fromLane || !toLane) return;
    move({ task, from: fromLane, to: toLane, placement: placementAt(ids, id, to.index) });
  };
  const { drag, spot, ghostRef, begin, takeSwallowedClick } = useCardDrag(boardRef, shown, onDrop);
  const holdingLiveUpdates = drag !== null || busy.length > 0;
  useEffect(() => (holdingLiveUpdates ? holdRealtimeUpdates() : undefined), [holdingLiveUpdates]);

  const focusAfterMenu = (id: string, from: BoardLane) =>
    window.setTimeout(() => {
      const board = boardRef.current;
      const link =
        board?.querySelector<HTMLElement>(
          `[data-board-card="${CSS.escape(id)}"] a[data-board-open]`,
        ) ??
        board?.querySelector<HTMLElement>(
          `[data-board-column="${CSS.escape(from.key)}"] :is(a[data-board-open], [data-board-add])`,
        );
      link?.focus();
    }, 50);

  const keepFocusInColumn = (id: string, from: BoardLane) => {
    const column = boardRef.current?.querySelector(`[data-board-column="${CSS.escape(from.key)}"]`);
    const links = [...(column?.querySelectorAll<HTMLElement>("a[data-board-open]") ?? [])];
    const at = links.findIndex((link) => link.closest(`[data-board-card="${CSS.escape(id)}"]`));
    const next =
      links[at + 1] ??
      links[at - 1] ??
      column?.querySelector<HTMLElement>("[data-board-add]") ??
      boardRef.current;
    next?.focus({ preventScroll: true });
  };

  const actions: CardActions = {
    cardState,
    viewerId,
    onOpen: rememberOpened,
    onGrab: begin,
    takeSwallowedClick,
    onPick: (task, from, to) => {
      move({ task, from, to, placement: {} });
      focusAfterMenu(task.id, from);
    },
    onFinish: (task, from, action) => {
      const status = action === "submit" ? "review" : "done";
      const to = lanes.find((lane) => lane.status === status);
      if (!to) return;
      keepFocusInColumn(task.id, from);
      move({ task, from, to, placement: {} });
    },
  };

  const create = useIdempotentAction((body: TaskCreate, key) =>
    createTask(body, { "Idempotency-Key": key }),
  );

  const quickCreate = async (lane: BoardLane, title: string): Promise<boolean> => {
    if (!quickAdd) return false;
    try {
      const detail = await create({ ...quickAdd, title, ...quickAddTarget(lane) });
      storeTask(queryClient, detail);
      const task = asTask(detail);
      const boardKeys = new Set(lanes.map((l) => hashKey(laneKey(scope, l, filters))));
      queryClient.setQueryData<BoardPages>(
        laneKey(scope, laneOf(task, lanes) ?? lane, filters),
        (d) => (d?.pages.at(-1)?.next_cursor ? d : appendToPages(d, task)),
      );
      setAdded((prev) => ({ ...prev, [lane.key]: [...(prev[lane.key] ?? []), task] }));
      void invalidateAfterTaskChange(queryClient, detail, (key) => boardKeys.has(hashKey(key)));
      return true;
    } catch (e) {
      showErrorToast(i18n, e);
      return false;
    }
  };

  if (!shown) {
    return columns.error ? (
      <ErrorState error={columns.error} onRetry={() => void columns.refetch()} />
    ) : (
      <BoardSkeleton />
    );
  }

  const lifted = drag ? cardOf(drag.id) : undefined;
  return (
    <div className="grid" data-task-board="">
      <ScrollArea
        ref={fillHeight}
        orientation="horizontal"
        className={cn("max-md:-mx-4", BOARD_FILL_H)}
        contentClassName="w-full"
        viewportProps={{
          ref: boardRef,
          className:
            "overscroll-x-contain max-md:snap-x max-md:snap-mandatory data-dragging:snap-none data-dragging:**:cursor-grabbing",
        }}
      >
        <ul
          aria-label={label}
          data-board=""
          className="flex h-full gap-2.5 max-md:px-4 max-md:after:w-1.5 max-md:after:shrink-0"
        >
          {lanes.map((lane) => (
            <BoardColumn
              key={lane.key}
              scope={scope}
              lane={lane}
              targets={targets}
              name={lane.name ?? i18n._(taskStatusLabels[lane.status])}
              filters={filters}
              added={added[lane.key]}
              canAdd={quickAdd !== null}
              showProject={showProject}
              liftedId={drag?.from.lane === lane.key ? drag.id : null}
              dropIndex={spot?.lane === lane.key ? spot.index : null}
              dropHeight={drag?.height ?? 0}
              busy={busy}
              moved={moved}
              actions={actions}
              onCreate={quickCreate}
            />
          ))}
        </ul>
      </ScrollArea>
      {drag && lifted
        ? createPortal(
            <div
              ref={ghostRef}
              aria-hidden="true"
              data-board-ghost=""
              className="pointer-events-none invisible fixed top-0 left-0 z-50"
              style={{ width: drag.width }}
            >
              <CardGhost task={lifted} showProject={showProject} viewerId={viewerId} />
            </div>,
            document.body,
          )
        : null}
      <BoardDialogs
        bar={bar}
        scope={scope}
        filters={filters}
        divisionId={projectId ? project.data?.division_id : scope.division_id || undefined}
        columns={columns.data}
      />
      <Suspense fallback={null}>
        {deciding ? (
          <BoardDecisionDialog
            task={deciding.task}
            reviewId={deciding.reviewId}
            decision={deciding.decision}
            onClose={closeDecision}
          />
        ) : null}
      </Suspense>
    </div>
  );
}
