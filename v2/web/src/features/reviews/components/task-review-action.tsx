// "Submit for review" in the task's status card (J-S5): POST /tasks/{task_id}/submit. Shown only
// when `permissions.can_submit` is true (contract: allowed caller, task has an assignee, status
// todo/in_progress/revision, project open). The flag is still optional in the contract: a response
// without it hides the action (fail closed). Display only: the API decides (403/409/422 in the dialog).
import { useLingui } from "@lingui/react/macro";
import { SendIcon } from "lucide-react";
import { Suspense, useState } from "react";

import { lazyWithRetry } from "@/shared/lib/lazy";
import type { TaskDetail } from "@/api/generated/model/taskDetail";
import { useSession } from "@/app/session";
import { Button } from "@/components/ui/button";

const SubmitReviewDialog = lazyWithRetry(
  () => import("@/features/reviews/components/submit-review-dialog"),
);

export function TaskReviewAction({ task }: { task: TaskDetail }) {
  const { t } = useLingui();
  const { me } = useSession();
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);

  const isAssignee = me !== null && task.assignee_id === me.user.id;
  const assigneeName = task.assignee?.name;
  if (task.permissions?.can_submit !== true) return null;

  const resubmit = task.status === "revision";
  return (
    <div className="grid gap-1">
      <Button
        type="button"
        // The task header's one primary business action (D-1, UX §18.9).
        className="w-fit pointer-coarse:h-11"
        onClick={() => {
          setMounted(true);
          setOpen(true);
        }}
      >
        <SendIcon aria-hidden="true" data-icon="inline-start" />
        {resubmit ? t`Resubmit for review` : t`Submit for review`}
      </Button>
      {!isAssignee ? (
        <p className="text-xs [overflow-wrap:anywhere] text-muted-foreground">
          {assigneeName ? t`On behalf of ${assigneeName}` : t`On behalf of the assignee`}
        </p>
      ) : null}
      {mounted ? (
        <Suspense fallback={null}>
          <SubmitReviewDialog task={task} open={open} onOpenChange={setOpen} />
        </Suspense>
      ) : null}
    </div>
  );
}
