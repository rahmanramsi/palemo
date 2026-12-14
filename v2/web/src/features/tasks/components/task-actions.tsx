// Task header actions (D-1, D-28): one primary business action: "Open review" while a pending
// review waits for the caller's decision (IA-15, F-r5-032), "Assign task" for an unassigned open
// task the caller may plan (F-r4-016), else "Submit for review", or "Move to In progress" when that
// is the only step left (a status change, named apart from the aside's "Start timer"). Everything
// else is in "More", in priority order: Move to In progress (when it is not primary), Edit details,
// Edit assignee and dates (the one edit entry point each, F-after-053; left out while "Assign" opens
// it), Move back to To do, Delete task. One button keeps the phone bar on one row (D-23). PATCH
// status only offers `todo`/`in_progress` (contract TaskUpdate.status). Display only: the API
// decides.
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
  UserPlusIcon,
} from "lucide-react";
import { Suspense, useState } from "react";

import { lazyWithRetry } from "@/shared/lib/lazy";
import type { TaskDetail } from "@/api/generated/model/taskDetail";
import { Button, buttonVariants } from "@/components/ui/button";
import { TaskReviewAction } from "@/features/reviews";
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
      // 412: the task changed elsewhere; load it so the next try uses the new version.
      showError(e, () => fetchLatestTask(queryClient, task.id));
    }
  };
  return { move, isPending };
}

/**
 * Which action is primary: "Assign" (an open task without assignee that the caller may plan),
 * "Submit for review" or "Move to In progress". `any`: TaskPrimaryActions renders something.
 */
export function useTaskPrimaryAvailability(task: TaskDetail) {
  const access = useTaskAccess(task);
  // The pending submission the caller may decide (`Review.permissions.can_decide`, display only).
  const latest = task.reviews[0];
  const decidable =
    task.status === "review" &&
    latest?.status === "pending" &&
    latest.permissions?.can_decide === true
      ? latest
      : null;
  const canAssign = access.canManage && !isClosedStatus(task.status) && !task.assignee;
  const canSubmit = task.permissions?.can_submit === true;
  const canStart = access.canWork && manualStatusTargets(task.status).includes("in_progress");
  const primary = decidable
    ? ("review" as const)
    : canAssign
      ? ("assign" as const)
      : canSubmit
        ? ("submit" as const)
        : canStart
          ? ("start" as const)
          : null;
  return { canAssign, canSubmit, canStart, decidable, primary, any: primary !== null };
}

/** The one primary action for the DetailPage header (and the phone bar). */
export function TaskPrimaryActions({ task }: { task: TaskDetail }) {
  const { t } = useLingui();
  const { move, isPending } = useMoveStatus(task);
  const overlay = useOverlayParam("edit");
  const { primary, decidable } = useTaskPrimaryAvailability(task);
  if (primary === "review" && decidable) {
    // The decision lives on the review page (J-V2); the task links there directly (IA-15).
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
    // Opens the assignee and dates dialog (the one place the assignee is edited, F-after-053).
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

/** "More" menu entries and the delete dialog they open. */
export function useTaskOverflow(task: TaskDetail): {
  actions: DetailAction[];
  dialogs: React.ReactNode;
} {
  const { t } = useLingui();
  const access = useTaskAccess(task);
  const { move } = useMoveStatus(task);
  const { canStart, primary } = useTaskPrimaryAvailability(task);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteMounted, setDeleteMounted] = useState(false);
  // `?edit=details|planning`: URL-driven dialogs (UX §8.2), only on an open task the caller may edit.
  const overlay = useOverlayParam("edit");
  const editable = access.canManage && !isClosedStatus(task.status);
  const detailsOpen = editable && overlay.value === "details";
  const planningOpen = editable && overlay.value === "planning";
  const detailsMounted = useMountAfterFirstOpen(detailsOpen);
  const planningMounted = useMountAfterFirstOpen(planningOpen);
  const actions: DetailAction[] = [];
  // "Move to In progress" when another action is primary. "Submit for review" is only ever primary
  // (TaskReviewAction holds its dialog); an unassigned task has nobody to submit it.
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
    // Unassigned: "Assign" (primary) opens the same dialog.
    if (primary !== "assign") {
      actions.push({
        id: "planning",
        label: t`Edit assignee and dates`,
        icon: CalendarClockIcon,
        onSelect: () => overlay.open("planning"),
      });
    }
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
      {deleteMounted ? (
        <DeleteTaskDialog task={task} open={deleteOpen} onOpenChange={setDeleteOpen} />
      ) : null}
      {detailsMounted ? (
        <TaskDetailsDialog task={task} open={detailsOpen} onClose={overlay.close} />
      ) : null}
      {planningMounted ? (
        <TaskPlanningDialog task={task} open={planningOpen} onClose={overlay.close} />
      ) : null}
    </Suspense>
  );
  return { actions, dialogs };
}

/**
 * Starting a timer on a To do / Revision task also starts the work (PATCH status in_progress), so
 * the badge, the header action and the running timer agree. POST /time-entries/start never changes the
 * task status (contract), so the web does it, only when the caller may change the status. A failed
 * PATCH leaves the timer running and shows the error (the user can still press "Move to In progress").
 */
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
      // The whole announcement, replacing "Timer started" (W-18, F-r6-046: never two joined).
      return t`Timer started · Status: In progress`;
    } catch (e) {
      showError(e, () => fetchLatestTask(queryClient, task.id));
      return null;
    }
  };
}
