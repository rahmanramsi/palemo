// Review panel on the task detail (J-S5, J-S6): append-only review history, newest first, who can
// review a pending submission, and the latest revision reason shown above the content when the
// task needs revision (UX §7.2). Rendered by the tasks feature through the public index.
import { useLingui } from "@lingui/react/macro";
import { RotateCcwIcon } from "lucide-react";

import type { TaskDetail } from "@/api/generated/model/taskDetail";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { ReviewHistory } from "@/features/reviews/components/review-meta";
import { useSession } from "@/app/session";

/** id of the history heading; focused after "Submit for review" succeeds. */
export const TASK_REVIEWS_HEADING_ID = "task-reviews-heading";

/** Latest revision reason, visible without scrolling while the task is in `revision`. */
export function TaskRevisionNotice({ task }: { task: TaskDetail }) {
  const { t } = useLingui();
  if (task.status !== "revision") return null;
  const latest = task.reviews.find((r) => r.status === "revision_requested");
  const reviewer = latest?.decided_by?.name;
  return (
    <Alert>
      <RotateCcwIcon aria-hidden="true" />
      {/* The review status term (W-15, F-r7-042): "Revision requested" + the reviewer as label +
          value, not a third wording. */}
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
  const isAssignee = me !== null && task.assignee_id === me.user.id;
  // No history yet: the section is hidden (no empty activity, D-13).
  if (task.reviews.length === 0) return null;
  return (
    <section aria-labelledby={TASK_REVIEWS_HEADING_ID} className="grid gap-3">
      <h2
        id={TASK_REVIEWS_HEADING_ID}
        tabIndex={-1}
        className="font-heading text-lg font-semibold outline-none"
      >
        {t`Review history`}
      </h2>
      <ReviewHistory reviews={task.reviews} highlightRevision={isAssignee} />
    </section>
  );
}
