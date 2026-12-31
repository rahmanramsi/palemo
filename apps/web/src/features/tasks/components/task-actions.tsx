import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import {
  AlarmClockIcon,
  ArchiveIcon,
  CircleCheckIcon,
  ClipboardCheckIcon,
  HistoryIcon,
  ListTreeIcon,
  Trash2Icon,
  UnlinkIcon,
  UserPlusIcon,
} from "lucide-react";
import { Suspense, useRef, useState } from "react";

import { lazyWithRetry } from "@/shared/lib/lazy";
import { usePinDetailAction } from "@/app/shell/pins-section/pin-menu";
import { useActiveDivisionId } from "@/app/active-division";
import { createIdempotencyKey } from "@/api/client";
import {
  archiveTask,
  getListTasksQueryKey,
  unarchiveTask,
} from "@/api/generated/endpoints/tasks/tasks";
import type { TaskDetail } from "@/api/generated/model/taskDetail";
import type { TaskStatus } from "@/api/generated/model/taskStatus";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast-manager";
import { useRecordActivity } from "@/features/audit/record-activity-sheet";
import {
  compactActionClass,
  TaskReviewAction,
  useCanDecideTask,
  useIsTaskAssignee,
} from "@/features/reviews";
import { useTaskAccess } from "@/features/tasks/access";
import { canArchive } from "@/features/tasks/board/board-model";
import { canToggleReviewRequired } from "@/features/tasks/edit-model";
import { PrimaryShortcutKey } from "@/features/tasks/detail/shortcut-key";
import { useDirectSave } from "@/features/tasks/inline/use-direct-save";
import { useOfferPatchUndo } from "@/features/tasks/inline/use-offer-patch-undo";
import { isClosedStatus } from "@/features/tasks/labels";
import { useMoveTask, usePatchTask } from "@/features/tasks/mutations";
import { fetchLatestTask, storeTask } from "@/features/tasks/queries";
import { parentActions } from "@/features/tasks/subtasks/subtask-model";
import { useTaskUndo } from "@/features/tasks/undo/use-task-undo";
import { taskStatusLabels } from "@/shared/display/task-status";
import { needsReview, taskPrimaryAction } from "@/features/tasks/primary-action-model";
import { markerUntil, readsTaskSnooze } from "@/features/tasks/snooze/snooze-marker-model";
import { SnoozeMenuItems, useSnoozeDialog, useTaskSnooze } from "@/features/collaboration/snooze";
import { invalidateAfterTaskChange } from "@/shared/lib/task-cache";
import type { DetailAction } from "@/shared/detail/detail-actions";
import { useMountAfterFirstOpen } from "@/shared/overlays/use-overlay-param";
import { useActionErrorToast } from "@/shared/async/action-error-toast";

const DeleteTaskDialog = lazyWithRetry(
  () => import("@/features/tasks/components/delete-task-dialog"),
);
const ParentDialog = lazyWithRetry(() => import("@/features/tasks/subtasks/parent-dialog"));
const AssigneeEditor = lazyWithRetry(
  () => import("@/features/projects/components/project-task-assignee-editor"),
);
const preloadAssigneeEditor = () => void AssigneeEditor.preload();

function useMoveStatus(task: TaskDetail) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const showError = useActionErrorToast();
  const queryClient = useQueryClient();
  const { move: moveTask, isPending } = useMoveTask();
  const { offerMove } = useTaskUndo();
  const move = async (status: TaskStatus) => {
    if (isPending) return;
    const statusName = i18n._(taskStatusLabels[status]);
    try {
      const updated = await moveTask(task, { status });
      offerMove(t`Moved to ${statusName}`, task, updated);
    } catch (e) {
      showError(e, () => fetchLatestTask(queryClient, task.id));
    }
  };
  return { move, isPending };
}

