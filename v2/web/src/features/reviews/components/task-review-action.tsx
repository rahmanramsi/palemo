import { useLingui } from "@lingui/react/macro";
import { SendIcon } from "lucide-react";
import { Suspense, useState, type ReactNode } from "react";

import { lazyWithRetry } from "@/shared/lib/lazy";
import type { TaskDetail } from "@/api/generated/model/taskDetail";
import { useSession } from "@/app/session";
import { Button } from "@/components/ui/button";
import type { DetailAction } from "@/shared/detail/detail-actions";

const SubmitReviewDialog = lazyWithRetry(
  () => import("@/features/reviews/components/submit-review-dialog"),
);

export function useIsTaskAssignee(task: Pick<TaskDetail, "assignees">): boolean {
  const { me } = useSession();
  return me !== null && task.assignees.some((a) => a.id === me.user.id);
}

function useSubmitDialog(task: TaskDetail) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const show = () => {
    setMounted(true);
    setOpen(true);
  };
  const dialog = mounted ? (
    <Suspense fallback={null}>
      <SubmitReviewDialog task={task} open={open} onOpenChange={setOpen} />
    </Suspense>
  ) : null;
  return { show, dialog };
}

export function TaskReviewAction({ task }: { task: TaskDetail }) {
  const { t } = useLingui();
  const { show, dialog } = useSubmitDialog(task);
  if (task.permissions?.can_submit !== true) return null;
  const resubmit = task.status === "revision";
  return (
    <>
      <Button type="button" className="w-fit pointer-coarse:h-11 max-md:w-full" onClick={show}>
        <SendIcon aria-hidden="true" data-icon="inline-start" />
        {resubmit ? t`Resubmit for review` : t`Submit for review`}
      </Button>
      {dialog}
    </>
  );
}

export function useSubmitOnBehalfAction(task: TaskDetail): {
  action: DetailAction | null;
  dialog: ReactNode;
} {
  const { t } = useLingui();
  const isAssignee = useIsTaskAssignee(task);
  const { show, dialog } = useSubmitDialog(task);
  if (task.permissions?.can_submit !== true || isAssignee) return { action: null, dialog: null };
  const name = task.assignee?.name;
  const resubmit = task.status === "revision";
  const label = name
    ? resubmit
      ? t`Resubmit for review on behalf of ${name}`
      : t`Submit for review on behalf of ${name}`
    : resubmit
      ? t`Resubmit for review on behalf of the PIC`
      : t`Submit for review on behalf of the PIC`;
  return { action: { id: "submit-on-behalf", label, icon: SendIcon, onSelect: show }, dialog };
}
