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
import type { NotificationDigest } from "@/api/generated/model/notificationDigest";
import type { NotificationGroup } from "@/api/generated/model/notificationGroup";
import type { Snooze } from "@/api/generated/model/snooze";
import type { UserSummary } from "@/api/generated/model/userSummary";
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
import { PersonTime } from "@/shared/display/person-time";
import { TaskNumber } from "@/shared/display/task-number";
import { taskStatusLabels } from "@/shared/display/task-status";
import { useFormat } from "@/shared/lib/format";
import { ListRowLines, ListRowLink, RowAvatar, RowIcon } from "@/shared/list-reader/list-row";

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

export type SnoozeTarget = {
  taskId: string;
  onPickDate: (taskId: string) => void;
  onSnoozed?: (() => void) | undefined;
};

export function InboxMenuItems({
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

export function RowMoreMenu({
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
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="shrink-0 text-muted-foreground pointer-coarse:size-11"
            aria-label={label}
          />
        }
      >
        <MoreHorizontalIcon aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <InboxMenuItems actions={actions} onAction={onAction} snooze={snooze} unfollow={unfollow} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function useSummary() {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  return (latest: Notification): string => {
    if (latest.task_status) {
      const status = i18n._(taskStatusLabels[latest.task_status]);
      return t`New status: ${status}`;
    }
    return i18n._(notificationLabels[latest.kind]);
  };
}

function DigestCounts({ digest }: { digest: NotificationDigest }) {
  const overdue = digest.overdue_tasks;
  const reviews = digest.pending_reviews;
  return (
    <>
      {overdue > 0 ? (
        <span data-slot="digest-overdue">
          <Plural value={overdue} one="# overdue" other="# overdue" />
        </span>
      ) : null}
      {overdue > 0 && reviews > 0 ? ", " : null}
      {reviews > 0 ? (
        <span data-slot="digest-reviews">
          <Plural value={reviews} one="# review waiting" other="# reviews waiting" />
        </span>
      ) : null}
    </>
  );
}

function RowLead({ actor, icon }: { actor: UserSummary | null; icon: LucideIcon }) {
  if (!actor) return <RowIcon icon={icon} />;
  return (
    <span title={actor.name} className="shrink-0">
      <RowAvatar name={actor.name} />
    </span>
  );
}

function MoreCount({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span data-slot="more-count">
      <span aria-hidden="true">+{count}</span>
      <span className="sr-only">
        <Plural value={count} one="# more" other="# more" />
      </span>
    </span>
  );
}

function Snippet({
  taskKey,
  actor,
  children,
}: {
  taskKey: string | null;
  actor: UserSummary | null;
  children: ReactNode;
}) {
  return (
    <>
      {taskKey ? (
        <>
          <TaskNumber value={taskKey} /> <span aria-hidden="true">· </span>
        </>
      ) : null}
      {children}
      {actor ? <span className="sr-only">, {actor.name}</span> : null}
    </>
  );
}

function WithNote({ note, children }: { note: string | null | undefined; children: ReactNode }) {
  if (!note) return children;
  return (
    <span className="grid min-w-0 flex-1 gap-0.5">
      <span className="flex min-w-0 items-center gap-[0.6875rem]">{children}</span>
      <span
        data-slot="inbox-note"
        className="truncate ps-[2.8125rem] text-[0.8125rem]/5 text-muted-foreground"
      >
        {note}
      </span>
    </span>
  );
}

const rowLinkClass =
  "flex min-h-15 min-w-0 flex-1 items-center gap-[0.6875rem] rounded-lg py-[0.5625rem] ps-2.5 text-start focus-visible:-outline-offset-2 max-md:min-h-16.5 max-md:ps-4 max-md:active:bg-muted";

function RowFrame({
  subjectId,
  tab,
  facts,
  name,
  content,
  target,
  inReader = false,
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
  inReader?: boolean;
  onOpen: () => void;
  onAction: (action: InboxRowAction) => void;
  snooze: SnoozeTarget | null;
  unfollow: UnfollowTarget | null;
}) {
  const { t } = useLingui();
  return (
    <div
      className="flex min-w-0 flex-1 items-center gap-1 rounded-lg pe-1 max-md:pe-0.5 pointer-fine:hover:bg-muted/50"
      data-slot="inbox-row"
      data-subject-id={subjectId}
    >
      {inReader ? (
        <ListRowLink className="pe-0 max-md:pe-0">{content}</ListRowLink>
      ) : target ? (
        <RowLink target={target} onClick={onOpen} className={rowLinkClass}>
          {content}
        </RowLink>
      ) : (
        <div tabIndex={0} className={rowLinkClass}>
          {content}
        </div>
      )}
      <RowMoreMenu
        label={t`Actions for ${name}`}
        actions={inboxMenuActions(tab, facts)}
        onAction={onAction}
        snooze={snooze}
        unfollow={unfollow}
      />
    </div>
  );
}

export function groupFacts(group: NotificationGroup): InboxRowFacts {
  return {
    unread: group.unread_count > 0,
    isTask: group.subject_type === "task" && group.task !== null,
    hasNotifications: true,
  };
}

export type InboxRowProps = {
  group: NotificationGroup;
  tab: InboxTab;
  inReader?: boolean;
  onOpen: () => void;
  onAction: (action: InboxRowAction, group: NotificationGroup) => void;
  onPickDate: (taskId: string) => void;
  onSnoozed?: () => void;
  onUnfollow: (taskId: string, withSubtasks: boolean) => void;
};

export function InboxRow({
  group,
  tab,
  inReader = false,
  onOpen,
  onAction,
  onPickDate,
  onSnoozed,
  onUnfollow,
}: InboxRowProps) {
  const { t } = useLingui();
  const latest = group.latest;
  const summary = useSummary();
  const subjectTitle = useSubjectTitle(group);
  const unavailable = useUnavailableSubject(group);
  const target = rowTarget(group);
  const name = subjectTitle ?? unavailable;
  const facts = groupFacts(group);
  const returned = group.returned_from_snooze_at !== null;
  const updates = group.snoozed_updates ?? 0;
  return (
    <RowFrame
      subjectId={group.subject_id}
      tab={tab}
      facts={facts}
      name={name}
      target={target && subjectTitle ? target : null}
      inReader={inReader}
      content={
        <WithNote note={returned ? null : latest.note_excerpt}>
          <ListRowLines
            lead={<RowLead actor={latest.actor} icon={notificationIcons[latest.kind]} />}
            title={
              subjectTitle ?? <span className="text-muted-foreground italic">{unavailable}</span>
            }
            time={<PersonTime at={inboxRowTime(tab, group)} />}
            unread={facts.unread}
            snippet={
              <Snippet taskKey={group.task?.key ?? null} actor={latest.actor}>
                {returned ? (
                  <span data-slot="snooze-ended">{t`Snooze ended`}</span>
                ) : latest.digest ? (
                  <DigestCounts digest={latest.digest} />
                ) : (
                  summary(latest)
                )}
              </Snippet>
            }
            state={
              returned ? (
                updates > 0 ? (
                  <Plural value={updates} one="# update" other="# updates" />
                ) : null
              ) : group.total_count > 1 ? (
                <MoreCount count={group.total_count - 1} />
              ) : null
            }
          />
        </WithNote>
      }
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
  const summary = useSummary();
  const latest = snooze.latest;
  const facts: InboxRowFacts = {
    unread: snooze.unread_count > 0,
    isTask: true,
    hasNotifications: latest !== null,
  };
  const when = format.moment(snooze.until);
  return (
    <RowFrame
      subjectId={snooze.task_id}
      tab="snoozed"
      facts={facts}
      name={snooze.task.title}
      target={{ kind: "task", taskId: snooze.task_id, commentId: latest?.comment_id ?? null }}
      content={
        <WithNote note={latest?.note_excerpt}>
          <ListRowLines
            lead={
              <RowLead
                actor={latest?.actor ?? null}
                icon={latest ? notificationIcons[latest.kind] : AlarmClockIcon}
              />
            }
            title={snooze.task.title}
            {...(facts.unread ? { unread: true } : {})}
            snippet={
              <Snippet taskKey={snooze.task.key} actor={latest?.actor ?? null}>
                {latest ? summary(latest) : i18n._(notificationLabels.snooze_reminder)}
              </Snippet>
            }
            state={
              <time dateTime={snooze.until} className="text-foreground">
                {t`Returns ${when}`}
              </time>
            }
          />
        </WithNote>
      }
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
