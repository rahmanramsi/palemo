import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  CalendarClockIcon,
  CircleCheckIcon,
  ClipboardCheckIcon,
  CircleDashedIcon,
  CircleDotIcon,
  PencilIcon,
  RotateCcwIcon,
  Trash2Icon,
  UserCheckIcon,
  UserPlusIcon,
} from "lucide-react";
import { createContext, Suspense, useContext, useState } from "react";

import { lazyWithRetry } from "@/shared/lib/lazy";
import type { TaskDetail } from "@/api/generated/model/taskDetail";
import type { TaskStatus } from "@/api/generated/model/taskStatus";
import { Button, buttonVariants } from "@/components/ui/button";
import { TaskReviewAction, useIsTaskAssignee, useSubmitOnBehalfAction } from "@/features/reviews";
import { useTaskAccess } from "@/features/tasks/access";
import { isClosedStatus, statusMoveActions } from "@/features/tasks/labels";
import { useMoveTask } from "@/features/tasks/mutations";
import { fetchLatestTask } from "@/features/tasks/queries";
import type { DetailAction } from "@/shared/detail/detail-actions";
import {
  type OverlayParam,
  useMountAfterFirstOpen,
  useOverlayParam,
} from "@/shared/overlays/use-overlay-param";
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

const TaskEditOverlayContext = createContext<OverlayParam | null>(null);

export const TaskEditOverlayProvider = TaskEditOverlayContext;

function useEditOverlay(): OverlayParam {
  const inUrl = useOverlayParam("edit");
  return useContext(TaskEditOverlayContext) ?? inUrl;
}

export function useLocalEditOverlay(): OverlayParam {
  const [value, setValue] = useState<string | undefined>(undefined);
  return {
    value,
    isOpen: value !== undefined,
    open: (next = "1") => setValue(next),
    close: () => setValue(undefined),
  };
}

function useMoveStatus(task: TaskDetail) {
  const showError = useActionErrorToast();
  const queryClient = useQueryClient();
  const { move: moveTask, isPending } = useMoveTask();
  const move = async (status: TaskStatus) => {
    if (isPending) return;
    try {
      await moveTask(task, { status });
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
  const moves = statusMoveActions(task.status, task.permissions?.move_targets ?? []);
  const canStart = moves.some((m) => m.action === "start");
  const canFinish = moves.some((m) => m.action === "mark_done");
  const primary = decidable
    ? ("review" as const)
    : canAssign
      ? ("assign" as const)
      : canSubmit
        ? ("submit" as const)
        : canStart && isAssignee
          ? ("start" as const)
          : canFinish && isAssignee
            ? ("done" as const)
            : null;
  return { canAssign, canSubmit, canStart, decidable, moves, primary, any: primary !== null };
}

export function TaskPrimaryActions({ task }: { task: TaskDetail }) {
  const { t } = useLingui();
  const { move, isPending } = useMoveStatus(task);
  const overlay = useEditOverlay();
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
  if (primary === "done") {
    return (
      <Button
        type="button"
        className="pointer-coarse:h-11 max-md:w-full"
        aria-disabled={isPending || undefined}
        onClick={() => void move("done")}
      >
        <CircleCheckIcon aria-hidden="true" data-icon="inline-start" />
        {t`Mark done`}
      </Button>
    );
  }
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
  const { moves, primary } = useTaskPrimaryAvailability(task);
  const submitOnBehalf = useSubmitOnBehalfAction(task);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteMounted, setDeleteMounted] = useState(false);
  const overlay = useEditOverlay();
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
  for (const { action, target } of moves) {
    if (action === "start" && primary !== "start") {
      actions.push({
        id: "start",
        label: t`Move to In progress`,
        icon: CircleDotIcon,
        onSelect: () => void move(target),
      });
    }
    if (action === "mark_done" && primary !== "done") {
      actions.push({
        id: "done",
        label: t`Mark done`,
        icon: CircleCheckIcon,
        onSelect: () => void move(target),
      });
    }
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
  for (const { action, target } of moves) {
    if (action === "back_to_todo") {
      actions.push({
        id: "todo",
        label: t`Move back to To do`,
        icon: CircleDashedIcon,
        onSelect: () => void move(target),
      });
    }
    if (action === "reopen") {
      actions.push({
        id: "reopen",
        label: t`Reopen`,
        icon: RotateCcwIcon,
        onSelect: () => void move(target),
      });
    }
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
  const { move } = useMoveTask();
  const canStart = task.permissions?.move_targets.includes("in_progress") === true;
  if (!canStart || task.status !== "todo") return undefined;
  return async (): Promise<string | null> => {
    try {
      await move(task, { status: "in_progress" });
      return t`Timer started · Status: In progress`;
    } catch (e) {
      showError(e, () => fetchLatestTask(queryClient, task.id));
      return null;
    }
  };
}
