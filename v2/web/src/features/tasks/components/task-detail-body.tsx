import { useLingui } from "@lingui/react/macro";
import type { ReactNode } from "react";

import type { TaskDetail } from "@/api/generated/model/taskDetail";
import { useSession } from "@/app/session";
import { TaskCommentsSection } from "@/features/collaboration";
import {
  TaskDecisionSection,
  TaskReviewPanel,
  TaskRevisionNotice,
  useCanDecideTask,
} from "@/features/reviews";
import { useStartWorkWithTimer } from "@/features/tasks/components/task-actions";
import { TaskDetailsSection } from "@/features/tasks/components/task-details-section";
import { TaskProperties } from "@/features/tasks/detail/task-properties";
import { taskFieldAccess } from "@/features/tasks/edit-model";
import { useLockText } from "@/features/tasks/inline/inline-trigger";
import { isClosedStatus } from "@/features/tasks/labels";
import { TaskSnoozeMarker } from "@/features/tasks/snooze/task-snooze-marker";
import { TaskSubtasks } from "@/features/tasks/subtasks/task-subtasks";
import { TaskTimerControl, timeTrackingShown } from "@/features/time-tracking";
import { canStartTimer } from "@/features/time-tracking/lib/trackable";
import { DetailBanner } from "@/shared/detail/detail-banner";
import { DetailSection } from "@/shared/detail/detail-section";
import { useFormat } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";

function useShowsTaskTime(task: TaskDetail): boolean {
  const { me } = useSession();
  const isAssignee = me !== null && task.assignees.some((a) => a.id === me.user.id);
  return timeTrackingShown && (canStartTimer(task) || isAssignee);
}

function TaskBanner({ task }: { task: TaskDetail }) {
  const { fieldsLock } = taskFieldAccess(task);
  const lockText = useLockText(fieldsLock);
  const projectClosed = fieldsLock === "project_closed";
  return (
    <>
      <TaskStateBanner task={task} lockText={projectClosed ? null : lockText} />
      {projectClosed ? <DetailBanner>{lockText}</DetailBanner> : null}
    </>
  );
}

function TaskStateBanner({ task, lockText }: { task: TaskDetail; lockText: string | null }) {
  const { t } = useLingui();
  const format = useFormat();
  const lockLine = lockText ? <DetailBanner>{lockText}</DetailBanner> : null;
  const deciding = useCanDecideTask(task);
  if (task.revision_requested) return <TaskRevisionNotice task={task} />;
  const latest = task.reviews[0];
  if (task.status === "review" && latest?.status === "pending") {
    if (deciding) return null;
    const when = format.dateTime(latest.submitted_at);
    const who = latest.submitted_by.name;
    return <DetailBanner>{t`Submitted ${when} by ${who}`}</DetailBanner>;
  }
  if (!isClosedStatus(task.status)) return lockLine;
  const decided = task.reviews.find((r) => r.decided_at && r.decided_by);
  const at = decided?.decided_at ?? task.completed_at;
  const when = at ? format.dateTime(at) : null;
  const who = decided?.decided_by?.name;
  if (!when) return lockLine;
  if (task.status === "rejected") {
    return <DetailBanner>{who ? t`Rejected ${when} by ${who}` : t`Rejected ${when}`}</DetailBanner>;
  }
  return <DetailBanner>{who ? t`Approved ${when} by ${who}` : t`Done ${when}`}</DetailBanner>;
}

function TaskTime({ task }: { task: TaskDetail }) {
  const { t } = useLingui();
  const showsTime = useShowsTaskTime(task);
  const onStarted = useStartWorkWithTimer(task);
  if (!showsTime) return null;
  return (
    <DetailSection id="task-time-heading" title={t`Time`} card>
      <TaskTimerControl task={task} part="all" {...(onStarted ? { onStarted } : {})} />
    </DetailSection>
  );
}

export function TaskDetailMain({
  task,
  compactProperties,
  composerSlot,
  title,
}: {
  task: TaskDetail;
  compactProperties: boolean;
  composerSlot: HTMLElement | null;
  title?: ReactNode;
}) {
  return (
    <div className="grid min-w-0 grid-cols-1 content-start pb-6">
      <div className="grid min-w-0 grid-cols-1 gap-3 empty:hidden not-empty:mb-6">
        <TaskSnoozeMarker task={task} />
        <TaskBanner task={task} />
      </div>
      {title}
      {compactProperties ? (
        <div className={title ? "mt-3" : undefined}>
          <TaskProperties task={task} layout="compact" />
          <TaskInfo task={task} layout="compact" />
        </div>
      ) : null}
      <div className={compactProperties || title ? "mt-5" : undefined}>
        <TaskDetailsSection task={task} />
      </div>
      <div className="mt-3 grid min-w-0 grid-cols-1 gap-6">
        <TaskDecisionSection task={task} />
        <TaskTime task={task} />
        <TaskSubtasks task={task} />
        <TaskReviewPanel task={task} />
      </div>
      <hr className="mt-6 mb-8" />
      <TaskCommentsSection task={task} composerSlot={composerSlot} />
    </div>
  );
}

export function TaskInfo({ task, layout }: { task: TaskDetail; layout: "panel" | "compact" }) {
  const { t } = useLingui();
  const format = useFormat();
  const lines = [
    { label: t`Division`, value: task.context.division_name },
    ...(task.created_by_user ? [{ label: t`Created by`, value: task.created_by_user.name }] : []),
    {
      label: t`Created`,
      value:
        layout === "panel"
          ? format.dateTime(task.created_at)
          : format.timestampDate(task.created_at),
    },
    ...(layout === "compact" || task.updated_at === task.created_at
      ? []
      : [{ label: t`Updated`, value: format.dateTime(task.updated_at) }]),
  ];
  return (
    <dl
      data-slot="task-info"
      className={cn(
        "min-w-0 text-xs/5 text-muted-foreground",
        layout === "panel" ? "grid gap-0.5" : "mt-1 flex flex-wrap gap-x-3",
      )}
    >
      {lines.map(({ label, value }) => (
        <div
          key={label}
          className={cn(
            "min-w-0",
            layout === "panel"
              ? "grid grid-cols-[4.25rem_minmax(0,1fr)] gap-x-1"
              : "flex max-w-full gap-x-1",
          )}
        >
          <dt className="[overflow-wrap:anywhere]">{label}</dt>
          <dd className="min-w-0 [overflow-wrap:anywhere]">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
