import { useLingui } from "@lingui/react/macro";
import { getRouteApi, Link, linkOptions } from "@tanstack/react-router";
import { ArchiveIcon, BellIcon, CheckCheckIcon, MoreHorizontalIcon } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from "react";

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
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "@/components/ui/toast-manager";
import { Toggle } from "@/components/ui/toggle";
import { useInboxKeys } from "@/features/collaboration/components/inbox-keys";
import { InboxReader } from "@/features/collaboration/components/inbox-reader";
import { InboxRow, SnoozedInboxRow } from "@/features/collaboration/components/inbox-row";
import { rowTarget } from "@/features/collaboration/components/inbox-subject";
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
import type { InboxSearch } from "@/routes/_app/inbox";
import { useActionErrorToast } from "@/shared/async/action-error-toast";
import { EmptyState } from "@/shared/async/empty-state";
import { PageFrame } from "@/shared/components/page-frame";
import { flattenPages } from "@/shared/data-table/load-more";
import { useIdempotencyKey } from "@/shared/forms/use-idempotency-key";
import { cn } from "@/shared/lib/utils";
import { useListRow } from "@/shared/list-reader/context";
import { ListReader } from "@/shared/list-reader/list-reader";
import { ReaderPending } from "@/shared/list-reader/reader-parts";
import { ConfirmDialog } from "@/shared/overlays/confirm-dialog";
import { useIsMobile } from "@/shared/overlays/use-media-query";

const routeApi = getRouteApi("/_app/inbox");
const UNDO_MS = 10_000;
const FOCUS_WAIT_FRAMES = 120;

type InboxFilter = "all" | "unread";

type InboxItem = { kind: "group"; group: NotificationGroup } | { kind: "snooze"; snooze: Snooze };

const withoutItem = (prev: InboxSearch): InboxSearch => ({ ...prev, item: undefined });

