import { useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { EllipsisIcon, PanelRightCloseIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { TimelineScope } from "@/features/projects/timeline/timeline-cache";
import type { TimelineKit } from "@/features/projects/timeline/timeline-bar";
import { rowKey } from "@/features/projects/timeline/timeline-rows";
import { useUndatedTasks } from "@/features/projects/timeline/use-timeline-tasks";
import { canMoveDates } from "@/features/tasks/calendar/use-bar-changes";
import { ErrorState } from "@/shared/async/error-state";
import { LoadingStatus, SkeletonBlock } from "@/shared/async/skeletons";
import { flattenPages, LoadMoreButton } from "@/shared/data-table/load-more";
import { TaskStatusIcon } from "@/shared/display/task-status";
import { isPlainClick } from "@/shared/lib/plain-click";

const UNDATED = "undated";
const MOST_SKELETONS = 6;
export const undatedStop = (taskId: string) => rowKey(UNDATED, taskId);

export function UndatedPanel({
  scope,
  total,
  kit,
  busy,
  carried,
  onClose,
}: {
  scope: TimelineScope;
  total: number;
  kit: TimelineKit;
  busy: readonly string[];
  carried: string | null;
  onClose: () => void;
}) {
  const { t } = useLingui();
  const { actions, labels } = kit;
  const query = useUndatedTasks(scope, total > 0);
  const tasks = total > 0 ? flattenPages(query.data) : [];
  return (
    <aside className="tl-panel" aria-labelledby="timeline-undated">
      <div className="tl-panel-head">
        <h3 id="timeline-undated">{t`No due date`}</h3>
        <span className="text-muted-foreground tabular-nums">{total}</span>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="ms-auto pointer-coarse:size-11"
          aria-label={t`Close`}
          onClick={onClose}
        >
          <PanelRightCloseIcon aria-hidden="true" />
        </Button>
      </div>
      <div className="tl-panel-body">
        {query.error && !query.data ? (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        ) : null}
        {total > 0 && query.isPending ? (
          <div className="grid gap-1.5" aria-busy="true">
            <LoadingStatus />
            {Array.from({ length: Math.min(total, MOST_SKELETONS) }, (_, i) => (
              <SkeletonBlock key={i} className="h-12 rounded-lg" />
            ))}
          </div>
        ) : null}
        <ul>
          {tasks.map((task) => {
            const movable = canMoveDates(task) && !busy.includes(task.id);
            const key = undatedStop(task.id);
            const title = task.title;
            return (
              <li
                key={task.id}
                className="tl-undated"
                data-undated={task.id}
                data-lifted={carried === task.id || undefined}
              >
                <Link
                  to="/tasks/$taskId"
                  params={{ taskId: task.id }}
                  state={kit.cardState}
                  draggable={false}
                  data-card={task.id}
                  title={title}
                  onDragStart={(e) => e.preventDefault()}
                  onPointerDown={(e) => actions.carry(e.nativeEvent, task, movable)}
                  onContextMenu={(e) => {
                    if (actions.isPressing()) e.preventDefault();
                  }}
                  onClick={(e) => {
                    if (actions.takeSwallowedClick(e.detail)) e.preventDefault();
                    else if (isPlainClick(e)) actions.open(task.id, key);
                  }}
                >
                  <span dir="auto" className="line-clamp-2">
                    {title}
                  </span>
                  <span className="tl-undated-status">
                    <TaskStatusIcon status={task.status} />
                    {labels.task.status(task)}
                  </span>
                </Link>
                {movable ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    className="shrink-0 pointer-coarse:size-11"
                    aria-label={t`Change due date: ${title}`}
                    aria-haspopup="dialog"
                    title={t`Change due date`}
                    onClick={(e) => actions.ask(task, key, e.currentTarget, "due")}
                  >
                    <EllipsisIcon aria-hidden="true" />
                  </Button>
                ) : null}
              </li>
            );
          })}
        </ul>
        <LoadMoreButton
          hasNextPage={query.hasNextPage}
          isFetchingNextPage={query.isFetchingNextPage}
          fetchNextPage={query.fetchNextPage}
        >
          {t`Load more`}
        </LoadMoreButton>
      </div>
    </aside>
  );
}
