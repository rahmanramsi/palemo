import { useLingui } from "@lingui/react/macro";
import type { ReactNode, RefObject } from "react";

import { standardLanes } from "@/features/tasks/board/board-model";
import type { TaskFilters } from "@/features/tasks/filters/filter-model";
import { ClosedGroup, taskColumnsClass, type RowState } from "@/features/tasks/team/task-rows";
import { cn } from "@/shared/lib/utils";

export function ListFrame({
  listRef,
  headerClassName,
  className,
  children,
}: {
  listRef: RefObject<HTMLDivElement | null>;
  headerClassName?: string;
  className?: string;
  children: ReactNode;
}) {
  const { t } = useLingui();
  return (
    <div
      ref={listRef}
      className={cn("@container/tasks min-w-0 scroll-pt-16", className)}
      data-task-list=""
    >
      <div
        aria-hidden="true"
        className={cn(
          "hidden px-3 pb-1 text-[0.8125rem] font-medium text-muted-foreground",
          taskColumnsClass,
          headerClassName,
        )}
      >
        <span>{t`Task`}</span>
        <span>{t`Status`}</span>
        <span>{t`PIC`}</span>
        <span>{t`Due`}</span>
      </div>
      {children}
    </div>
  );
}

export function ClosedGroups({
  divisionId,
  filters,
  showRejected,
  folded,
  fold,
  state,
  onOpen,
}: {
  divisionId: string;
  filters: TaskFilters;
  showRejected: boolean;
  folded: Readonly<Record<string, boolean>>;
  fold: (group: string, closed: boolean) => void;
  state: RowState;
  onOpen: (taskId: string) => void;
}) {
  const { t } = useLingui();
  return standardLanes(showRejected)
    .filter((lane) => lane.status === "done" || lane.status === "rejected")
    .map((lane) => (
      <ClosedGroup
        key={lane.key}
        divisionId={divisionId}
        lane={lane}
        label={lane.status === "done" ? t`Done` : t`Rejected`}
        filters={filters}
        closed={folded[lane.key] ?? true}
        onClosedChange={(closed) => fold(lane.key, closed)}
        state={state}
        onOpen={onOpen}
      />
    ));
}
