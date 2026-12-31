import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";

import { createIdempotencyKey, ifMatch } from "@/api/client";
import {
  createTask,
  getListTasksQueryKey,
  moveTask,
  updateTask,
} from "@/api/generated/endpoints/tasks/tasks";
import type { Task } from "@/api/generated/model/task";
import type { TaskCreate } from "@/api/generated/model/taskCreate";
import type { TaskDetail } from "@/api/generated/model/taskDetail";
import type { TaskUpdate } from "@/api/generated/model/taskUpdate";
import { toast } from "@/components/ui/toast-manager";
import { openReviewNote } from "@/features/tasks/board/review-note-store";
import {
  addToCalendar,
  cancelCalendarLoads,
  detailAsTask,
  showOnCalendars,
  type CalendarScope,
} from "@/features/tasks/calendar/calendar-cache";
import { settlePendingText } from "@/features/tasks/description/pending-text";
import { taskFieldAccess } from "@/features/tasks/edit-model";
import { whileTaskSaving } from "@/features/tasks/mutations";
import { needsReview, taskPrimaryAction } from "@/features/tasks/primary-action-model";
import { storeTask } from "@/features/tasks/queries";
import { useDivisionQuickAdd } from "@/features/tasks/quick-add";
import { submittedReviewId, TASK_UNDO_MS } from "@/features/tasks/undo/task-undo-model";
import { rememberUndoToast } from "@/features/tasks/undo/undo-toasts";
import { useTaskUndo } from "@/features/tasks/undo/use-task-undo";
import { showErrorToast, useActionErrorToast } from "@/shared/async/action-error-toast";
import { taskStatusLabels } from "@/shared/display/task-status";
import { useIdempotentAction } from "@/shared/forms/use-idempotency-key";
import { useFormat } from "@/shared/lib/format";
import { invalidateAfterTaskChange } from "@/shared/lib/task-cache";

export type FinishAction = "submit" | "done";
type Dates = Pick<Task, "start_date" | "due_date">;

export const canMoveDates = (task: Task): boolean => taskFieldAccess(task).fields;

export function finishActionOf(task: Task, viewerId: string | undefined): FinishAction | null {
  if (!canMoveDates(task)) return null;
  const action = taskPrimaryAction({
    status: task.status,
    decidable: false,
    needsReview: needsReview({ ...task, reviews: [] }),
    canAssign: false,
    canSubmit: task.permissions?.can_submit === true,
    canFinish: task.permissions?.move_targets.includes("done") === true,
    isAssignee: task.assignees.some((person) => person.id === viewerId),
  });
  return action === "assign" ? null : action;
}

export function changedDates(before: Dates, after: Dates): Partial<Dates> | null {
  const changes: Partial<Dates> = {};
  if (before.start_date !== after.start_date) changes.start_date = after.start_date;
  if (before.due_date !== after.due_date) changes.due_date = after.due_date;
  return Object.keys(changes).length > 0 ? changes : null;
}

export function useCalendarChanges(scope: CalendarScope) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const format = useFormat();
  const queryClient = useQueryClient();
  const showError = useActionErrorToast();
  const { offerMove } = useTaskUndo();
  const createBase = useDivisionQuickAdd(scope.divisionId);
  const [busy, setBusy] = useState<readonly string[]>([]);
  const saving = useRef(new Set<string>());

  const show = (task: Task) => showOnCalendars(queryClient, task);
  const reload = () => queryClient.invalidateQueries({ queryKey: getListTasksQueryKey() });

  const whileBusy = async (
    task: Task,
    shown: Task,
    save: () => Promise<TaskDetail>,
  ): Promise<void> => {
    if (saving.current.has(task.id)) return;
    saving.current.add(task.id);
    setBusy([...saving.current]);
    const cancelled = cancelCalendarLoads(queryClient);
    show(shown);
    try {
      await cancelled;
      const updated = await save();
      storeTask(queryClient, updated);
      show(detailAsTask(updated, task));
      void invalidateAfterTaskChange(queryClient, updated);
    } catch (e) {
      show(task);
      showError(e, reload);
      void reload();
    }
    saving.current.delete(task.id);
    setBusy([...saving.current]);
  };

  const datesTitle = (changes: Partial<Dates>, after: Dates) => {
    if (!after.due_date) return t`No due date`;
    if (changes.start_date && changes.due_date) {
      const range = format.dateRange(changes.start_date, changes.due_date);
      return t`Dates ${range}`;
    }
    const date = format.date(after.due_date);
    return t`Due ${date}`;
  };

  const offerDatesUndo = (title: string, before: Task, updated: TaskDetail) => {
    const undo = async () => {
      const back = changedDates(updated, before) as TaskUpdate;
      const restored = await updateTask(updated.id, back, {
        "If-Match": ifMatch(updated.version),
      });
      storeTask(queryClient, restored);
      show(detailAsTask(restored, before));
      void invalidateAfterTaskChange(queryClient, restored);
    };
    const toastId = toast.add({
      type: "success",
      title,
      ...(updated.permissions?.can_edit === true
        ? {
            timeout: TASK_UNDO_MS,
            actionProps: {
              children: t`Undo`,
              onClick: () =>
                void whileTaskSaving(queryClient, updated.id, undo).catch((e: unknown) =>
                  showError(e, reload),
                ),
            },
          }
        : {}),
    });
    rememberUndoToast(updated.id, toastId);
  };

  const changeDates = (task: Task, dates: Dates): boolean => {
    const changes = changedDates(task, dates);
    if (!changes || !canMoveDates(task) || saving.current.has(task.id)) return false;
    void whileBusy(task, { ...task, ...changes }, async () => {
      const version = await settlePendingText(task.id, task.version);
      const updated = await updateTask(task.id, changes as TaskUpdate, {
        "If-Match": ifMatch(version),
      });
      offerDatesUndo(datesTitle(changes, dates), task, updated);
      return updated;
    });
    return true;
  };

  const finish = (task: Task, action: FinishAction) => {
    const status = action === "submit" ? "review" : "done";
    void whileBusy(task, { ...task, status }, async () => {
      await settlePendingText(task.id, task.version);
      const updated = await moveTask(
        task.id,
        { status },
        { "Idempotency-Key": createIdempotencyKey() },
      );
      const reviewId = submittedReviewId(action === "submit", updated);
      const statusName = i18n._(taskStatusLabels[status]);
      const title = reviewId ? t`Submitted for review` : t`Moved to ${statusName}`;
      const note = reviewId
        ? {
            children: t`Add note`,
            onClick: () => openReviewNote({ taskId: task.id, title: task.title, reviewId }),
          }
        : undefined;
      offerMove(title, task, updated, undefined, note);
      return updated;
    });
  };

  const save = useIdempotentAction((body: TaskCreate, key) =>
    createTask(body, { "Idempotency-Key": key }),
  );
  const create = async (title: string, date: string): Promise<Task | null> => {
    if (!createBase) return null;
    try {
      const detail = await save({ ...createBase, title, due_date: date });
      storeTask(queryClient, detail);
      const task = detailAsTask(detail, { parent: null });
      addToCalendar(queryClient, scope, task);
      void invalidateAfterTaskChange(queryClient, detail);
      return task;
    } catch (e) {
      showErrorToast(i18n, e);
      return null;
    }
  };

  return {
    busy,
    changeDates,
    finish,
    create,
    canCreate: createBase !== null,
  };
}
