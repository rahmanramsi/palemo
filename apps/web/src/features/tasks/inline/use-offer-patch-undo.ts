import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";

import { ifMatch } from "@/api/client";
import { updateTask } from "@/api/generated/endpoints/tasks/tasks";
import type { TaskDetail } from "@/api/generated/model/taskDetail";
import type { TaskUpdate } from "@/api/generated/model/taskUpdate";
import { toast } from "@/components/ui/toast-manager";
import { whileTaskSaving, type TaskChanges } from "@/features/tasks/mutations";
import { fetchLatestTask, storeTask } from "@/features/tasks/queries";
import { TASK_UNDO_MS } from "@/features/tasks/undo/task-undo-model";
import { rememberUndoToast } from "@/features/tasks/undo/undo-toasts";
import { useActionErrorToast } from "@/shared/async/action-error-toast";
import { invalidateAfterTaskChange } from "@/shared/lib/task-cache";

export function useOfferPatchUndo() {
  const { t } = useLingui();
  const queryClient = useQueryClient();
  const showError = useActionErrorToast();
  return ({
    title,
    task,
    changes,
  }: {
    title: string;
    task: TaskDetail;
    changes: TaskChanges | null;
  }) => {
    const undo = async () => {
      const restored = await updateTask(task.id, changes as TaskUpdate, {
        "If-Match": ifMatch(task.version),
      });
      storeTask(queryClient, restored);
      void invalidateAfterTaskChange(queryClient, restored);
    };
    const toastId = toast.add({
      type: "success",
      title,
      ...(changes
        ? {
            timeout: TASK_UNDO_MS,
            actionProps: {
              children: t`Undo`,
              onClick: () =>
                void whileTaskSaving(queryClient, task.id, undo).catch((error: unknown) =>
                  showError(error, () => fetchLatestTask(queryClient, task.id)),
                ),
            },
          }
        : {}),
    });
    rememberUndoToast(task.id, toastId);
  };
}
