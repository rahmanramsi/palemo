// "Time logged" on the task page (J-S3): the caller's own entries for this task, newest first,
// 10 per page with "Load more" (sub-list in a card, so the cursor is not in the URL).
import { Trans, useLingui } from "@lingui/react/macro";
import { useInfiniteQuery } from "@tanstack/react-query";
import { TimerOffIcon } from "lucide-react";

import {
  getListMyTimeEntriesQueryKey,
  listMyTimeEntries,
} from "@/api/generated/endpoints/time-tracking/time-tracking";
import type { TimeEntry } from "@/api/generated/model/timeEntry";
import { ErrorState } from "@/shared/async/error-state";
import { LoadingStatus, SkeletonText } from "@/shared/async/skeletons";
import { flattenPages, LoadMoreButton, nextCursorParam } from "@/shared/data-table/load-more";
import { useFormat } from "@/shared/lib/format";
import { DurationText } from "@/features/time-tracking/components/elapsed-text";

const PAGE_SIZE = 10;

function EntryRow({ entry }: { entry: TimeEntry }) {
  const format = useFormat();
  return (
    <li className="grid gap-0.5 py-2 text-sm">
      <div className="flex items-baseline justify-between gap-3">
        <time dateTime={entry.started_at} className="min-w-0 truncate text-muted-foreground">
          {format.dateTime(entry.started_at)}
        </time>
        {entry.duration_seconds === null ? (
          <span className="shrink-0 font-medium">
            <Trans>Running</Trans>
          </span>
        ) : (
          <DurationText seconds={entry.duration_seconds} className="shrink-0 font-medium" />
        )}
      </div>
      {entry.auto_closed ? (
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <TimerOffIcon aria-hidden="true" className="size-3.5 shrink-0" />
          <Trans>Stopped automatically after 12 hours</Trans>
        </p>
      ) : null}
    </li>
  );
}

export function TaskTimeLog({ taskId }: { taskId: string }) {
  const { t } = useLingui();
  const params = { task_id: taskId, limit: PAGE_SIZE };
  const query = useInfiniteQuery({
    // Own suffix: same URL prefix (invalidated with every time log), but infinite-shaped data.
    queryKey: [...getListMyTimeEntriesQueryKey(params), "infinite"],
    queryFn: ({ pageParam, signal }) =>
      listMyTimeEntries({ ...params, ...(pageParam ? { cursor: pageParam } : {}) }, { signal }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: nextCursorParam,
  });
  const items = flattenPages(query.data);

  let body;
  if (query.isPending) {
    body = (
      // One text line, like the empty state that usually follows (no shift when it arrives).
      <div className="text-sm">
        <SkeletonText width="60%" />
        <LoadingStatus label={t`Loading time log…`} />
      </div>
    );
  } else if (query.isError) {
    body = (
      <ErrorState
        title={t`Time log couldn’t be loaded`}
        error={query.error}
        onRetry={() => void query.refetch()}
      />
    );
  } else if (items.length === 0) {
    body = (
      <p className="text-sm text-muted-foreground">
        <Trans>No time logged yet</Trans>
      </p>
    );
  } else {
    body = (
      <>
        <ul className="divide-y">
          {items.map((entry) => (
            <EntryRow key={entry.id} entry={entry} />
          ))}
        </ul>
        <LoadMoreButton
          hasNextPage={query.hasNextPage}
          isFetchingNextPage={query.isFetchingNextPage}
          fetchNextPage={query.fetchNextPage}
        >
          {t`Load more time entries`}
        </LoadMoreButton>
      </>
    );
  }
  return (
    <section aria-labelledby={`time-log-${taskId}`} className="grid gap-1">
      <h3 id={`time-log-${taskId}`} className="font-heading text-sm font-semibold">
        <Trans>Time logged</Trans>
      </h3>
      {body}
    </section>
  );
}