export function InboxPage() {
  const { t } = useLingui();
  const search = routeApi.useSearch();
  const navigate = routeApi.useNavigate();
  const { me } = useSession();
  const divisionId = me?.active_division_id ?? "";
  const [rememberedTab, rememberTab] = useInboxTab(me?.user.id ?? "", divisionId);
  const tab = search.tab ?? rememberedTab;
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
  const areaRef = useRef<HTMLDivElement>(null);
  const groups = flattenPages(query.data);
  const snoozeItems = flattenPages(snoozes.data);
  const reload = () => query.refetch();
  const onError = (error: unknown) => showError(error, reload);
  const mobile = useIsMobile();
  const [opened, setOpened] = useState<NotificationGroup | null>(null);
  const listed = groups.find((group) => group.subject_id === search.item && showsInReader(group));
  if (listed && listed !== opened) setOpened(listed);
  const selected = listed ?? (opened && opened.subject_id === search.item ? opened : null);
  const selectedKey = search.item && !snoozed && (selected || query.isPending) ? search.item : null;
  const advancedTo = useRef<string | null>(null);
  const readKey = useRef<string | null>(null);
  const markOpenedRead = useEffectEvent((group: NotificationGroup) => {
    if (group.unread_count > 0) markRead.mutate([group.subject_id], { onError });
  });
  const listedKey = listed?.subject_id ?? null;
  useEffect(() => {
    if (listedKey === readKey.current) return;
    readKey.current = listedKey;
    if (!listed || advancedTo.current === listedKey) return;
    advancedTo.current = null;
    markOpenedRead(listed);
  }, [listed, listedKey]);
  useInboxKeys(areaRef, selectedKey !== null);

  const closeReader = () => {
    if (!search.item) return;
    void navigate({ search: withoutItem, replace: true, resetScroll: false });
  };
  const setUnreadOnly = (on: boolean) => {
    void navigate({
      search: (prev) => ({
        ...prev,
        filter: on ? ("unread" as const) : undefined,
        item: undefined,
      }),
      replace: true,
      resetScroll: false,
    });
  };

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
        ? rowOf(nextId)?.querySelector<HTMLElement>("a[href], div[tabindex='0']")
        : undefined;
      (next ?? areaRef.current)?.focus();
    };
    requestAnimationFrame(step);
  };

  const leave = (removedId: string) => {
    if (removedId === search.item) {
      const nextId = rowAfterRemoval(
        groups.map((group) => group.subject_id),
        removedId,
      );
      const next = groups.find((group) => group.subject_id === nextId);
      if (next && !mobile && showsInReader(next)) {
        advancedTo.current = next.subject_id;
        void navigate({
          search: (prev) => ({ ...prev, item: next.subject_id }),
          replace: true,
          resetScroll: false,
        });
      } else closeReader();
      setOpened(null);
    }
    focusAfterRemoval(removedId);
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
        leave(subjectId);
        return;
      case "unarchive":
        unarchive.mutate(ids, { onError });
        leave(subjectId);
        return;
      case "return":
        snoozeActions.returnNow(subjectId);
        leave(subjectId);
        return;
      case "cancel_snooze":
        snoozeActions.cancel(subjectId);
        leave(subjectId);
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
    leave(taskId);
  };

  const onUnfollow = (taskId: string, withSubtasks: boolean) => {
    if (withSubtasks) setUnfollowFor(taskId);
    else runUnfollow(taskId, false);
  };

  const onAction = (action: InboxRowAction, group: NotificationGroup) =>
    runAction(action, group.subject_id);

  const onSnoozedAction = (action: InboxRowAction, snooze: Snooze) =>
    runAction(action, snooze.task_id, snooze.until);

  const items: InboxItem[] = snoozed
    ? snoozeItems.map((snooze) => ({ kind: "snooze", snooze }))
    : groups.map((group) => ({ kind: "group", group }));
  const source = snoozed ? snoozes : query;
  const failed = source.error && items.length === 0;

  const emptyList = snoozed ? (
    <EmptyState title={t`No snoozed tasks`} />
  ) : tab === "archived" && filter === "all" ? (
    <EmptyState title={t`No archived notifications`} />
  ) : filter === "unread" ? (
    <EmptyState
      kind="no-results"
      title={t`No unread notifications`}
      onClearFilters={() => setUnreadOnly(false)}
    />
  ) : (
    <EmptyState title={t`No notifications`} />
  );

  const renderRow = (item: InboxItem) =>
    item.kind === "snooze" ? (
      <InboxItemRow>
        <SnoozedInboxRow
          snooze={item.snooze}
          onAction={onSnoozedAction}
          onPickDate={snoozeDialog.pickDate}
          onUnfollow={onUnfollow}
        />
      </InboxItemRow>
    ) : (
      <InboxItemRow>
        <InboxRow
          group={item.group}
          tab={tab}
          inReader={showsInReader(item.group)}
          onAction={onAction}
          onPickDate={snoozeDialog.pickDate}
          onSnoozed={() => leave(item.group.subject_id)}
          onUnfollow={onUnfollow}
          onOpen={() => {
            const opensInReader =
              showsInReader(item.group) && item.group.subject_id !== selectedKey;
            if (!opensInReader && item.group.unread_count > 0) {
              markRead.mutate([item.group.subject_id], { onError });
            }
          }}
        />
      </InboxItemRow>
    );

  return (
    <PageFrame
      title={t`Notifications`}
      body="fill"
      controls={
        <Toggle
          variant="outline"
          size="lg"
          disabled={snoozed}
          pressed={filter === "unread" && !snoozed}
          onPressedChange={setUnreadOnly}
          className="pointer-coarse:h-11 aria-pressed:border-ring aria-pressed:bg-selected"
        >
          {t`Unread`}
        </Toggle>
      }
      actions={
        <BulkMenu
          disabled={tab !== "active" || groups.length === 0}
          onError={onError}
          onDone={closeReader}
          onUndo={(token) => undo.mutate({ token, restoresFollow: false }, { onError })}
        />
      }
      after={
        <>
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
        </>
      }
    >
      <div
        ref={areaRef}
        tabIndex={-1}
        className="flex min-h-0 min-w-0 flex-1 flex-col outline-none"
      >
        <ListReader<InboxItem>
          name="inbox"
          scrollKey={`${divisionId}:${tab}:${filter}`}
          listWidth="medium"
          listLabel={t`Notifications`}
          readerLabel={t`Notification`}
          groups={[{ id: tab, items, paging: source }]}
          getKey={itemKey}
          linkTo={(item) =>
            item.kind === "group" && showsInReader(item.group)
              ? linkOptions({ to: "/inbox", search: { ...search, item: item.group.subject_id } })
              : null
          }
          renderRow={renderRow}
          selectedKey={selectedKey}
          closeTo={linkOptions({ to: "/inbox", search: { ...search, item: undefined } })}
          query={{
            isPending: divisionId !== "" && source.isPending && !failed,
            error: source.error,
            refetch: () => source.refetch(),
          }}
          errorTitle={
            snoozed ? t`Snoozed tasks couldn’t be loaded` : t`Notifications couldn’t be loaded`
          }
          empty={emptyList}
          tools={<InboxTabs tab={tab} filter={search.filter} onChoose={rememberTab} />}
          readerEmpty={tab === "active" ? <UnreadNote /> : null}
        >
          {selected ? (
            <InboxReader
              key={selected.subject_id}
              group={selected}
              tab={tab}
              onAction={(action) => runAction(action, selected.subject_id)}
            />
          ) : (
            <ReaderPending />
          )}
        </ListReader>
      </div>
    </PageFrame>
  );
}

