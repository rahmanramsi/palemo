import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { ChevronDownIcon } from "lucide-react";
import { Suspense, useState } from "react";

import type { TaskDetail } from "@/api/generated/model/taskDetail";
import type { TaskStatus } from "@/api/generated/model/taskStatus";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "@/components/ui/toast-manager";
import {
  boardColumnsWithRejected,
  type MovePlan,
  type NotedDecision,
} from "@/features/tasks/board/board-model";
import { decidableReview } from "@/features/reviews/decision-model";
import { useTaskDecision } from "@/features/reviews/decision-context";
import { planStatusChange } from "@/features/tasks/components/status-change-model";
import { openReviewNote } from "@/features/tasks/board/review-note-store";
import { useMoveTask } from "@/features/tasks/mutations";
import { fetchLatestTask } from "@/features/tasks/queries";
import { submittedReviewId } from "@/features/tasks/undo/task-undo-model";
import { useReviewApproval } from "@/features/tasks/undo/use-review-approval";
import { useTaskUndo } from "@/features/tasks/undo/use-task-undo";
import { useActionErrorToast } from "@/shared/async/action-error-toast";
import { TaskStatusBadge, TaskStatusIcon, taskStatusLabels } from "@/shared/display/task-status";
import { lazyWithRetry } from "@/shared/lib/lazy";

const BoardDecisionDialog = lazyWithRetry(
  () => import("@/features/tasks/board/board-decision-dialog"),
);

type StatusOption = { status: TaskStatus; plan: MovePlan };

export function TaskStatusMenuOptions({
  current,
  options,
  onChoose,
}: {
  current: TaskStatus;
  options: StatusOption[];
  onChoose: (status: TaskStatus) => void;
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  return (
    <DropdownMenuGroup>
      <DropdownMenuLabel>{t`Move to`}</DropdownMenuLabel>
      <DropdownMenuRadioGroup value={current} onValueChange={(next: TaskStatus) => onChoose(next)}>
        {options.map(({ status, plan }) => (
          <DropdownMenuRadioItem
            key={status}
            value={status}
            closeOnClick
            disabled={status !== current && plan.kind === "refuse"}
            data-task-status-option={status}
          >
            <TaskStatusIcon status={status} />
            {i18n._(taskStatusLabels[status])}
          </DropdownMenuRadioItem>
        ))}
      </DropdownMenuRadioGroup>
    </DropdownMenuGroup>
  );
}

type Pending = { task: TaskDetail; reviewId: string; decision: NotedDecision };

export function TaskStatusControl({ task }: { task: TaskDetail }) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const queryClient = useQueryClient();
  const showError = useActionErrorToast();
  const { move, isPending } = useMoveTask();
  const { offerMove } = useTaskUndo();
  const { approve } = useReviewApproval();
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const decision = useTaskDecision(task);
  const planOf = (status: TaskStatus) =>
    planStatusChange(task, status, decidableReview(task)?.permissions?.can_approve ?? null);
  const options = boardColumnsWithRejected.map((status) => ({ status, plan: planOf(status) }));
  const choosable = options.some((o) => o.plan.kind === "move" || o.plan.kind === "decide");
  if (!choosable) return <TaskStatusBadge status={task.status} />;
  const current = i18n._(taskStatusLabels[task.status]);
  const working = busy || isPending;

  const choose = async (status: TaskStatus) => {
    if (working) return;
    const plan = planOf(status);
    if (plan.kind === "move") {
      try {
        const statusName = i18n._(taskStatusLabels[status]);
        const updated = await move(task, { status });
        const reviewId = submittedReviewId(plan.submit, updated);
        const addNote = reviewId
          ? {
              children: t`Add note`,
              onClick: () => openReviewNote({ taskId: task.id, title: task.title, reviewId }),
            }
          : undefined;
        const title = reviewId ? t`Submitted for review` : t`Moved to ${statusName}`;
        offerMove(title, task, updated, undefined, addNote);
      } catch (e) {
        showError(e, () => fetchLatestTask(queryClient, task.id));
      }
      return;
    }
    if (plan.kind !== "decide") return;
    if (plan.decision === "approve" && decision?.bridge.get()) {
      decision.bridge.get()?.approveNow();
      return;
    }
    setBusy(true);
    try {
      const detail = await fetchLatestTask(queryClient, task.id);
      const review = detail.reviews.find((r) => r.status === "pending");
      const allowed =
        plan.decision === "approve"
          ? review?.permissions?.can_approve === true
          : review?.permissions?.can_decide === true;
      if (!review || !allowed) {
        toast.add({ type: "error", title: t`Only a reviewer can decide` });
        return;
      }
      if (plan.decision === "approve") {
        await approve(detail, review.id);
        return;
      }
      setPending({ task: detail, reviewId: review.id, decision: plan.decision });
    } catch (e) {
      showError(e, () => fetchLatestTask(queryClient, task.id));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="-my-1.5 -ms-1 h-auto min-h-8 max-w-full gap-0 px-1 pointer-coarse:-my-3 pointer-coarse:min-h-11"
              aria-label={t`Status: ${current}`}
              aria-busy={working || undefined}
              data-task-status-control=""
            />
          }
        >
          <TaskStatusBadge status={task.status} />
          <ChevronDownIcon aria-hidden="true" className="size-4 text-muted-foreground" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-56">
          <TaskStatusMenuOptions
            current={task.status}
            options={options}
            onChoose={(next) => void choose(next)}
          />
        </DropdownMenuContent>
      </DropdownMenu>
      <Suspense fallback={null}>
        {pending ? (
          <BoardDecisionDialog
            task={pending.task}
            reviewId={pending.reviewId}
            decision={pending.decision}
            onClose={() => setPending(null)}
          />
        ) : null}
      </Suspense>
    </>
  );
}
