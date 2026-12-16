import type { ReactNode } from "react";

import { msg } from "@lingui/core/macro";
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { Plural, useLingui } from "@lingui/react/macro";
import { getRouteApi, Link } from "@tanstack/react-router";
import { BellIcon, CheckCheckIcon } from "lucide-react";

import { useGetMyUnreadNotificationCount } from "@/api/generated/endpoints/me/me";
import type { NotificationGroup } from "@/api/generated/model/notificationGroup";
import { Button } from "@/components/ui/button";
import { notificationIcons, notificationLabels } from "@/features/collaboration/labels";
import { useInbox, useMarkAllRead, useMarkSubjectsRead } from "@/features/collaboration/queries";
import { useActionErrorToast } from "@/shared/async/action-error-toast";
import { EmptyState } from "@/shared/async/empty-state";
import { ErrorState } from "@/shared/async/error-state";
import { LoadingStatus } from "@/shared/async/skeletons";
import { PageHeader } from "@/shared/components/page";
import { taskStatusLabels } from "@/shared/display/task-status";
import { flattenPages, LoadMoreButton } from "@/shared/data-table/load-more";
import { useListSearch } from "@/shared/data-table/use-list-search";
import { RelativeTime } from "@/shared/display/relative-time";
import { SelectField } from "@/shared/forms/select-field";
import { cn } from "@/shared/lib/utils";

const routeApi = getRouteApi("/_app/inbox");
const title = msg`Inbox`;

type InboxFilter = "all" | "unread";

export function InboxPage() {
  const { t } = useLingui();
  const search = routeApi.useSearch();
  const list = useListSearch();
  const filter: InboxFilter = search.filter ?? "all";
  const query = useInbox(filter);
  const unread = useGetMyUnreadNotificationCount();
  const markRead = useMarkSubjectsRead();
  const markAll = useMarkAllRead();
  const showError = useActionErrorToast();
  const groups = flattenPages(query.data);
  const hasUnread = (unread.data?.count ?? 0) > 0 || groups.some((g) => g.unread_count > 0);

  let body;
  if (query.error) {
    body = (
      <ErrorState
        title={t`Notifications couldn’t be loaded`}
        error={query.error}
        onRetry={() => void query.refetch()}
      />
    );
  } else if (!query.data) {
    body = <LoadingStatus />;
  } else if (groups.length === 0) {
    body = (
      <EmptyState
        kind="no-data"
        icon={<BellIcon aria-hidden="true" className="size-5" />}
        title={filter === "unread" ? t`No unread notifications` : t`No notifications`}
      />
    );
  } else {
    body = (
      <div>
        <ul className="divide-y rounded-xl border" data-slot="inbox-list">
          {groups.map((group) => (
            <li key={group.subject_id}>
              <InboxRow
                group={group}
                onOpen={() => {
                  if (group.unread_count > 0)
                    markRead.mutate([group.subject_id], {
                      onError: (error) => showError(error, () => query.refetch()),
                    });
                }}
              />
            </li>
          ))}
        </ul>
        <LoadMoreButton
          hasNextPage={query.hasNextPage}
          isFetchingNextPage={query.isFetchingNextPage}
          fetchNextPage={query.fetchNextPage}
        >
          {t`Load more`}
        </LoadMoreButton>
      </div>
    );
  }

  return (
    <>
      <PageHeader
        title={title}
        actions={
          hasUnread ? (
            <Button
              type="button"
              variant="outline"
              aria-disabled={markAll.isPending || undefined}
              onClick={() => {
                if (markAll.isPending) return;
                markAll.mutate(undefined, {
                  onError: (error) => showError(error, () => query.refetch()),
                });
              }}
            >
              <CheckCheckIcon aria-hidden="true" data-icon="inline-start" />
              {t`Mark all as read`}
            </Button>
          ) : null
        }
      />
      <div className="grid max-w-3xl gap-4">
        <div role="search" aria-label={t`Filter notifications`} className="w-full sm:w-56">
          <SelectField<InboxFilter>
            label={t`Show`}
            value={filter}
            options={[
              { value: "all", label: t`All` },
              { value: "unread", label: t`Unread` },
            ]}
            onChange={(value) =>
              list.setFilters({ filter: value === "unread" ? "unread" : undefined })
            }
          />
        </div>
        {body}
      </div>
    </>
  );
}

type RowTarget =
  | { kind: "task"; taskId: string; commentId: string | null }
  | { kind: "kpi"; kpiId: string }
  | { kind: "overdue"; divisionId: string }
  | { kind: "reviews" }
  | { kind: "overview" };

function rowTarget(group: NotificationGroup): RowTarget | null {
  const latest = group.latest;
  if (group.subject_type === "task") {
    return group.task
      ? { kind: "task", taskId: group.task.id, commentId: latest.comment_id }
      : null;
  }
  if (group.subject_type === "kpi") return group.kpi ? { kind: "kpi", kpiId: group.kpi.id } : null;
  const digest = latest.digest;
  if (group.subject_type === "division") {
    if (!group.division) return null;
    if (digest && digest.overdue_tasks === 0 && digest.pending_reviews > 0) return { kind: "reviews" };
    return { kind: "overdue", divisionId: group.division.id };
  }
  if (!digest) return null;
  return digest.overdue_tasks === 0 && digest.pending_reviews > 0
    ? { kind: "reviews" }
    : { kind: "overview" };
}

