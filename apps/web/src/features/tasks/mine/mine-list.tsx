import { useLingui } from "@lingui/react/macro";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

import type { MyTaskGroupName } from "@/api/generated/model/myTaskGroupName";
import type { Task } from "@/api/generated/model/task";
import { holdRealtimeUpdates } from "@/app/realtime/stream";
import { hasTaskFilters, type TaskFilters } from "@/features/tasks/filters/filter-model";
import { taskFilterKeys } from "@/features/tasks/filters/task-filter-bar";
import { useMineGroupLabels } from "@/features/tasks/mine/labels";
import type { MineActions } from "@/features/tasks/mine/mine-actions";
import {
  spotAtIndex,
  stepNeedsMore,
  stepSpot,
  type MineSpot,
  type MineTasks,
} from "@/features/tasks/mine/mine-model";
import { useMineMoves } from "@/features/tasks/mine/use-mine-moves";
import { useMineTasks } from "@/features/tasks/mine/use-mine-tasks";
import { useRowDrag } from "@/features/tasks/mine/use-row-drag";
import { openedFromBoard } from "@/features/tasks/opened-from";
import { ClosedGroups, ListFrame } from "@/features/tasks/team/list-frame";
import { RowSkeletons, TaskGroup, TaskRows, useRowKeys } from "@/features/tasks/team/task-rows";
import { useTaskListMemory } from "@/features/tasks/team/use-task-list-memory";
import { EmptyState } from "@/shared/async/empty-state";
import { ErrorState } from "@/shared/async/error-state";
import { LoadingStatus } from "@/shared/async/skeletons";
import { useListSearch } from "@/shared/data-table/use-list-search";

