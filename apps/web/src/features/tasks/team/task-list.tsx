import { useLingui } from "@lingui/react/macro";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useRef, type ReactNode } from "react";

import { getListTasksQueryKey, listTasks } from "@/api/generated/endpoints/tasks/tasks";
import { BOARD_KEPT_MS, uniqueCards } from "@/features/tasks/board/board-model";
import { hasTaskFilters, type TaskFilters } from "@/features/tasks/filters/filter-model";
import { taskFilterKeys } from "@/features/tasks/filters/task-filter-bar";
import { MineList } from "@/features/tasks/mine/mine-list";
import { openedFromBoard } from "@/features/tasks/opened-from";
import { ClosedGroups, ListFrame } from "@/features/tasks/team/list-frame";
import {
  groupByDue,
  LIST_SUFFIX,
  openListParams,
  type DueGroup,
} from "@/features/tasks/team/task-list-model";
import { RowSkeletons, TaskGroup, TaskRows, useRowKeys } from "@/features/tasks/team/task-rows";
import { useTaskListMemory } from "@/features/tasks/team/use-task-list-memory";
import { EmptyState } from "@/shared/async/empty-state";
import { ErrorState } from "@/shared/async/error-state";
import { LoadingStatus } from "@/shared/async/skeletons";
import { nextCursorParam } from "@/shared/data-table/load-more";
import { useListSearch } from "@/shared/data-table/use-list-search";
import { todayInZone, useOrgTimeZone } from "@/shared/lib/org-date";

type TaskListProps = {
  divisionId: string;
  filters: TaskFilters;
  view: string;
  showRejected: boolean;
};

function DueList({ divisionId, filters, view, showRejected }: TaskListProps) {
  const { t } = useLingui();
  const search = useListSearch();
  const timeZone = useOrgTimeZone();
  const today = todayInZone(timeZone);
  const listRef = useRef<HTMLDivElement>(null);
  const { folded, fold, rememberOpened } = useTaskListMemory(
    ["list", divisionId, view, filters, showRejected],
    listRef,
  );
  const params = openListParams(divisionId, filters);
  const query = useInfiniteQuery({
    queryKey: [...getListTasksQueryKey(params), LIST_SUFFIX],
    queryFn: ({ pageParam, signal }) =>
      listTasks({ ...params, ...(pageParam ? { cursor: pageParam } : {}) }, { signal }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: nextCursorParam,
    gcTime: BOARD_KEPT_MS,
  });
  const tasks = uniqueCards(query.data ? query.data.pages.flatMap((page) => page.items) : []);
  const groups = groupByDue(tasks, today, !query.hasNextPage);
  const state = openedFromBoard(undefined);
  const labels: Record<DueGroup, string> = {
    overdue: t`Overdue`,
    today: t`Today`,
    week: t`This week`,
    later: t`Later`,
    none: t`No due date`,
  };
  useRowKeys(listRef);

  let open: ReactNode;
  if (query.isPending) {
    open = (
      <div className="mt-10 mb-3 overflow-hidden rounded-lg border bg-card pointer-coarse:mt-12">
        <LoadingStatus />
        <RowSkeletons count={8} />
      </div>
    );
  } else if (query.error && tasks.length === 0) {
    open = <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  } else if (tasks.length === 0) {
    open = hasTaskFilters(filters) ? (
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
    open = groups.map((group, index) => (
      <TaskGroup
        key={group.id}
        id={group.id}
        label={labels[group.id]}
        count={group.count}
        late={group.id === "overdue"}
        closed={folded[group.id] ?? false}
        onClosedChange={(closed) => fold(group.id, closed)}
      >
        <TaskRows
          tasks={group.tasks}
          paging={index === groups.length - 1 ? query : undefined}
          state={state}
          onOpen={rememberOpened}
        />
      </TaskGroup>
    ));
  }

  return (
    <ListFrame listRef={listRef}>
      {open}
      {query.isPending || query.hasNextPage ? null : (
        <ClosedGroups
          divisionId={divisionId}
          filters={filters}
          showRejected={showRejected}
          folded={folded}
          fold={fold}
          state={state}
          onOpen={rememberOpened}
        />
      )}
    </ListFrame>
  );
}

export default function TaskList(props: TaskListProps) {
  return props.view === "assigned" ? <MineList {...props} /> : <DueList {...props} />;
}
