import { useLingui } from "@lingui/react/macro";
import { BellIcon, XIcon } from "lucide-react";
import { useRef, type MouseEvent } from "react";

import type { NotificationGroup } from "@/api/generated/model/notificationGroup";
import { useInboxUnread } from "@/app/shell/inbox-unread";
import { useRowActions } from "@/app/shell/notifications/use-row-actions";
import { openRecord } from "@/app/shell/open-record";
import { ShellLink } from "@/app/shell/shell-link";
import { Button, buttonVariants } from "@/components/ui/button";
import { DrawerClose, DrawerTitle } from "@/components/ui/drawer";
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { PopoverTitle } from "@/components/ui/popover";
import { InboxRow } from "@/features/collaboration/components/inbox-row";
import { rowTarget } from "@/features/collaboration/components/inbox-subject";
import { useInbox, useInboxBulk } from "@/features/collaboration/queries";
import { useActionErrorToast } from "@/shared/async/action-error-toast";
import { ErrorState } from "@/shared/async/error-state";
import { LoadingStatus, SkeletonBlock, SkeletonText } from "@/shared/async/skeletons";
import { flattenPages, LoadMoreButton } from "@/shared/data-table/load-more";
import { useIdempotencyKey } from "@/shared/forms/use-idempotency-key";
import { isPlainClick } from "@/shared/lib/plain-click";

function MarkAllRead({
  onDone,
  onError,
}: {
  onDone: () => void;
  onError: (error: unknown) => void;
}) {
  const { t } = useLingui();
  const bulk = useInboxBulk();
  const key = useIdempotencyKey();
  const hasUnread = useInboxUnread().count > 0;
  if (!hasUnread) return null;
  return (
    <Button
      variant="ghost"
      size="sm"
      aria-disabled={bulk.isPending || undefined}
      className="text-muted-foreground pointer-coarse:h-11"
      onClick={() => {
        if (bulk.isPending) return;
        bulk.mutate(
          { action: "read", key: key.keyFor("read") },
          {
            onError,
            onSuccess: () => {
              key.reset();
              onDone();
            },
          },
        );
      }}
    >
      {t`Mark all as read`}
    </Button>
  );
}

function PanelSkeleton() {
  return (
    <>
      <div aria-hidden="true" className="divide-y">
        {Array.from({ length: 6 }, (_, index) => (
          <div key={index} className="flex h-[3.9375rem] items-center gap-3 px-4">
            <SkeletonBlock className="size-8 shrink-0 rounded-full" />
            <SkeletonText width="12rem" className="h-5" />
          </div>
        ))}
      </div>
      <LoadingStatus />
    </>
  );
}

export default function NotificationsPanel({
  drawer,
  onClose,
}: {
  drawer: boolean;
  onClose: () => void;
}) {
  const { t } = useLingui();
  const areaRef = useRef<HTMLDivElement>(null);
  const query = useInbox("active", "all");
  const groups = flattenPages(query.data);
  const showError = useActionErrorToast();
  const onError = (error: unknown) => showError(error, () => query.refetch());
  const actions = useRowActions(
    areaRef,
    groups.map((group) => group.subject_id),
    onError,
  );
  const title = t`Notifications`;

  const openInPlace = (event: MouseEvent, group: NotificationGroup) => {
    if (!isPlainClick(event) || !(event.target instanceof Element)) return;
    if (!event.target.closest("a[href]")) return;
    const target = rowTarget(group);
    if (target?.kind === "kpi" && openRecord({ kind: "kpi", id: target.kpiId })) {
      event.preventDefault();
    }
    onClose();
  };

  let body;
  if (query.data && groups.length > 0) {
    body = (
      <>
        <ul className="divide-y" data-slot="inbox-list">
          {groups.map((group) => (
            <li key={group.subject_id} onClickCapture={(event) => openInPlace(event, group)}>
              <InboxRow
                group={group}
                tab="active"
                onAction={(action) => actions.run(action, group.subject_id)}
                onPickDate={actions.pickSnoozeDate}
                onSnoozed={() => actions.snoozed(group.subject_id)}
                onUnfollow={actions.unfollow}
                onOpen={() => {
                  if (group.unread_count > 0) actions.markRead(group.subject_id);
                }}
              />
            </li>
          ))}
        </ul>
        <div className="has-[button]:pb-4">
          <LoadMoreButton
            hasNextPage={query.hasNextPage}
            isFetchingNextPage={query.isFetchingNextPage}
            fetchNextPage={query.fetchNextPage}
          >
            {t`Load more`}
          </LoadMoreButton>
        </div>
      </>
    );
  } else if (query.data) {
    body = (
      <Empty className="h-full">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <BellIcon aria-hidden="true" />
          </EmptyMedia>
          <EmptyTitle>{t`No notifications`}</EmptyTitle>
        </EmptyHeader>
      </Empty>
    );
  } else if (query.error) {
    body = (
      <ErrorState
        title={t`Notifications couldn’t be loaded`}
        error={query.error}
        onRetry={() => void query.refetch()}
        className="m-3"
      />
    );
  } else {
    body = <PanelSkeleton />;
  }

  return (
    <>
      <div className="flex min-h-11 shrink-0 items-center justify-between gap-2 border-b ps-4 pe-2">
        {drawer ? (
          <DrawerTitle className="text-sm">{title}</DrawerTitle>
        ) : (
          <PopoverTitle>{title}</PopoverTitle>
        )}
        <div className="flex shrink-0 items-center">
          <MarkAllRead onDone={() => areaRef.current?.focus()} onError={onError} />
          {drawer ? (
            <DrawerClose render={<Button variant="ghost" size="icon" className="size-11" />}>
              <XIcon aria-hidden="true" />
              <span className="sr-only">{t`Close`}</span>
            </DrawerClose>
          ) : null}
        </div>
      </div>
      <div
        ref={areaRef}
        tabIndex={-1}
        className="@container/inbox min-h-0 flex-1 overflow-y-auto overscroll-contain outline-none"
      >
        {body}
      </div>
      <div className="shrink-0 border-t p-1 pb-[max(0.25rem,env(safe-area-inset-bottom,0px))]">
        <ShellLink
          link={{ to: "/inbox" }}
          onClick={(event) => {
            if (isPlainClick(event)) onClose();
          }}
          className={buttonVariants({
            variant: "ghost",
            className: "w-full pointer-coarse:h-11",
          })}
        >
          {t`View all`}
        </ShellLink>
      </div>
      {actions.dialogs}
    </>
  );
}