export function MineList({
  divisionId,
  filters,
  view,
  showRejected,
}: {
  divisionId: string;
  filters: TaskFilters;
  view: string;
  showRejected: boolean;
}) {
  const { t } = useLingui();
  const search = useListSearch();
  const labels = useMineGroupLabels();
  const listRef = useRef<HTMLDivElement>(null);
  const { folded, fold, rememberOpened } = useTaskListMemory(
    ["list", divisionId, view, filters, showRejected],
    listRef,
  );
  const { query, key, pagingOf, loadAfter } = useMineTasks(divisionId, filters);
  const { move } = useMineMoves(divisionId, key, labels);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [state] = useState(() => openedFromBoard(undefined));
  const data = query.data;
  useRowKeys(listRef);

  const taskOf = (id: string): Task | undefined =>
    data?.pages.flatMap((page) => page.items).find((task) => task.id === id);
  const rowLink = (id: string) =>
    listRef.current?.querySelector<HTMLElement>(
      `[data-mine-group] [data-task-row="${CSS.escape(id)}"] a[data-task-open]`,
    ) ?? null;
  const isFolded = (group: MyTaskGroupName) => folded[group] ?? false;

  const { drag, spot, ghostRef, begin, takeSwallowedClick } = useRowDrag(listRef, {
    drop: (id, to) => {
      const task = taskOf(id);
      if (!data || !task) return;
      move(
        task,
        to.index === null
          ? { group: to.group, placement: {} }
          : spotAtIndex(data, id, to.group, to.index),
      );
    },
    held: setMenuFor,
  });
  const dragging = drag !== null;
  useEffect(() => (dragging ? holdRealtimeUpdates() : undefined), [dragging]);

  const focusNext = useRef<{ id: string; near: HTMLElement | undefined } | null>(null);
  useLayoutEffect(() => {
    const wanted = focusNext.current;
    if (!wanted) return;
    focusNext.current = null;
    const link = rowLink(wanted.id) ?? (wanted.near?.isConnected ? wanted.near : null);
    link?.focus({ preventScroll: true });
    link?.closest("[data-task-row]")?.scrollIntoView({ block: "nearest" });
  }, [data]);
  const moveWithFocus = (task: Task, to: MineSpot) => {
    const links = [...(listRef.current?.querySelectorAll<HTMLElement>("a[data-task-open]") ?? [])];
    const at = links.findIndex((link) => link === rowLink(task.id));
    focusNext.current = { id: task.id, near: links[at + 1] ?? links[at - 1] };
    if (!move(task, to)) focusNext.current = null;
  };

  const current: MineActions = {
    grab: begin,
    takeSwallowedClick,
    menu: setMenuFor,
    moveTo: (task, group) => {
      setMenuFor(null);
      moveWithFocus(task, { group, placement: {} });
    },
    step: (task, by) => {
      const stepIn = (shown: MineTasks, go: (task: Task, to: MineSpot) => void) => {
        const to = stepSpot(shown, task.id, by);
        if (to) go(task, isFolded(to.group) ? { group: to.group, placement: {} } : to);
      };
      if (!data) return;
      if (!stepNeedsMore(data, task.id, by)) return stepIn(data, moveWithFocus);
      void loadAfter(task.id).then((shown) => {
        if (!shown) return;
        const row = rowLink(task.id)?.closest("[data-task-row]");
        stepIn(shown, row?.contains(document.activeElement) ? moveWithFocus : move);
      });
    },
    rowLink,
  };
  const latest = useRef(current);
  useLayoutEffect(() => {
    latest.current = current;
  });
  const [actions] = useState<MineActions>(() => ({
    grab: (event, row) => latest.current.grab(event, row),
    takeSwallowedClick: () => latest.current.takeSwallowedClick(),
    menu: (id) => latest.current.menu(id),
    moveTo: (task, group) => latest.current.moveTo(task, group),
    step: (task, by) => latest.current.step(task, by),
    rowLink: (id) => latest.current.rowLink(id),
  }));

  const lifted = drag ? taskOf(drag.id) : undefined;
  const lineAt = (group: MyTaskGroupName, others: readonly string[], id: string) => {
    if (spot?.group !== group || spot.index === null) return null;
    if (others[spot.index] === id) return "above";
    return spot.index >= others.length && others.at(-1) === id ? "below" : null;
  };

  let open: ReactNode;
  if (query.isPending) {
    open = (
      <TaskGroup
        id="new"
        label={labels.new}
        count={null}
        closed={false}
        onClosedChange={() => undefined}
      >
        <LoadingStatus />
        <RowSkeletons count={8} />
      </TaskGroup>
    );
  } else if (!data) {
    open = <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  } else if (data.pages.every((page) => page.total === 0)) {
    open = hasTaskFilters({ ...filters, pic: undefined }) ? (
      <EmptyState
        kind="no-results"
        title={filters.q ? t`No tasks match “${filters.q}”` : t`No tasks match these filters`}
        onClearFilters={() => search.clearFilters(["q", ...taskFilterKeys])}
        className="mb-3"
      />
    ) : (
      <EmptyState kind="no-data" title={t`No tasks yet`} className="mb-3" />
    );
  } else {
    open = data.pages.map((page) => {
      const others = page.items.flatMap(({ id }) => (id === drag?.id ? [] : [id]));
      return (
        <TaskGroup
          key={page.group}
          id={page.group}
          label={labels[page.group]}
          count={page.total > 0 ? String(page.total) : null}
          closed={isFolded(page.group)}
          onClosedChange={(closed) => fold(page.group, closed)}
          over={spot?.group === page.group}
        >
          {page.items.length === 0 && page.next_cursor === null ? null : (
            <TaskRows
              tasks={page.items}
              paging={pagingOf(page)}
              state={state}
              onOpen={rememberOpened}
              mineOf={(task) => ({
                group: page.group,
                lifted: drag?.id === task.id,
                line: lineAt(page.group, others, task.id),
                menuOpen: menuFor === task.id,
                actions,
              })}
            />
          )}
        </TaskGroup>
      );
    });
  }

  return (
    <ListFrame
      listRef={listRef}
      className="group/mine data-dragging:[&_a]:pointer-events-none [&_[data-row-skeleton]]:pe-12 [&_[data-task-row]]:pe-12"
      headerClassName="pe-12"
    >
      {open}
      {data ? (
        <ClosedGroups
          divisionId={divisionId}
          filters={filters}
          showRejected={showRejected}
          folded={folded}
          fold={fold}
          state={state}
          onOpen={rememberOpened}
        />
      ) : null}
      {drag && lifted
        ? createPortal(
            <div
              ref={ghostRef}
              aria-hidden="true"
              data-mine-ghost=""
              className="pointer-events-none invisible fixed top-0 left-0 z-50 truncate rounded-lg border bg-raised px-3 py-2.5 text-sm font-medium shadow-lg"
              style={{ width: drag.width }}
            >
              {lifted.title}
            </div>,
            document.body,
          )
        : null}
    </ListFrame>
  );
}
