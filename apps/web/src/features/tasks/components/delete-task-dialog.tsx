import { useLingui } from "@lingui/react/macro";
import { useNavigate } from "@tanstack/react-router";

import type { TaskDetail } from "@/api/generated/model/taskDetail";
import { toast } from "@/components/ui/toast-manager";
import { useOpenedFromBack } from "@/features/tasks/opened-from";
import { useDeleteTask } from "@/features/tasks/mutations";
import { FormErrorAlert } from "@/shared/forms/form-error-alert";
import { ConfirmDialog } from "@/shared/overlays/confirm-dialog";

const leaveFailureToDialogErrorAlert = () => {};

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
  const openedFrom = useOpenedFromBack();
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
      description={t`Can’t be undone`}
      confirmLabel={t`Delete task`}
      destructive
      pending={isPending}
      onConfirm={() => {
        remove(task)
          .then(() => {
            onOpenChange(false);
            toast.add({ type: "success", title: t`Task “${title}” deleted` });
            const { project_id: projectId, objective_id: objectiveId } = task.context;
            if (openedFrom) {
              void navigate({ ...openedFrom.link, replace: true });
            } else if (projectId) {
              void navigate({ to: "/projects/$projectId", params: { projectId }, replace: true });
            } else if (objectiveId) {
              void navigate({
                to: "/objectives/$objectiveId",
                params: { objectiveId },
                replace: true,
              });
            } else {
              void navigate({ to: "/tasks", replace: true });
            }
          })
          .catch(leaveFailureToDialogErrorAlert);
      }}
    >
      {error ? <FormErrorAlert error={error} /> : null}
    </ConfirmDialog>
  );
}