function itemKey(item: InboxItem): string {
  return item.kind === "snooze" ? item.snooze.task_id : item.group.subject_id;
}

function showsInReader(group: NotificationGroup): boolean {
  const target = rowTarget(group);
  return target !== null && target.kind !== "task";
}

function InboxItemRow({ children }: { children: ReactNode }) {
  const { selected, single } = useListRow();
  return (
    <li
      data-selected={selected || undefined}
      className={cn("flex rounded-lg", selected && !single && "bg-selected")}
    >
      {children}
    </li>
  );
}

function UnreadNote() {
  const { t } = useLingui();
  const { text } = useInboxUnread();
  if (!text) return null;
  return (
    <div className="grid flex-1 content-center justify-items-center gap-3 text-sm text-muted-foreground">
      <BellIcon aria-hidden="true" className="size-6" />
      <p className="tabular-nums">{t`${text} unread`}</p>
    </div>
  );
}

function InboxTabs({
  tab,
  filter,
  onChoose,
}: {
  tab: InboxTab;
  filter: InboxSearch["filter"];
  onChoose: (tab: InboxTab) => void;
}) {
  const { t } = useLingui();
  const { text } = useInboxUnread();
  const labels: Record<InboxTab, string> = {
    active: t`Inbox`,
    snoozed: t`Snoozed`,
    archived: t`Archived`,
  };
  return (
    <Tabs value={tab}>
      <TabsList
        aria-label={t`Notifications`}
        className="w-full justify-start overflow-x-auto [scrollbar-width:none]"
      >
        {inboxTabs.map((id) => (
          <TabsTrigger
            key={id}
            value={id}
            nativeButton={false}
            onClick={() => onChoose(id)}
            render={<Link to="/inbox" search={{ tab: id, filter }} replace resetScroll={false} />}
          >
            {labels[id]}
            {id === "active" && text ? (
              <span className="text-[0.8125rem] font-normal text-muted-foreground tabular-nums">
                <span aria-hidden="true">{text}</span>
                <span className="sr-only">{t`${text} unread`}</span>
              </span>
            ) : null}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
}

function BulkMenu({
  disabled,
  onError,
  onDone,
  onUndo,
}: {
  disabled: boolean;
  onDone: () => void;
  onError: (error: unknown) => void;
  onUndo: (token: string) => void;
}) {
  const { t } = useLingui();
  const bulk = useInboxBulk();
  const idempotency = useIdempotencyKey();
  const hasUnread = useInboxUnread().count > 0;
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
          disabled={disabled}
          render={
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="text-muted-foreground"
              aria-label={t`More`}
            />
          }
        >
          <MoreHorizontalIcon aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-60">
          <DropdownMenuItem disabled={!hasUnread} onClick={() => run("read")}>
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
        destructive
        pending={bulk.isPending}
        onConfirm={() =>
          run("archive_all", () => {
            setConfirming(false);
            onDone();
          })
        }
      />
    </>
  );
}
