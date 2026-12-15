import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  CalendarClockIcon,
  ClipboardCheckIcon,
  CircleDashedIcon,
  CircleDotIcon,
  PencilIcon,
  Trash2Icon,
  UserCheckIcon,
  UserPlusIcon,
} from "lucide-react";
import { Suspense, useState } from "react";

import { lazyWithRetry } from "@/shared/lib/lazy";
import type { TaskDetail } from "@/api/generated/model/taskDetail";
import { Button, buttonVariants } from "@/components/ui/button";
import { TaskReviewAction, useIsTaskAssignee, useSubmitOnBehalfAction } from "@/features/reviews";
import { useTaskAccess } from "@/features/tasks/access";
import { isClosedStatus, manualStatusTargets } from "@/features/tasks/labels";
import { usePatchTask } from "@/features/tasks/mutations";
import { fetchLatestTask } from "@/features/tasks/queries";
import type { DetailAction } from "@/shared/detail/detail-actions";
import { useMountAfterFirstOpen, useOverlayParam } from "@/shared/overlays/use-overlay-param";
import { useActionErrorToast } from "@/shared/async/action-error-toast";

const DeleteTaskDialog = lazyWithRetry(
  () => import("@/features/tasks/components/delete-task-dialog"),
);
const TaskDetailsDialog = lazyWithRetry(
  () => import("@/features/tasks/components/task-details-dialog"),
);
const TaskPlanningDialog = lazyWithRetry(
  () => import("@/features/tasks/components/task-planning-dialog"),
);

function useMoveStatus(task: TaskDetail) {
  const showError = useActionErrorToast();
  const queryClient = useQueryClient();
  const { patch, isPending } = usePatchTask();
  const move = async (status: "todo" | "in_progress") => {
    if (isPending) return;
    try {
      await patch(task, { status });
    } catch (e) {
      showError(e, () => fetchLatestTask(queryClient, task.id));
    }
  };
  return { move, isPending };
}

export function useTaskPrimaryAvailability(task: TaskDetail) {
  const access = useTaskAccess(task);
  const latest = task.reviews[0];
  const decidable =
    task.status === "review" &&
    latest?.status === "pending" &&
    latest.permissions?.can_decide === true
      ? latest
      : null;
  const canAssign = access.canManage && !isClosedStatus(task.status) && !task.assignee;
  const isAssignee = useIsTaskAssignee(task);
  const canSubmit = task.permissions?.can_submit === true && isAssignee;
  const canStart = access.canWork && manualStatusTargets(task.status).includes("in_progress");
  const primary = decidable
    ? ("review" as const)
    : canAssign
      ? ("assign" as const)
      : canSubmit
        ? ("submit" as const)
        : canStart && isAssignee
          ? ("start" as const)
          : null;
  return { canAssign, canSubmit, canStart, decidable, primary, any: primary !== null };
}

export function TaskPrimaryActions({ task }: { task: TaskDetail }) {
  const { t } = useLingui();
  const { move, isPending } = useMoveStatus(task);
  const overlay = useOverlayParam("edit");
  const { primary, decidable } = useTaskPrimaryAvailability(task);
  if (primary === "review" && decidable) {
    return (
      <Link
        to="/reviews/$reviewId"
        params={{ reviewId: decidable.id }}
        className={buttonVariants({ className: "pointer-coarse:h-11 max-md:w-full" })}
      >
        <ClipboardCheckIcon aria-hidden="true" data-icon="inline-start" />
        {t`Open review`}
      </Link>
    );
  }
  if (primary === "assign") {
    return (
      <Button
        type="button"
        className="pointer-coarse:h-11 max-md:w-full"
        onClick={() => overlay.open("planning")}
      >
        <UserPlusIcon aria-hidden="true" data-icon="inline-start" />
        {t`Assign task`}
      </Button>
    );
  }
  if (primary === "submit") return <TaskReviewAction task={task} />;
  if (primary !== "start") return null;
  return (
    <Button
      type="button"
      className="pointer-coarse:h-11 max-md:w-full"
      aria-disabled={isPending || undefined}
      onClick={() => void move("in_progress")}
    >
      <CircleDotIcon aria-hidden="true" data-icon="inline-start" />
      {t`Move to In progress`}
    </Button>
  );
}

