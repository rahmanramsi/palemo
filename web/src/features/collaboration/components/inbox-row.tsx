import type { ReactNode } from "react";

import { useLingui as useLinguiRuntime } from "@lingui/react";
import { Plural, useLingui } from "@lingui/react/macro";
import {
  AlarmClockIcon,
  ArchiveIcon,
  ArchiveRestoreIcon,
  BellOffIcon,
  MailCheckIcon,
  MailIcon,
  MoreHorizontalIcon,
  RotateCcwIcon,
  XIcon,
  type LucideIcon,
} from "lucide-react";

import type { Notification } from "@/api/generated/model/notification";
import type { NotificationGroup } from "@/api/generated/model/notificationGroup";
import type { Snooze } from "@/api/generated/model/snooze";
import { useSession } from "@/app/session";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  rowTarget,
  RowLink,
  useSubjectTitle,
  useUnavailableSubject,
  type RowTarget,
} from "@/features/collaboration/components/inbox-subject";
import {
  inboxMenuActions,
  inboxRowTime,
  unfollowChoice,
  type InboxRowAction,
  type InboxRowFacts,
  type InboxTab,
} from "@/features/collaboration/inbox-model";
import { notificationIcons, notificationLabels } from "@/features/collaboration/labels";
import { SnoozeSubmenu } from "@/features/collaboration/snooze/snooze-menu";
import { useTask } from "@/features/tasks/queries";
import { RelativeTime } from "@/shared/display/relative-time";
import { TaskNumber } from "@/shared/display/task-number";
import { taskStatusIcons, taskStatusLabels } from "@/shared/display/task-status";
import { useFormat } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";

const actionIcons: Record<InboxRowAction, ReactNode> = {
  read: <MailCheckIcon aria-hidden="true" />,
  unread: <MailIcon aria-hidden="true" />,
  archive: <ArchiveIcon aria-hidden="true" />,
  unarchive: <ArchiveRestoreIcon aria-hidden="true" />,
  snooze: <AlarmClockIcon aria-hidden="true" />,
  reschedule: <AlarmClockIcon aria-hidden="true" />,
  return: <RotateCcwIcon aria-hidden="true" />,
  cancel_snooze: <XIcon aria-hidden="true" />,
  unfollow_archive: <BellOffIcon aria-hidden="true" />,
};

function useActionLabels(): Record<InboxRowAction, string> {
  const { t } = useLingui();
  return {
    read: t`Mark as read`,
    unread: t`Mark as unread`,
    archive: t`Archive`,
    unarchive: t`Unarchive`,
    snooze: t`Snooze`,
    reschedule: t`Change snooze time`,
    return: t`Return now`,
    cancel_snooze: t`Cancel snooze`,
    unfollow_archive: t`Unfollow & archive`,
  };
}

const opensSnoozeMenu = (action: InboxRowAction) => action === "snooze" || action === "reschedule";

export type UnfollowTarget = {
  taskId: string;
  onSelect: (withSubtasks: boolean) => void;
};

function UnfollowMenuItem({ target, label }: { target: UnfollowTarget; label: string }) {
  const { me } = useSession();
  const task = useTask(target.taskId);
  const choice = unfollowChoice(task.data, task.isError, me?.user.id);
  if (choice === "hidden") return null;
  return (
    <DropdownMenuItem
      disabled={choice === "pending"}
      onClick={() => {
        if (choice === "pending") return;
        target.onSelect(choice === "ask_subtasks");
      }}
    >
      {actionIcons.unfollow_archive}
      {label}
    </DropdownMenuItem>
  );
}

type SnoozeTarget = {
  taskId: string;
  onPickDate: (taskId: string) => void;
  onSnoozed?: (() => void) | undefined;
};

function MenuItems({
  actions,
  onAction,
  snooze,
  unfollow,
}: {
  actions: InboxRowAction[];
  onAction: (action: InboxRowAction) => void;
  snooze: SnoozeTarget | null;
  unfollow: UnfollowTarget | null;
}) {
  const labels = useActionLabels();
  return actions.map((action) => {
    if (action === "unfollow_archive") {
      if (!unfollow) return null;
      return <UnfollowMenuItem key={action} target={unfollow} label={labels.unfollow_archive} />;
    }
    if (opensSnoozeMenu(action)) {
      if (!snooze) return null;
      return (
        <SnoozeSubmenu
          key={action}
          taskId={snooze.taskId}
          label={labels[action]}
          icon={actionIcons[action]}
          onPickDate={snooze.onPickDate}
          onSnoozed={snooze.onSnoozed}
        />
      );
    }
    return (
      <DropdownMenuItem key={action} onClick={() => onAction(action)}>
        {actionIcons[action]}
        {labels[action]}
      </DropdownMenuItem>
    );
  });
}

