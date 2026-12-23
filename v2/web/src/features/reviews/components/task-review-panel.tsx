import { useLingui } from "@lingui/react/macro";
import { RotateCcwIcon } from "lucide-react";

import type { Review } from "@/api/generated/model/review";
import type { TaskDetail } from "@/api/generated/model/taskDetail";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { hasRunningDetails, ReviewHistory } from "@/features/reviews/components/review-meta";
import { useDecidingReview } from "@/features/reviews/decision-context";
import { isSubmissionShownAbove, notDecidingReason } from "@/features/reviews/decision-model";
import { useSession } from "@/app/session";

export const TASK_REVIEWS_HEADING_ID = "task-reviews-heading";

export function TaskRevisionNotice({ task }: { task: TaskDetail }) {
  const { t } = useLingui();
  if (!task.revision_requested) return null;
  const latest = task.reviews.find((r) => r.status === "revision_requested");
  const reviewer = latest?.decided_by?.name;
  return (
    <Alert>
      <RotateCcwIcon aria-hidden="true" />
      <AlertTitle>{t`Revision requested`}</AlertTitle>
      <AlertDescription className="grid gap-1">
        {reviewer ? (
          <p className="[overflow-wrap:anywhere]">
            <span className="text-muted-foreground">{t`Reviewer`}</span>{" "}
            <span className="text-foreground">{reviewer}</span>
          </p>
        ) : null}
        <p className="[overflow-wrap:anywhere] whitespace-pre-line text-foreground">
          {latest?.decision_notes ?? t`No note`}
        </p>
      </AlertDescription>
    </Alert>
  );
}

export function TaskReviewPanel({ task }: { task: TaskDetail }) {
  const { t } = useLingui();
  const me = useSession().me;
  const isAssignee = me !== null && task.assignees.some((a) => a.id === me.user.id);
  const deciding = useDecidingReview(task);
  const viewer = me ? { id: me.user.id, reviewsTasks: me.permissions.review_tasks } : null;
  const reasonOf = (review: Review) => notDecidingReason(task, review, viewer);
  const running = task.reviews.find((review) => isSubmissionShownAbove(task, review)) ?? null;
  const reviews = task.reviews.filter(
    (review) =>
      review.id !== deciding?.id &&
      (review.id !== running?.id || hasRunningDetails(review, reasonOf(review))),
  );
  if (reviews.length === 0) return null;
  return (
    <section aria-labelledby={TASK_REVIEWS_HEADING_ID} className="grid gap-3">
      <h2
        id={TASK_REVIEWS_HEADING_ID}
        tabIndex={-1}
        className="font-heading text-lg font-semibold outline-none"
      >
        {t`Review history`}
      </h2>
      <ReviewHistory
        reviews={reviews}
        highlightRevision={isAssignee}
        numbered={task.reviews.length > 1}
        runningId={running?.id ?? null}
        notDecidingReasonOf={reasonOf}
      />
    </section>
  );
}
