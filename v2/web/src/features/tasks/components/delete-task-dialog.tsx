// Lazy chunk: delete confirmation (UX §6.4). The contract has no restore endpoint, so there is no
// "Undo" toast; a confirmation that names the task is used instead.
import { useLingui } from "@lingui/react/macro";
import { useNavigate } from "@tanstack/react-router";

import type { TaskDetail } from "@/api/generated/model/taskDetail";
import { toast } from "@/components/ui/toast-manager";
import { useDeleteTask } from "@/features/tasks/mutations";
import { FormErrorAlert } from "@/shared/forms/form-error-alert";
import { ConfirmDialog } from "@/shared/overlays/confirm-dialog";

export default function DeleteTaskDialog({
  task,
  open,
  onOpenChange,
}: {
  task: TaskDetail;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useLingui();
  const navigate = useNavigate();
  const { remove, isPending, error, reset } = useDeleteTask();
  const title = task.title;
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) reset();
        onOpenChange(next);
      }}
      title={t`Delete task “${title}”?`}
      description={t`This can’t be undone.`}
      confirmLabel={t`Delete task`}
      destructive
      pending={isPending}
      onConfirm={() => {
        remove(task)
          .then(() => {
            onOpenChange(false);
            // The task is gone from the page we land on, so the toast names it (W-27, F-r4-066).
            toast.add({ type: "success", title: t`Task “${title}” deleted` });
            // Back to where the task lived: its project or objective, else My work.
            const { project_id: projectId, objective_id: objectiveId } = task.context;
            if (projectId) {
              void navigate({ to: "/projects/$projectId", params: { projectId }, replace: true });
            } else if (objectiveId) {
              void navigate({
                to: "/objectives/$objectiveId",
                params: { objectiveId },
                replace: true,
              });
            } else {
              void navigate({ to: "/my-work", search: { due: "today" }, replace: true });
            }
          })
          .catch(() => {
            // Shown below via `error` (409 task_in_review, 403, 412, ...).
          });
      }}
    >
      {error ? <FormErrorAlert error={error} /> : null}
    </ConfirmDialog>
  );
}
