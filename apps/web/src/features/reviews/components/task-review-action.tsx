import { Trans } from "@lingui/react/macro";
import { SendIcon } from "lucide-react";
import { Suspense, useState } from "react";

import { lazyWithRetry } from "@/shared/lib/lazy";
import type { TaskDetail } from "@/api/generated/model/taskDetail";
import { useSession } from "@/app/session";
import { Button } from "@/components/ui/button";

const SubmitReviewDialog = lazyWithRetry(
  () => import("@/features/reviews/components/submit-review-dialog"),
);

export function useIsTaskAssignee(task: Pick<TaskDetail, "assignees">): boolean {
  const { me } = useSession();
  return me !== null && task.assignees.some((a) => a.id === me.user.id);
}

export const compactActionClass =
  "min-w-min shrink pointer-coarse:h-11 max-sm:pointer-coarse:px-2.5 max-sm:has-data-[icon=inline-start]:px-2.5 max-sm:leading-4 max-sm:whitespace-normal max-sm:[&_svg]:hidden";

export function TaskReviewAction({ task }: { task: TaskDetail }) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  if (task.permissions?.can_submit !== true) return null;
  const resubmit = task.revision_requested;
  return (
    <>
      <Button
        type="button"
        className={compactActionClass}
        onClick={() => {
          setMounted(true);
          setOpen(true);
        }}
      >
        <SendIcon aria-hidden="true" data-icon="inline-start" />
        <span>
          {resubmit ? (
            <Trans>
              Resubmit<span className="max-sm:sr-only"> for review</span>
            </Trans>
          ) : (
            <Trans>
              Submit<span className="max-sm:sr-only"> for review</span>
            </Trans>
          )}
        </span>
      </Button>
      {mounted ? (
        <Suspense fallback={null}>
          <SubmitReviewDialog task={task} open={open} onOpenChange={setOpen} />
        </Suspense>
      ) : null}
    </>
  );
}