function RowLink({
  target,
  className,
  onClick,
  children,
}: {
  target: RowTarget;
  className: string;
  onClick: () => void;
  children: ReactNode;
}) {
  switch (target.kind) {
    case "task":
      return (
        <Link
          to="/tasks/$taskId"
          params={{ taskId: target.taskId }}
          search={target.commentId ? { comment: target.commentId } : {}}
          onClick={onClick}
          className={className}
        >
          {children}
        </Link>
      );
    case "kpi":
      return (
        <Link to="/kpis/$kpiId" params={{ kpiId: target.kpiId }} onClick={onClick} className={className}>
          {children}
        </Link>
      );
    case "overdue":
      return (
        <Link
          to="/overview/overdue-tasks"
          search={{ division: target.divisionId }}
          onClick={onClick}
          className={className}
        >
          {children}
        </Link>
      );
    case "reviews":
      return (
        <Link to="/reviews" onClick={onClick} className={className}>
          {children}
        </Link>
      );
    case "overview":
      return (
        <Link to="/overview" onClick={onClick} className={className}>
          {children}
        </Link>
      );
  }
}

function useSubjectTitle(group: NotificationGroup): string | null {
  const { t } = useLingui();
  switch (group.subject_type) {
    case "task":
      return group.task?.title ?? null;
    case "kpi":
      return group.kpi?.name ?? null;
    case "division":
      return group.division?.name ?? null;
    case "organization":
      return group.latest.digest ? t`All divisions` : null;
  }
}

function InboxRow({ group, onOpen }: { group: NotificationGroup; onOpen: () => void }) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const latest = group.latest;
  const Icon = notificationIcons[latest.kind];
  const unread = group.unread_count > 0;
  const others = group.total_count - 1;
  const subjectTitle = useSubjectTitle(group);
  const target = rowTarget(group);
  const unavailable =
    group.subject_type === "task"
      ? t`Task unavailable`
      : group.subject_type === "kpi"
        ? t`KPI unavailable`
        : t`Digest unavailable`;
  const content = (
    <>
      <span
        aria-hidden="true"
        className={cn(
          "mt-0.5 grid size-8 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground",
          unread && "bg-primary/10 text-primary",
        )}
      >
        <Icon className="size-4" />
      </span>
      <span className="grid min-w-0 flex-1 gap-0.5">
        <span className="flex min-w-0 items-baseline gap-2">
          <span
            className={cn(
              "min-w-0 flex-1 truncate text-sm",
              unread ? "font-semibold text-foreground" : "font-medium",
              !subjectTitle && "text-muted-foreground italic",
            )}
          >
            {unread ? <span className="sr-only">{t`Unread`}, </span> : null}
            {subjectTitle ?? unavailable}
          </span>
          {unread ? (
            <span
              aria-hidden="true"
              data-slot="unread-dot"
              className="size-2 shrink-0 rounded-full bg-primary"
            />
          ) : null}
        </span>
        <span className="flex min-w-0 flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
          <span>{i18n._(notificationLabels[latest.kind])}</span>
          {latest.task_status ? <span>· {i18n._(taskStatusLabels[latest.task_status])}</span> : null}
          {latest.digest && subjectTitle ? (
            <>
              <span data-slot="digest-overdue">
                · <Plural value={latest.digest.overdue_tasks} one="# overdue" other="# overdue" />
              </span>
              <span data-slot="digest-reviews">
                ·{" "}
                <Plural
                  value={latest.digest.pending_reviews}
                  one="# review waiting"
                  other="# reviews waiting"
                />
              </span>
            </>
          ) : null}
          {latest.actor ? <span className="min-w-0 truncate">· {latest.actor.name}</span> : null}
          {others > 0 ? (
            <span>
              · <Plural value={others} one="# more" other="# more" />
            </span>
          ) : null}
        </span>
      </span>
    </>
  );
  const row = "flex items-start gap-3 px-4 py-3";
  if (!target || !subjectTitle) {
    return (
      <div className={row}>
        {content}
        <RelativeTime
          timestamp={latest.created_at}
          className="shrink-0 text-xs text-muted-foreground"
        />
      </div>
    );
  }
  return (
    <div className="relative flex items-start hover:bg-muted/50">
      <RowLink
        target={target}
        onClick={onOpen}
        className={cn(row, "min-w-0 flex-1 rounded-none focus-visible:-outline-offset-2")}
      >
        {content}
      </RowLink>
      <span className="shrink-0 py-3 pe-4">
        <RelativeTime timestamp={latest.created_at} className="text-xs text-muted-foreground" />
      </span>
    </div>
  );
}
