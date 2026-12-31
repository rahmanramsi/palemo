import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate, useRouter } from "@tanstack/react-router";
import { useRef } from "react";

import { createIdempotencyKey, ifMatch, isApiError } from "@/api/client";
import { getListMyPinsQueryKey } from "@/api/generated/endpoints/me/me";
import { deleteTask, restoreTask } from "@/api/generated/endpoints/tasks/tasks";
import type { TaskDetail } from "@/api/generated/model/taskDetail";
import { problemMessage } from "@/api/problem-messages";
import { toast } from "@/components/ui/toast-manager";
import { removeFromTaskLists } from "@/features/tasks/board/board-cache";
import { forgetCard } from "@/features/tasks/board/board-memory";
import { settlePendingText } from "@/features/tasks/description/pending-text";
import { invalidateSubtasksOf, whileTaskSaving } from "@/features/tasks/mutations";
import type { TaskBack } from "@/features/tasks/opened-from";
import { fetchLatestTask, storeTask, taskQueryKey } from "@/features/tasks/queries";
import {
  TASK_DELETE_UNDO_MS,
  isAlreadyRestored,
  leavePage,
  lostParentOf,
  mayRestoreAgain,
} from "@/features/tasks/undo/task-delete-model";
import { TaskToastText, type NamedTask } from "@/features/tasks/undo/task-toast-text";
import { closeUndoToasts } from "@/features/tasks/undo/undo-toasts";
import { useActionErrorToast } from "@/shared/async/action-error-toast";
import { invalidateAfterTaskChange } from "@/shared/lib/task-cache";

const taskGoneFromPage = () => undefined;

function useRestoreDeletedTask() {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const queryClient = useQueryClient();

  const settle = (restored: TaskDetail) => {
    storeTask(queryClient, restored);
    void Promise.all([
      invalidateAfterTaskChange(queryClient, restored),
      invalidateSubtasksOf(queryClient, restored.id),
      queryClient.invalidateQueries({ queryKey: getListMyPinsQueryKey() }),
    ]);
  };

  const refusal = (error: unknown): string => {
    switch (lostParentOf(error)) {
      case "task":
        return t`Parent task deleted`;
      case "project":
        return t`Project deleted`;
      case "kpi":
        return t`KPI deleted`;
      case null:
        return i18n._(problemMessage(error));
    }
  };

  const restore = async (task: NamedTask, key: string): Promise<void> => {
    const send = async () => settle(await restoreTask(task.id, { "Idempotency-Key": key }));
    try {
      await whileTaskSaving(queryClient, task.id, send, "always");
    } catch (error) {
      if (isAlreadyRestored(error)) {
        await fetchLatestTask(queryClient, task.id).then(settle, taskGoneFromPage);
        return;
      }
      toast.add({
        type: "error",
        title: t`Task not restored`,
        description: <TaskToastText task={task} reason={refusal(error)} />,
        timeout: TASK_DELETE_UNDO_MS,
        ...(mayRestoreAgain(error)
          ? {
              actionProps: {
                children: t`Try again`,
                onClick: () => void restore(task, key),
              },
            }
          : {}),
      });
    }
  };
  return restore;
}

export function useDeleteTask(back: TaskBack | undefined) {
  const { t } = useLingui();
  const queryClient = useQueryClient();
  const router = useRouter();
  const navigate = useNavigate();
  const showError = useActionErrorToast();
  const restore = useRestoreDeletedTask();
  const running = useRef(false);

  const leave = (taskId: string, pathname: string) => {
    leavePage(router, pathname, {
      fallback: () => void navigate({ ...(back?.link ?? { to: "/tasks" }), replace: true }),
      onLeft: () =>
        queryClient.removeQueries({
          queryKey: taskQueryKey(taskId),
          exact: true,
          type: "inactive",
        }),
    });
  };

  return async (task: TaskDetail): Promise<void> => {
    if (running.current) return;
    running.current = true;
    const { pathname } = router.state.location;
    try {
      const version = await settlePendingText(task.id, task.version);
      const send = () => deleteTask(task.id, { "If-Match": ifMatch(version) });
      await whileTaskSaving(queryClient, task.id, send, "always");
    } catch (error) {
      const latest = () => fetchLatestTask(queryClient, task.id).catch(taskGoneFromPage);
      if (isApiError(error) && error.status === 404) void latest();
      showError(error, latest);
      return;
    } finally {
      running.current = false;
    }
    closeUndoToasts(task.id);
    removeFromTaskLists(queryClient, task.id);
    forgetCard(task.id);
    void invalidateAfterTaskChange(queryClient, task);
    void invalidateSubtasksOf(queryClient, task.id);
    const key = createIdempotencyKey();
    toast.add({
      type: "success",
      title: t`Task deleted`,
      description: <TaskToastText task={task} />,
      timeout: TASK_DELETE_UNDO_MS,
      actionProps: { children: t`Undo`, onClick: () => void restore(task, key) },
    });
    leave(task.id, pathname);
  };
}
