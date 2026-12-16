import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";

import type { TaskDetail } from "@/api/generated/model/taskDetail";
import { TaskCommentsSection } from "@/features/collaboration";
import { TaskReviewPanel, TaskRevisionNotice } from "@/features/reviews";
import { TaskChecklist } from "@/features/tasks/components/task-checklist";
import {
  TaskEditOverlayProvider,
  TaskPrimaryActions,
  useLocalEditOverlay,
  useStartWorkWithTimer,
  useTaskOverflow,
  useTaskPrimaryAvailability,
} from "@/features/tasks/components/task-actions";
import { TaskDetailsSection } from "@/features/tasks/components/task-details-section";
import { TaskRecurrenceValue } from "@/features/tasks/components/task-recurrence-line";
import { TaskReviewerValue, useReviewerLabel } from "@/features/tasks/components/task-reviewer";
import { TaskAttachments } from "@/features/tasks/sheet/task-attachments";
import { LabelChips } from "@/features/tasks/labels/label-chips";
import { LabelPicker } from "@/features/tasks/labels/label-picker";
import { isClosedStatus } from "@/features/tasks/labels";
import { TaskTimerControl } from "@/features/time-tracking";
import { canStartTimer } from "@/features/time-tracking/lib/trackable";
import { useSession } from "@/app/session";
import { DetailOverflowMenu } from "@/shared/detail/detail-actions";
import { DetailBanner } from "@/shared/detail/detail-banner";
import { DetailFacts, DetailSection, type DetailFactEntry } from "@/shared/detail/detail-page";
import { DueDate } from "@/shared/display/due-date";
import { PicAvatars } from "@/shared/display/pic-avatars";
import { TaskParent } from "@/shared/display/task-parent";
import { taskPriorityLabels } from "@/shared/display/task-priority";
import { TaskStatusBadge } from "@/shared/display/task-status";
import { useFormat } from "@/shared/lib/format";

export function useShowsTaskTime(task: TaskDetail): boolean {
  const { me } = useSession();
  return canStartTimer(task) || (me !== null && task.assignees.some((a) => a.id === me.user.id));
}

export function TaskBanner({ task }: { task: TaskDetail }) {
  const { t } = useLingui();
  const format = useFormat();
  if (task.revision_requested) return <TaskRevisionNotice task={task} />;
  const latest = task.reviews[0];
  if (task.status === "review" && latest?.status === "pending") {
    const when = format.dateTime(latest.submitted_at);
    const who = latest.submitted_by.name;
    return <DetailBanner>{t`Submitted ${when} by ${who}`}</DetailBanner>;
  }
  if (!isClosedStatus(task.status)) return null;
  const decided = task.reviews.find((r) => r.decided_at && r.decided_by);
  const at = decided?.decided_at ?? task.completed_at;
  const when = at ? format.dateTime(at) : null;
  const who = decided?.decided_by?.name;
  if (!when) return null;
  if (task.status === "rejected") {
    return <DetailBanner>{who ? t`Rejected ${when} by ${who}` : t`Rejected ${when}`}</DetailBanner>;
  }
  return <DetailBanner>{who ? t`Approved ${when} by ${who}` : t`Done ${when}`}</DetailBanner>;
}

export function TaskPicMeta({ task }: { task: TaskDetail }) {
  const { t } = useLingui();
  return (
    <span className="min-w-0 [overflow-wrap:anywhere]">
      {task.assignees.length > 0 ? (
        <span className="inline-flex max-w-full min-w-0 items-center gap-1.5">
          <span className="shrink-0">{t`PIC`}</span>
          <PicAvatars people={task.assignees} className="text-foreground" withName />
        </span>
      ) : (
        t`No PIC`
      )}
    </span>
  );
}

export function showsTaskLabels(task: TaskDetail): boolean {
  return task.labels.length > 0 || task.permissions?.can_move === true;
}

export function TaskLabelsRow({ task }: { task: TaskDetail }) {
  if (!showsTaskLabels(task)) return null;
  return (
    <div
      data-slot="task-labels"
      className="flex min-h-7 min-w-0 flex-wrap items-center gap-x-2 gap-y-1"
    >
      <LabelChips labels={task.labels} />
      <LabelPicker task={task} />
    </div>
  );
}

export function useTaskFacts(task: TaskDetail): DetailFactEntry[] {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const format = useFormat();
  const reviewerLabel = useReviewerLabel(task);
  return [
    {
      label: t`Due date`,
      value: (
        <DueDate
          dueDate={task.due_date}
          closed={isClosedStatus(task.status)}
          stacked
          label={false}
        />
      ),
    },
    { label: t`Priority`, value: i18n._(taskPriorityLabels[task.priority]) },
    { label: t`Part of`, value: <TaskParent context={task.context} compact wrapName /> },
    { label: reviewerLabel, value: <TaskReviewerValue task={task} /> },
    { label: t`Review`, value: task.review_required ? t`Required` : t`Not required` },
    task.start_date
      ? {
          label: t`Start date`,
          value: <span className="font-numeric tabular-nums">{format.date(task.start_date)}</span>,
        }
      : null,
  ];
}

export function TaskDetailMain({ task }: { task: TaskDetail }) {
  return (
    <>
      <TaskDetailsSection task={task} />
      <TaskChecklist task={task} />
      <TaskReviewPanel task={task} />
      <TaskAttachments task={task} />
      <TaskCommentsSection taskId={task.id} />
    </>
  );
}

function TaskDetailBodyContent({ task }: { task: TaskDetail }) {
  const { t } = useLingui();
  const overflow = useTaskOverflow(task);
  const hasPrimary = useTaskPrimaryAvailability(task).any;
  const onTimerStarted = useStartWorkWithTimer(task);
  const showsTime = useShowsTaskTime(task);
  const facts = useTaskFacts(task);
  const actions = overflow.actions.filter((a) => a.id !== "delete");
  const timerProps = onTimerStarted ? { onStarted: onTimerStarted } : {};
  return (
    <div className="grid min-w-0 grid-cols-1 gap-6">
      <div className="grid min-w-0 grid-cols-1 gap-3">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted-foreground">
            <TaskStatusBadge status={task.status} />
            <TaskPicMeta task={task} />
            {task.recurrence ? <TaskRecurrenceValue recurrence={task.recurrence} /> : null}
          </div>
          {hasPrimary || actions.length > 0 ? (
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              {hasPrimary ? <TaskPrimaryActions task={task} /> : null}
              <DetailOverflowMenu actions={actions} />
            </div>
          ) : null}
        </div>
        <TaskLabelsRow task={task} />
        <TaskBanner task={task} />
        <DetailFacts facts={facts} className="border-y py-4" />
      </div>
      {showsTime ? (
        <DetailSection id="task-sheet-time-heading" title={t`Time`} card>
          <TaskTimerControl task={task} part="all" {...timerProps} />
        </DetailSection>
      ) : null}
      <TaskDetailMain task={task} />
      {overflow.dialogs}
    </div>
  );
}

export function TaskDetailBody({ task }: { task: TaskDetail }) {
  const overlay = useLocalEditOverlay();
  return (
    <TaskEditOverlayProvider value={overlay}>
      <TaskDetailBodyContent task={task} />
    </TaskEditOverlayProvider>
  );
}
