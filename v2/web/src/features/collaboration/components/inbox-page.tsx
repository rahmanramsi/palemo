import { useLingui } from "@lingui/react/macro";
import { getRouteApi } from "@tanstack/react-router";
import {
  AlarmClockIcon,
  ArchiveIcon,
  BellIcon,
  CheckCheckIcon,
  InboxIcon,
  MoreHorizontalIcon,
  type LucideIcon,
} from "lucide-react";
import { useRef, useState, type RefObject } from "react";

import { createIdempotencyKey } from "@/api/client";
import type { NotificationBulkAction } from "@/api/generated/model/notificationBulkAction";
import type { NotificationGroup } from "@/api/generated/model/notificationGroup";
import type { Snooze } from "@/api/generated/model/snooze";
import { useSession } from "@/app/session";
import { useInboxUnread } from "@/app/shell/inbox-unread";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "@/components/ui/toast-manager";
import { InboxRow, SnoozedInboxRow } from "@/features/collaboration/components/inbox-row";
import { UnfollowArchiveDialog } from "@/features/collaboration/components/unfollow-archive-dialog";
import {
  inboxTabs,
  notificationStateOf,
  rowAfterRemoval,
  snoozeToRestore,
  type InboxRowAction,
  type InboxTab,
} from "@/features/collaboration/inbox-model";
import { useInboxTab } from "@/features/collaboration/inbox-tab";
import {
  useArchiveSubjects,
  useInbox,
  useInboxBulk,
  useMarkSubjectsRead,
  useMarkSubjectsUnread,
  useUnarchiveSubjects,
  useUndoInbox,
  useUnfollowArchive,
} from "@/features/collaboration/queries";
import { useSnoozeActions, useSnoozeDialog, useSnoozes } from "@/features/collaboration/snooze";
import { snoozeVariables, useSnoozeTask } from "@/features/collaboration/snooze/queries";
import { useActionErrorToast } from "@/shared/async/action-error-toast";
import { EmptyState } from "@/shared/async/empty-state";
import { ErrorState } from "@/shared/async/error-state";
import { LoadingStatus, SkeletonBlock, SkeletonText } from "@/shared/async/skeletons";
import { cardClass } from "@/shared/components/card";
import { PageFrame } from "@/shared/components/page-frame";
import { ViewToggle } from "@/shared/components/view-toggle";
import { ListToolbar } from "@/shared/data-table/list-toolbar";
import { flattenPages, LoadMoreButton } from "@/shared/data-table/load-more";
import { useListSearch } from "@/shared/data-table/use-list-search";
import { SelectField } from "@/shared/forms/select-field";
import { useIdempotencyKey } from "@/shared/forms/use-idempotency-key";
import { cn } from "@/shared/lib/utils";
import { ConfirmDialog } from "@/shared/overlays/confirm-dialog";

const routeApi = getRouteApi("/_app/inbox");
const inboxListClass = cn(cardClass, "divide-y overflow-hidden outline-none");
const UNDO_MS = 10_000;
const FOCUS_WAIT_FRAMES = 120;

type InboxFilter = "all" | "unread";

const tabIcons: Record<InboxTab, LucideIcon> = {
  active: InboxIcon,
  snoozed: AlarmClockIcon,
  archived: ArchiveIcon,
};