export function useTaskPrimaryAvailability(task: TaskDetail) {
  const access = useTaskAccess(task);
  const decidable = useCanDecideTask(task);
  const canAssign = access.canManage && !isClosedStatus(task.status) && !task.assignee;
  const isAssignee = useIsTaskAssignee(task);
  const canSubmit = task.permissions?.can_submit === true && isAssignee;
  const moveTargets = task.permissions?.move_targets ?? [];
  const canFinish = moveTargets.includes("done");
  const primary = taskPrimaryAction({
    status: task.status,
    decidable,
    needsReview: needsReview(task),
    canAssign,
    canSubmit,
    canFinish,
    isAssignee,
  });
  return { primary, any: primary !== null };
}

function AssignTaskButton({ task }: { task: TaskDetail }) {
  const { t } = useLingui();
  const [editing, setEditing] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const editor = editing ? (
    <Suspense fallback={null}>
      <AssigneeEditor
        task={task}
        anchor={buttonRef}
        onDone={() => {
          setEditing(false);
          requestAnimationFrame(() => buttonRef.current?.focus());
        }}
      />
    </Suspense>
  ) : null;
  return (
    <>
      {editor}
      <Button
        ref={buttonRef}
        type="button"
        className={compactActionClass}
        aria-keyshortcuts="E"
        onPointerEnter={preloadAssigneeEditor}
        onFocus={preloadAssigneeEditor}
        onClick={() => setEditing(true)}
        data-task-assign=""
      >
        <UserPlusIcon aria-hidden="true" data-icon="inline-start" />
        {t`Assign task`}
        <PrimaryShortcutKey />
      </Button>
    </>
  );
}

export function TaskPrimaryActions({ task }: { task: TaskDetail }) {
  const { t } = useLingui();
  const { move, isPending } = useMoveStatus(task);
  const { primary } = useTaskPrimaryAvailability(task);
  if (primary === null) return null;
  return (
    <span className="contents" data-task-primary="">
      {primary === "assign" ? <AssignTaskButton task={task} /> : null}
      {primary === "submit" ? <TaskReviewAction task={task} /> : null}
      {primary === "done" ? (
        <Button
          type="button"
          className={compactActionClass}
          aria-disabled={isPending || undefined}
          aria-keyshortcuts="E"
          onClick={() => void move("done")}
        >
          <CircleCheckIcon aria-hidden="true" data-icon="inline-start" />
          {t`Mark done`}
          <PrimaryShortcutKey />
        </Button>
      ) : null}
    </span>
  );
}

export function pressTaskPrimaryAction() {
  document.querySelector<HTMLButtonElement>("[data-task-primary] button")?.click();
}