function RowMoreMenu({
  label,
  actions,
  onAction,
  snooze,
  unfollow,
}: {
  label: string;
  actions: InboxRowAction[];
  onAction: (action: InboxRowAction) => void;
  snooze: SnoozeTarget | null;
  unfollow: UnfollowTarget | null;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button type="button" variant="ghost" size="icon-sm" aria-label={label} />}
      >
        <MoreHorizontalIcon aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <MenuItems actions={actions} onAction={onAction} snooze={snooze} unfollow={unfollow} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function LatestSummary({
  latest,
  others,
  showDigest,
}: {
  latest: Notification;
  others: number;
  showDigest: boolean;
}) {
  const { i18n } = useLinguiRuntime();
  return (
    <>
      <span>{i18n._(notificationLabels[latest.kind])}</span>
      {latest.task_status ? <span>· {i18n._(taskStatusLabels[latest.task_status])}</span> : null}
      {latest.digest && showDigest ? (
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
    </>
  );
}

function RowContent({
  Icon,
  taskKey,
  name,
  named,
  unread,
  secondLine,
}: {
  Icon: LucideIcon;
  taskKey: string | null;
  name: string;
  named: boolean;
  unread: boolean;
  secondLine: ReactNode;
}) {
  const { t } = useLingui();
  return (
    <>
      <span
        aria-hidden="true"
        className={cn(
          "mt-0.5 grid size-8 shrink-0 @4xl/inbox:mt-0 place-items-center rounded-full bg-muted text-muted-foreground",
          unread && "bg-primary/10 text-primary",
        )}
      >
        <Icon className="size-4" />
      </span>
      <span className="grid min-w-0 flex-1 gap-0.5 @4xl/inbox:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] @4xl/inbox:items-center @4xl/inbox:gap-x-6">
        <span className="flex min-w-0 items-baseline gap-2">
          {taskKey ? <TaskNumber value={taskKey} className="shrink-0" /> : null}
          <span
            className={cn(
              "min-w-0 flex-1 truncate text-sm",
              unread ? "font-semibold text-foreground" : "font-medium",
              !named && "text-muted-foreground italic",
            )}
          >
            {unread ? <span className="sr-only">{t`Unread`}, </span> : null}
            {name}
          </span>
        </span>
        <span className="flex min-w-0 flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
          {secondLine}
        </span>
      </span>
    </>
  );
}

function RowFrame({
  subjectId,
  tab,
  facts,
  name,
  content,
  target,
  time,
  onOpen,
  onAction,
  snooze,
  unfollow,
}: {
  subjectId: string;
  tab: InboxTab;
  facts: InboxRowFacts;
  name: string;
  content: ReactNode;
  target: RowTarget | null;
  time: ReactNode;
  onOpen: () => void;
  onAction: (action: InboxRowAction) => void;
  snooze: SnoozeTarget | null;
  unfollow: UnfollowTarget | null;
}) {
  const { t } = useLingui();
  const rowFocusClass =
    "flex min-w-0 flex-1 items-start gap-3 rounded-none py-3 ps-4 @4xl/inbox:items-center focus-visible:-outline-offset-2";
  return (
    <div
      className="flex items-start gap-1 pe-2 @4xl/inbox:items-center hover:bg-muted/50 focus-within:bg-muted/50"
      data-slot="inbox-row"
      data-subject-id={subjectId}
    >
      {target ? (
        <RowLink target={target} onClick={onOpen} className={rowFocusClass}>
          {content}
        </RowLink>
      ) : (
        <div tabIndex={0} className={rowFocusClass}>
          {content}
        </div>
      )}
      <div className="flex min-h-11 shrink-0 items-center gap-0.5 py-2">
        <span className="pe-1 text-xs text-muted-foreground @4xl/inbox:min-w-24 @4xl/inbox:text-end">
          {time}
        </span>
        {facts.unread ? (
          <span
            aria-hidden="true"
            data-slot="unread-dot"
            className="me-1 size-2 shrink-0 rounded-full bg-primary"
          />
        ) : (
          <span aria-hidden="true" className="me-1 hidden size-2 shrink-0 @4xl/inbox:block" />
        )}
        <RowMoreMenu
          label={t`Actions for ${name}`}
          actions={inboxMenuActions(tab, facts)}
          onAction={onAction}
          snooze={snooze}
          unfollow={unfollow}
        />
      </div>
    </div>
  );
}

export function InboxRow({
  group,
  tab,
  onOpen,
  onAction,
  onPickDate,
  onSnoozed,
  onUnfollow,
}: {
  group: NotificationGroup;
  tab: InboxTab;
  onOpen: () => void;
  onAction: (action: InboxRowAction, group: NotificationGroup) => void;
  onPickDate: (taskId: string) => void;
  onSnoozed?: () => void;
  onUnfollow: (taskId: string, withSubtasks: boolean) => void;
}) {
  const latest = group.latest;
  const Icon = group.task ? taskStatusIcons[group.task.status] : notificationIcons[latest.kind];
  const subjectTitle = useSubjectTitle(group);
  const unavailable = useUnavailableSubject(group);
  const target = rowTarget(group);
  const name = subjectTitle ?? unavailable;
  const facts: InboxRowFacts = {
    unread: group.unread_count > 0,
    isTask: group.subject_type === "task" && group.task !== null,
    hasNotifications: true,
  };
  const returned = group.returned_from_snooze_at !== null;
  const updates = group.snoozed_updates ?? 0;
  const secondLine = returned ? (
    <span data-slot="snooze-ended">
      <Plural value={updates} one="Snooze ended · # update" other="Snooze ended · # updates" />
    </span>
  ) : (
    <LatestSummary
      latest={latest}
      others={group.total_count - 1}
      showDigest={subjectTitle !== null}
    />
  );
  return (
    <RowFrame
      subjectId={group.subject_id}
      tab={tab}
      facts={facts}
      name={name}
      target={target && subjectTitle ? target : null}
      content={
        <RowContent
          Icon={Icon}
          taskKey={group.task?.key ?? null}
          name={name}
          named={subjectTitle !== null}
          unread={facts.unread}
          secondLine={secondLine}
        />
      }
      time={<RelativeTime timestamp={inboxRowTime(tab, group)} />}
      onOpen={onOpen}
      onAction={(action) => onAction(action, group)}
      snooze={facts.isTask ? { taskId: group.subject_id, onPickDate, onSnoozed } : null}
      unfollow={
        facts.isTask
          ? {
              taskId: group.subject_id,
              onSelect: (withSubtasks) => onUnfollow(group.subject_id, withSubtasks),
            }
          : null
      }
    />
  );
}

export function SnoozedInboxRow({
  snooze,
  onAction,
  onPickDate,
  onUnfollow,
}: {
  snooze: Snooze;
  onAction: (action: InboxRowAction, snooze: Snooze) => void;
  onPickDate: (taskId: string) => void;
  onUnfollow: (taskId: string, withSubtasks: boolean) => void;
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const format = useFormat();
  const latest = snooze.latest;
  const facts: InboxRowFacts = {
    unread: snooze.unread_count > 0,
    isTask: true,
    hasNotifications: latest !== null,
  };
  const when = format.dateTime(snooze.until);
  const returnTime = (
    <time dateTime={snooze.until} className="font-numeric whitespace-nowrap tabular-nums">
      {t`Returns ${when}`}
    </time>
  );
  const secondLine = (
    <>
      {latest ? (
        <LatestSummary latest={latest} others={snooze.total_count - 1} showDigest={false} />
      ) : (
        <span>{i18n._(notificationLabels.snooze_reminder)}</span>
      )}
      <span className="w-full md:hidden">{returnTime}</span>
    </>
  );
  return (
    <RowFrame
      subjectId={snooze.task_id}
      tab="snoozed"
      facts={facts}
      name={snooze.task.title}
      target={{ kind: "task", taskId: snooze.task_id, commentId: latest?.comment_id ?? null }}
      content={
        <RowContent
          Icon={taskStatusIcons[snooze.task.status]}
          taskKey={snooze.task.key}
          name={snooze.task.title}
          named
          unread={facts.unread}
          secondLine={secondLine}
        />
      }
      time={<span className="max-md:hidden">{returnTime}</span>}
      onOpen={() => undefined}
      onAction={(action) => onAction(action, snooze)}
      snooze={{ taskId: snooze.task_id, onPickDate }}
      unfollow={{
        taskId: snooze.task_id,
        onSelect: (withSubtasks) => onUnfollow(snooze.task_id, withSubtasks),
      }}
    />
  );
}
