import { useLingui } from "@lingui/react/macro";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { ifMatch } from "@/api/client";
import { updateTask } from "@/api/generated/endpoints/tasks/tasks";
import type { Task } from "@/api/generated/model/task";
import type { TaskDetail } from "@/api/generated/model/taskDetail";
import type { UserSummary } from "@/api/generated/model/userSummary";
import { showsOpenTaskCounts } from "@/app/realtime/signals";
import { toast } from "@/components/ui/toast-manager";
import { replacedPics } from "@/features/dashboard/workload-load";
import { storeTask } from "@/features/tasks/queries";
import { TASK_UNDO_MS } from "@/features/tasks/undo/task-undo-model";
import { useActionErrorToast } from "@/shared/async/action-error-toast";
import { orderedPics } from "@/shared/display/pic-avatars";
import { invalidateAfterTaskChange } from "@/shared/lib/task-cache";

export function useMoveTaskToPerson() {
  const { t } = useLingui();
  const queryClient = useQueryClient();
  const showError = useActionErrorToast();

  const refresh = (task: Pick<TaskDetail, "kpi_id" | "project_id" | "context">) =>
    Promise.all([
      invalidateAfterTaskChange(queryClient, task),
      queryClient.invalidateQueries({
        predicate: ({ queryKey }) => showsOpenTaskCounts(queryKey),
      }),
    ]);

  const save = async (task: Pick<Task, "id" | "version">, assigneeIds: string[]) => {
    const saved = await updateTask(
      task.id,
      { assignee_ids: assigneeIds },
      { "If-Match": ifMatch(task.version) },
    );
    storeTask(queryClient, saved);
    return saved;
  };

  const mutation = useMutation({
    mutationFn: ({ task, from, to }: { task: Task; from: string; to: UserSummary }) =>
      save(task, replacedPics(task.assignees, from, to.id)),
  });

  const move = async (task: Task, from: string, to: UserSummary): Promise<boolean> => {
    try {
      const moved = await mutation.mutateAsync({ task, from, to });
      const undo = async () => {
        try {
          await save(
            moved,
            orderedPics(task.assignees).map((p) => p.id),
          );
        } catch (error) {
          showError(error, () => refresh(task));
          return;
        }
        await refresh(task);
      };
      const { key } = task;
      const { name } = to;
      toast.add({
        type: "success",
        title: t`${key} moved to ${name}`,
        timeout: TASK_UNDO_MS,
        actionProps: { children: t`Undo`, onClick: () => void undo() },
      });
      await refresh(moved);
      return true;
    } catch (error) {
      showError(error, () => refresh(task));
      return false;
    }
  };

  return { move, movingId: mutation.isPending ? mutation.variables.task.id : null };
}
