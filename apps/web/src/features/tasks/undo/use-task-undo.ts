import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";

import { createIdempotencyKey, ifMatch } from "@/api/client";
import { moveTask, updateTask } from "@/api/generated/endpoints/tasks/tasks";
import type { TaskDetail } from "@/api/generated/model/taskDetail";
import type { TaskUpdate } from "@/api/generated/model/taskUpdate";
import { useSession } from "@/app/session";
import { toast, type ToastSecondaryAction } from "@/components/ui/toast-manager";
import type { Placement } from "@/features/tasks/board/board-model";
import {
  invalidateAfterContextChange,
  whileTaskSaving,
  type TaskChanges,
} from "@/features/tasks/mutations";
import { fetchLatestTask, storeTask } from "@/features/tasks/queries";
import {
  TASK_UNDO_MS,
  canUndoMove,
  canUndoPatch,
  undoMoveBody,
  undoPatchBody,
  undoPatchKind,
  undoesOwnMoveToDone,
  type TaskPlace,
  type TaskValues,
} from "@/features/tasks/undo/task-undo-model";
import { rememberUndoToast } from "@/features/tasks/undo/undo-toasts";
import { useActionErrorToast } from "@/shared/async/action-error-toast";
import { invalidateAfterTaskChange } from "@/shared/lib/task-cache";

export function useTaskUndo() {
  const { t } = useLingui();
  const queryClient = useQueryClient();
  const showError = useActionErrorToast();
  const { me } = useSession();

  const settle = async (changed: TaskDetail, restored: TaskDetail) => {
    storeTask(queryClient, restored);
    void Promise.all([
      invalidateAfterTaskChange(queryClient, restored),
      invalidateAfterTaskChange(queryClient, changed),
      invalidateAfterContextChange(queryClient, changed, restored),
    ]);
  };

  const offer = (
    title: string,
    taskId: string,
    undo: (() => Promise<unknown>) | null,
    secondaryAction?: ToastSecondaryAction,
  ) => {
    const reload = () => fetchLatestTask(queryClient, taskId);
    const toastId = toast.add({
      type: "success",
      title,
      ...(undo
        ? {
            timeout: TASK_UNDO_MS,
            actionProps: {
              children: t`Undo`,
              onClick: () =>
                void whileTaskSaving(queryClient, taskId, undo).catch((e: unknown) =>
                  showError(e, reload),
                ),
            },
          }
        : {}),
      ...(secondaryAction ? { data: { secondaryAction } } : {}),
    });
    rememberUndoToast(taskId, toastId);
  };

  const offerMove = (
    title: string,
    before: TaskPlace,
    changed: TaskDetail,
    placement?: Placement,
    secondaryAction?: ToastSecondaryAction,
  ): boolean => {
    const body = undoMoveBody(before, changed, placement);
    if (!body) return false;
    const undo = undoesOwnMoveToDone(before, changed) ? { ...body, undo_move: true } : body;
    offer(
      title,
      changed.id,
      canUndoMove(before, changed)
        ? async () => {
            const restored = await moveTask(changed.id, undo, {
              "Idempotency-Key": createIdempotencyKey(),
              "If-Match": ifMatch(changed.version),
            });
            await settle(changed, restored);
          }
        : null,
      secondaryAction,
    );
    return true;
  };

  const patchTitles = {
    pic: t`PIC changed`,
    reviewer: t`Reviewer changed`,
    priority: t`Priority changed`,
    project: t`Project changed`,
    kpi: t`KPI changed`,
    start_date: t`Start date changed`,
    due_date: t`Due date changed`,
  };

  const offerPatch = (before: TaskValues, changed: TaskDetail, changes: TaskChanges): boolean => {
    const body = undoPatchBody(before, changed, changes);
    const kind = body ? undoPatchKind(body, changed) : null;
    if (!body || !kind) return false;
    offer(
      patchTitles[kind],
      changed.id,
      canUndoPatch(body, changed, me?.user.id)
        ? async () => {
            const restored = await updateTask(changed.id, body as TaskUpdate, {
              "If-Match": ifMatch(changed.version),
            });
            await settle(changed, restored);
          }
        : null,
    );
    return true;
  };

  return { offerMove, offerPatch };
}
