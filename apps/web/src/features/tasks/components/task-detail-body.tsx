import { useLingui } from "@lingui/react/macro";
import { CircleCheckIcon, CircleXIcon, ClipboardCheckIcon } from "lucide-react";
import type { ReactNode } from "react";

import type { TaskDetail } from "@/api/generated/model/taskDetail";
import { useSession } from "@/app/session";
import { TaskCommentsSection } from "@/features/collaboration";
import { TaskDecisionSection, TaskRevisionNotice, useCanDecideTask } from "@/features/reviews";
import { closingDecision } from "@/features/reviews/decision-model";
import { useStartWorkWithTimer } from "@/features/tasks/components/task-actions";
import { EventBanner } from "@/features/tasks/components/event-banner";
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
import { PersonTime } from "@/shared/display/person-time";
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
  const lockLine = lockText ? <DetailBanner>{lockText}</DetailBanner> : null;
  const deciding = useCanDecideTask(task);
  if (task.revision_requested) return <TaskRevisionNotice task={task} />;
  const latest = task.reviews[0];
  if (task.status === "review" && latest?.status === "pending") {
    if (deciding) return null;
    const no = latest.submission_no;
    return (
      <EventBanner
        icon={ClipboardCheckIcon}
        title={t`Submission #${no}`}
        name={latest.submitted_by.name}
        at={latest.submitted_at}
      />
    );
  }
  if (!isClosedStatus(task.status)) return lockLine;
  const decided = closingDecision(task);
  const at = decided?.decided_at ?? task.completed_at;
  if (!at) return lockLine;
  const rejected = task.status === "rejected";
  const doneTitle = decided ? t`Approved` : t`Done`;
  return (
    <EventBanner
      icon={rejected ? CircleXIcon : CircleCheckIcon}
      title={rejected ? t`Rejected` : doneTitle}
      name={decided?.decided_by?.name}
      at={at}
      note={decided?.decision_notes}
    />
  );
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
      </div>
      <hr className="mt-6 mb-8" />
      <TaskCommentsSection task={task} composerSlot={composerSlot} />
    </div>
  );
}

export function TaskInfo({ task, layout }: { task: TaskDetail; layout: "panel" | "compact" }) {
  const { t } = useLingui();
  const lines: { label: string; value: ReactNode }[] = [
    { label: t`Division`, value: task.context.division_name },
    {
      label: t`Created`,
      value: <PersonTime name={task.created_by_user?.name} at={task.created_at} />,
    },
    ...(layout === "compact" || task.updated_at === task.created_at
      ? []
      : [{ label: t`Updated`, value: <PersonTime at={task.updated_at} /> }]),
  ];
  return (
    <dl
      data-slot="task-info"
      className={cn(
        "min-w-0 text-xs/5 text-muted-foreground",
        layout === "panel" ? "grid gap-2" : "mt-1 grid gap-0.5",
      )}
    >
      {lines.map(({ label, value }) => (
        <div
          key={label}
          className={cn("min-w-0", layout === "panel" ? "grid" : "flex max-w-full gap-x-1.5")}
        >
          <dt className="shrink-0">{label}</dt>
          <dd className="min-w-0 text-foreground [overflow-wrap:anywhere]">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