export function InboxPage() {
  const { t } = useLingui();
  const search = routeApi.useSearch();
  const list = useListSearch();
  const { me } = useSession();
  const divisionId = me?.active_division_id ?? "";
  const [tab, setTab] = useInboxTab(me?.user.id ?? "", divisionId);
  const filter: InboxFilter = search.filter ?? "all";
  const snoozed = tab === "snoozed";
  const query = useInbox(notificationStateOf(tab), filter, !snoozed);
  const snoozes = useSnoozes(snoozed);
  const snoozeDialog = useSnoozeDialog();
  const snoozeActions = useSnoozeActions();
  const snoozeTask = useSnoozeTask();
  const markRead = useMarkSubjectsRead();
  const markUnread = useMarkSubjectsUnread();
  const archive = useArchiveSubjects();
  const unarchive = useUnarchiveSubjects();
  const unfollowArchive = useUnfollowArchive();
  const undo = useUndoInbox();
  const [unfollowFor, setUnfollowFor] = useState<string | null>(null);
  const showError = useActionErrorToast();
  const listRef = useRef<HTMLUListElement>(null);
  const areaRef = useRef<HTMLDivElement>(null);
  const groups = flattenPages(query.data);
  const snoozeItems = flattenPages(snoozes.data);
  const reload = () => query.refetch();
  const onError = (error: unknown) => showError(error, reload);

  const focusAfterRemoval = (removedId: string) => {
    const ids = snoozed ? snoozeItems.map((s) => s.task_id) : groups.map((g) => g.subject_id);
    const nextId = rowAfterRemoval(ids, removedId);
    const rowOf = (id: string) =>
      [...(areaRef.current?.querySelectorAll<HTMLElement>("[data-slot=inbox-row]") ?? [])].find(
        (row) => row.dataset["subjectId"] === id,
      );
    let frames = 0;
    const step = () => {
      frames += 1;
      const waiting =
        rowOf(removedId) !== undefined ||
        document.querySelector('[data-slot="alert-dialog-content"]') !== null;
      if (waiting) {
        if (frames < FOCUS_WAIT_FRAMES) requestAnimationFrame(step);
        return;
      }
      const active = document.activeElement;
      if (active && active !== document.body && active.isConnected) return;
      const next = nextId
        ? rowOf(nextId)?.querySelector<HTMLElement>("a[href], [tabindex='0'], button")
        : undefined;
      (next ?? listRef.current ?? areaRef.current)?.focus();
    };
    requestAnimationFrame(step);
  };

  const restoreSnooze = (taskId: string, until: string | undefined) => {
    const restore = snoozeToRestore(until);
    if (restore) snoozeTask.mutate(snoozeVariables(taskId, { until: restore }), { onError });
  };

  const runAction = (action: InboxRowAction, subjectId: string, snoozedUntil?: string) => {
    const ids = [subjectId];
    switch (action) {
      case "read":
        markRead.mutate(ids, { onError });
        return;
      case "unread":
        markUnread.mutate(ids, { onError });
        return;
      case "archive":
        archive.mutate(ids, {
          onError,
          onSuccess: () => {
            toast.add({
              type: "success",
              title: t`Archived`,
              timeout: UNDO_MS,
              actionProps: {
                children: t`Undo`,
                onClick: () =>
                  unarchive.mutate(ids, {
                    onError,
                    onSuccess: () => restoreSnooze(subjectId, snoozedUntil),
                  }),
              },
            });
          },
        });
        focusAfterRemoval(subjectId);
        return;
      case "unarchive":
        unarchive.mutate(ids, { onError });
        focusAfterRemoval(subjectId);
        return;
      case "return":
        snoozeActions.returnNow(subjectId);
        focusAfterRemoval(subjectId);
        return;
      case "cancel_snooze":
        snoozeActions.cancel(subjectId);
        focusAfterRemoval(subjectId);
        return;
      case "snooze":
      case "reschedule":
        snoozeDialog.pickDate(subjectId);
    }
  };

  const runUnfollow = (taskId: string, includeSubtasks: boolean) => {
    const snoozedUntil = snoozed ? snoozeItems.find((s) => s.task_id === taskId)?.until : undefined;
    unfollowArchive.mutate(
      { subjectId: taskId, includeSubtasks, key: createIdempotencyKey() },
      {
        onError,
        onSuccess: ({ undo_token: token }) => {
          toast.add({
            type: "success",
            title: t`Unfollowed and archived`,
            ...(token
              ? {
                  timeout: UNDO_MS,
                  actionProps: {
                    children: t`Undo`,
                    onClick: () =>
                      undo.mutate(
                        { token, restoresFollow: true },
                        { onError, onSuccess: () => restoreSnooze(taskId, snoozedUntil) },
                      ),
                  },
                }
              : {}),
          });
        },
      },
    );
    focusAfterRemoval(taskId);
  };

  const onUnfollow = (taskId: string, withSubtasks: boolean) => {
    if (withSubtasks) setUnfollowFor(taskId);
    else runUnfollow(taskId, false);
  };

  const onAction = (action: InboxRowAction, group: NotificationGroup) =>
    runAction(action, group.subject_id);

  const onSnoozedAction = (action: InboxRowAction, snooze: Snooze) =>
    runAction(action, snooze.task_id, snooze.until);

  let body;
  if (snoozed) {
    body = (
      <SnoozedList
        query={snoozes}
        items={snoozeItems}
        listRef={listRef}
        onAction={onSnoozedAction}
        onPickDate={snoozeDialog.pickDate}
        onUnfollow={onUnfollow}
      />
    );
  } else if (query.error) {
    body = (
      <ErrorState
        title={t`Notifications couldn’t be loaded`}
        error={query.error}
        onRetry={() => void reload()}
      />
    );
  } else if (!query.data) {
    body = <InboxSkeleton />;
  } else if (groups.length === 0) {
    body = (
      <EmptyState
        kind="no-data"
        icon={<BellIcon aria-hidden="true" className="size-5" />}
        title={
          tab === "archived"
            ? t`No archived notifications`
            : filter === "unread"
              ? t`No unread notifications`
              : t`No notifications`
        }
      />
    );
  } else {
    body = (
      <div>
        <ul ref={listRef} tabIndex={-1} className={inboxListClass} data-slot="inbox-list">
          {groups.map((group) => (
            <li key={group.subject_id}>
              <InboxRow
                group={group}
                tab={tab}
                onAction={onAction}
                onPickDate={snoozeDialog.pickDate}
                onSnoozed={() => focusAfterRemoval(group.subject_id)}
                onUnfollow={onUnfollow}
                onOpen={() => {
                  if (group.unread_count > 0) markRead.mutate([group.subject_id], { onError });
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
    <PageFrame
      title={t`Inbox`}
      actions={
        tab === "active" ? (
          <BulkMenu
            onError={onError}
            onUndo={(token) => undo.mutate({ token, restoresFollow: false }, { onError })}
          />
        ) : null
      }
    >
      <ListToolbar
        label={t`Filter notifications`}
        leading={<InboxTabs tab={tab} onChange={setTab} />}
        filter={
          snoozed
            ? undefined
            : {
                title: t`Filter notifications`,
                chips:
                  filter === "unread" ? [{ key: "filter", name: t`Show`, value: t`Unread` }] : [],
                fields: (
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
                ),
              }
        }
      />
      <div ref={areaRef} tabIndex={-1} className="@container/inbox min-w-0 outline-none">
        {body}
      </div>
      {snoozeDialog.node}
      <UnfollowArchiveDialog
        open={unfollowFor !== null}
        onOpenChange={(open) => {
          if (!open) setUnfollowFor(null);
        }}
        onChoose={(withSubtasks) => {
          if (unfollowFor) runUnfollow(unfollowFor, withSubtasks);
        }}
      />
    </PageFrame>
  );
}

function InboxSkeleton() {
  return (
    <>
      <div aria-hidden="true" className={cn(cardClass, "divide-y")}>
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="flex h-[3.9375rem] items-center gap-3 px-4 @4xl/inbox:h-14">
            <SkeletonBlock className="size-8 shrink-0 rounded-full" />
            <SkeletonText width="16rem" className="h-5" />
          </div>
        ))}
      </div>
      <LoadingStatus />
    </>
  );
}

function SnoozedList({
  query,
  items,
  listRef,
  onAction,
  onPickDate,
  onUnfollow,
}: {
  query: ReturnType<typeof useSnoozes>;
  items: Snooze[];
  listRef: RefObject<HTMLUListElement | null>;
  onAction: (action: InboxRowAction, snooze: Snooze) => void;
  onPickDate: (taskId: string) => void;
  onUnfollow: (taskId: string, withSubtasks: boolean) => void;
}) {
  const { t } = useLingui();
  const retry = () => void (query.isFetchNextPageError ? query.fetchNextPage() : query.refetch());
  const failure = query.error ? (
    <ErrorState title={t`Snoozed tasks couldn’t be loaded`} error={query.error} onRetry={retry} />
  ) : null;
  if (!query.data) return failure ?? <InboxSkeleton />;
  if (items.length === 0 && !failure)
    return (
      <EmptyState
        kind="no-data"
        icon={<AlarmClockIcon aria-hidden="true" className="size-5" />}
        title={t`No snoozed tasks`}
      />
    );
  return (
    <div className="grid gap-4">
      {items.length > 0 ? (
        <ul ref={listRef} tabIndex={-1} className={inboxListClass} data-slot="inbox-list">
          {items.map((snooze) => (
            <li key={snooze.task_id}>
              <SnoozedInboxRow
                snooze={snooze}
                onAction={onAction}
                onPickDate={onPickDate}
                onUnfollow={onUnfollow}
              />
            </li>
          ))}
        </ul>
      ) : null}
      {failure ?? (
        <LoadMoreButton
          hasNextPage={query.hasNextPage}
          isFetchingNextPage={query.isFetchingNextPage}
          fetchNextPage={query.fetchNextPage}
        >
          {t`Load more`}
        </LoadMoreButton>
      )}
    </div>
  );
}

function InboxTabs({ tab, onChange }: { tab: InboxTab; onChange: (tab: InboxTab) => void }) {
  const { t } = useLingui();
  const unread = useInboxUnread();
  const labels: Record<InboxTab, string> = {
    active: t`Inbox`,
    snoozed: t`Snoozed`,
    archived: t`Archived`,
  };
  return (
    <ViewToggle
      label={t`Notifications`}
      compact
      value={tab}
      onChange={onChange}
      options={inboxTabs.map((id) => {
        const text = id === "active" ? unread.text : null;
        return {
          value: id,
          label: labels[id],
          icon: tabIcons[id],
          count: text ? (
            <>
              <span aria-hidden="true">{text}</span>
              <span className="sr-only">
                {", "}
                {t`${text} unread`}
              </span>
            </>
          ) : undefined,
        };
      })}
    />
  );
}

function BulkMenu({
  onError,
  onUndo,
}: {
  onError: (error: unknown) => void;
  onUndo: (token: string) => void;
}) {
  const { t } = useLingui();
  const bulk = useInboxBulk();
  const idempotency = useIdempotencyKey();
  const [confirming, setConfirming] = useState(false);
  const run = (action: NotificationBulkAction, after?: () => void) => {
    if (bulk.isPending) return;
    bulk.mutate(
      { action, key: idempotency.keyFor(action) },
      {
        onError,
        onSuccess: ({ undo_token: token }) => {
          idempotency.reset();
          after?.();
          if (!token) return;
          toast.add({
            type: "success",
            title: t`Archived`,
            timeout: UNDO_MS,
            actionProps: { children: t`Undo`, onClick: () => onUndo(token) },
          });
        },
      },
    );
  };
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button type="button" variant="ghost" size="icon" aria-label={t`More`} />}
        >
          <MoreHorizontalIcon aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-60">
          <DropdownMenuItem onClick={() => run("read")}>
            <CheckCheckIcon aria-hidden="true" />
            {t`Mark all as read`}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onClick={() => setConfirming(true)}>
            <ArchiveIcon aria-hidden="true" />
            {t`Archive all`}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={t`Archive all?`}
        confirmLabel={t`Archive all`}
        pending={bulk.isPending}
        onConfirm={() => run("archive_all", () => setConfirming(false))}
      />
    </>
  );
}