export function useTaskOverflow(task: TaskDetail): {
  actions: DetailAction[];
  dialogs: React.ReactNode;
} {
  const { t } = useLingui();
  const access = useTaskAccess(task);
  const { move } = useMoveStatus(task);
  const { canStart, primary } = useTaskPrimaryAvailability(task);
  const submitOnBehalf = useSubmitOnBehalfAction(task);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteMounted, setDeleteMounted] = useState(false);
  const overlay = useOverlayParam("edit");
  const editable = access.canManage && !isClosedStatus(task.status);
  const detailsOpen = editable && overlay.value === "details";
  const canSetReviewers = task.permissions?.can_set_reviewers === true;
  const inReview = task.status === "review";
  const planningOpen =
    (editable && !inReview && overlay.value === "planning") ||
    (canSetReviewers && overlay.value === "reviewer");
  const detailsMounted = useMountAfterFirstOpen(detailsOpen);
  const planningMounted = useMountAfterFirstOpen(planningOpen);
  const actions: DetailAction[] = [];
  if (submitOnBehalf.action) actions.push(submitOnBehalf.action);
  if (canStart && primary !== "start") {
    actions.push({
      id: "start",
      label: t`Move to In progress`,
      icon: CircleDotIcon,
      onSelect: () => void move("in_progress"),
    });
  }
  if (editable) {
    actions.push({
      id: "details",
      label: t`Edit details`,
      icon: PencilIcon,
      onSelect: () => overlay.open("details"),
    });
    if (primary !== "assign" && !inReview) {
      actions.push({
        id: "planning",
        label: canSetReviewers ? t`Edit PIC, reviewer and dates` : t`Edit PIC and dates`,
        icon: CalendarClockIcon,
        onSelect: () => overlay.open("planning"),
      });
    }
  }
  if (canSetReviewers && inReview) {
    actions.push({
      id: "reviewer",
      label: t`Change reviewer`,
      icon: UserCheckIcon,
      onSelect: () => overlay.open("reviewer"),
    });
  }
  if (access.canWork && manualStatusTargets(task.status).includes("todo")) {
    actions.push({
      id: "todo",
      label: t`Move back to To do`,
      icon: CircleDashedIcon,
      onSelect: () => void move("todo"),
    });
  }
  if (access.canDelete) {
    actions.push({
      id: "delete",
      label: t`Delete task`,
      icon: Trash2Icon,
      destructive: true,
      onSelect: () => {
        setDeleteMounted(true);
        setDeleteOpen(true);
      },
    });
  }
  const dialogs = (
    <Suspense fallback={null}>
      {submitOnBehalf.dialog}
      {deleteMounted ? (
        <DeleteTaskDialog task={task} open={deleteOpen} onOpenChange={setDeleteOpen} />
      ) : null}
      {detailsMounted ? (
        <TaskDetailsDialog task={task} open={detailsOpen} onClose={overlay.close} />
      ) : null}
      {planningMounted ? (
        <TaskPlanningDialog
          task={task}
          open={planningOpen}
          reviewerOnly={overlay.value === "reviewer"}
          onClose={overlay.close}
        />
      ) : null}
    </Suspense>
  );
  return { actions, dialogs };
}

export function useStartWorkWithTimer(task: TaskDetail) {
  const { t } = useLingui();
  const showError = useActionErrorToast();
  const queryClient = useQueryClient();
  const { patch } = usePatchTask();
  const access = useTaskAccess(task);
  if (!access.canWork || (task.status !== "todo" && task.status !== "revision")) return undefined;
  return async (): Promise<string | null> => {
    try {
      await patch(task, { status: "in_progress" });
      return t`Timer started · Status: In progress`;
    } catch (e) {
      showError(e, () => fetchLatestTask(queryClient, task.id));
      return null;
    }
  };
}