export function useTaskOverflow(task: TaskDetail): {
  actions: DetailAction[];
  dialogs: React.ReactNode;
} {
  const { t } = useLingui();
  const access = useTaskAccess(task);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteMounted, setDeleteMounted] = useState(false);
  const saveDirectly = useDirectSave(task.id);
  const archive = useArchiveTask(task);
  const removeParent = useRemoveParent(task);
  const [parentOpen, setParentOpen] = useState(false);
  const parentMounted = useMountAfterFirstOpen(parentOpen);
  const pinAction = usePinDetailAction({
    itemType: "task",
    itemId: task.id,
    divisionId: task.division_id,
    parentTaskId: task.parent_task_id,
  });
  const snoozeAction = useSnoozeDetailAction(task);
  const activity = useRecordActivity();
  const actions: DetailAction[] = [];
  if (pinAction) actions.push(pinAction);
  if (snoozeAction.action) actions.push(snoozeAction.action);
  actions.push({
    id: "activity",
    label: t`Open activity`,
    icon: HistoryIcon,
    onSelect: activity.open,
  });
  if (canToggleReviewRequired(task)) {
    actions.push({
      id: "review-required",
      label: t`Requires review`,
      icon: ClipboardCheckIcon,
      checked: task.review_required,
      onSelect: () => void saveDirectly(task, { review_required: !task.review_required }),
    });
  }
  for (const action of parentActions(task)) {
    if (action === "remove") {
      actions.push({
        id: "parent-remove",
        label: t`Remove from parent`,
        icon: UnlinkIcon,
        onSelect: () => void removeParent(),
      });
    } else {
      actions.push({
        id: "parent-set",
        label: t`Make sub-task`,
        icon: ListTreeIcon,
        onSelect: () => setParentOpen(true),
      });
    }
  }
  if (canArchive(task)) {
    actions.push({
      id: "archive",
      last: true,
      label: t`Archive task`,
      icon: ArchiveIcon,
      onSelect: () => void archive(),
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
      {snoozeAction.dialog}
      {deleteMounted ? (
        <DeleteTaskDialog task={task} open={deleteOpen} onOpenChange={setDeleteOpen} />
      ) : null}
      {parentMounted ? (
        <ParentDialog task={task} open={parentOpen} onClose={() => setParentOpen(false)} />
      ) : null}
    </Suspense>
  );
  return { actions, dialogs };
}

function useSnoozeDetailAction(task: TaskDetail): {
  action: DetailAction | null;
  dialog: React.ReactNode;
} {
  const { t } = useLingui();
  const activeDivisionId = useActiveDivisionId();
  const readable = readsTaskSnooze(task.division_id, activeDivisionId);
  const query = useTaskSnooze(task.id, readable);
  const dialog = useSnoozeDialog();
  if (!readable) return { action: null, dialog: null };
  return {
    action: {
      id: "snooze",
      label: markerUntil(query.data) ? t`Change snooze time` : t`Snooze task`,
      icon: AlarmClockIcon,
      submenu: <SnoozeMenuItems taskId={task.id} onPickDate={dialog.pickDate} />,
    },
    dialog: dialog.node,
  };
}

function useRemoveParent(task: TaskDetail) {
  const { t } = useLingui();
  const queryClient = useQueryClient();
  const showError = useActionErrorToast();
  const { patch, isPending } = usePatchTask();
  const offerUndo = useOfferPatchUndo();
  return async () => {
    if (isPending) return;
    const removedText = t`Removed from parent`;
    try {
      const updated = await patch(task, { parent_task_id: null });
      const parentId = task.parent_task_id;
      offerUndo({
        title: removedText,
        task: updated,
        changes: updated.permissions?.can_set_parent === true ? { parent_task_id: parentId } : null,
      });
    } catch (e) {
      showError(e, () => fetchLatestTask(queryClient, task.id));
    }
  };
}

function useArchiveTask(task: TaskDetail) {
  const { t } = useLingui();
  const queryClient = useQueryClient();
  const showError = useActionErrorToast();
  const refreshLists = () => queryClient.invalidateQueries({ queryKey: getListTasksQueryKey() });
  const restore = async () => {
    try {
      const updated = await unarchiveTask(task.id, { "Idempotency-Key": createIdempotencyKey() });
      storeTask(queryClient, updated);
      toast.add({ type: "success", title: t`Restored` });
    } catch (e) {
      showError(e, () => fetchLatestTask(queryClient, task.id));
    } finally {
      void refreshLists();
    }
  };
  return async () => {
    const archivedText = t`Archived`;
    const undoText = t`Undo`;
    try {
      const updated = await archiveTask(task.id, { "Idempotency-Key": createIdempotencyKey() });
      storeTask(queryClient, updated);
      void invalidateAfterTaskChange(queryClient, updated);
      toast.add({
        type: "success",
        title: archivedText,
        ...(updated.permissions?.can_archive === true
          ? {
              timeout: 8000,
              actionProps: { children: undoText, onClick: () => void restore() },
            }
          : {}),
      });
    } catch (e) {
      showError(e, () => fetchLatestTask(queryClient, task.id));
    }
  };
}

export function useStartWorkWithTimer(task: TaskDetail) {
  const { t } = useLingui();
  const showError = useActionErrorToast();
  const queryClient = useQueryClient();
  const { move } = useMoveTask();
  const { offerMove } = useTaskUndo();
  const canStart = task.permissions?.move_targets.includes("in_progress") === true;
  if (!canStart || task.status !== "todo") return undefined;
  return async (): Promise<string | null> => {
    try {
      const updated = await move(task, { status: "in_progress" });
      const startedText = t`Timer started · Status: In progress`;
      return offerMove(startedText, task, updated) ? null : startedText;
    } catch (e) {
      showError(e, () => fetchLatestTask(queryClient, task.id));
      return null;
    }
  };
}
