// One review on the shared DetailPage (J-V2, UX §18.9): GET /reviews/{id} (+ GET /tasks/{id} for
// description, checklist and history when readable). Header: task title, review status,
// submission; main: the submitted work and the notes for the decision; aside: decision/waiting card
// and review history; a sticky decision bar at the bottom while the user may decide (D-11). A page
// (not an overlay) so a review is linkable and Back keeps the queue filters. 404/403/malformed id →
// "Review not available".
import { useLingui } from "@lingui/react/macro";
import { getRouteApi } from "@tanstack/react-router";
import { useState } from "react";

import type { ReviewQueueItem } from "@/api/generated/model/reviewQueueItem";
import type { TaskDetail } from "@/api/generated/model/taskDetail";
import { DecisionAnnouncement } from "@/features/reviews/components/decision-announcement";
import {
  canDecideReview,
  createDecisionBridge,
  ReviewDecisionBar,
  ReviewDecisionSection,
  ReviewStatusCard,
} from "@/features/reviews/components/review-decision-area";
import { ReviewHistory, ReviewStatusBadge } from "@/features/reviews/components/review-meta";
import { ReviewTaskSummary } from "@/features/reviews/components/review-task-summary";
import { isUuid, useReview, useReviewedTask } from "@/features/reviews/queries";
import { DetailPage, DetailSection } from "@/shared/detail/detail-page";
import { DetailFallback } from "@/shared/detail/detail-states";
import { DueDate } from "@/shared/display/due-date";
import { RelativeTime } from "@/shared/display/relative-time";
import { TaskParent } from "@/shared/display/task-parent";
import { recallListSearch } from "@/shared/lib/list-memory";

const routeApi = getRouteApi("/_app/reviews/$reviewId");

function ReviewView({
  review,
  task,
  taskLoading,
}: {
  review: ReviewQueueItem;
  task: TaskDetail | undefined;
  taskLoading: boolean;
}) {
  const { t } = useLingui();
  const [bridge] = useState(createDecisionBridge);
  // The review whose decision lost to someone else's (409 review_already_decided). By id: this page
  // stays mounted when a decision moves on to the next review.
  const [lostRaceId, setLostRaceId] = useState<string | null>(null);
  const [focusResult, setFocusResult] = useState(false);
  const lostRace = lostRaceId === review.id;
  const deciding = canDecideReview(review);
  const history = task?.reviews ?? [review];
  const no = review.submission_no;
  const submitter = review.submitted_by.name;
  return (
    <DetailPage
      title={review.task.title}
      module={t`Review queue`}
      recordId={review.id}
      crumbs={[
        {
          label: t`Review queue`,
          link: { to: "/reviews", search: recallListSearch("/reviews", {}) },
        },
      ]}
      status={<ReviewStatusBadge status={review.status} />}
      meta={<span className="font-numeric tabular-nums">{t`Submission #${no}`}</span>}
      banner={<DecisionAnnouncement />}
      facts={[
        // Two pairs, not "Submitted / by <name>" (W-1): who, then when.
        { label: t`Submitted by`, value: submitter },
        { label: t`Submitted`, value: <RelativeTime timestamp={review.submitted_at} /> },
        { label: t`Assignee`, value: review.task.assignee?.name ?? t`Unassigned` },
        {
          label: t`Due date`,
          value: <DueDate dueDate={review.task.due_date} stacked label={false} />,
        },
        { label: t`Part of`, value: <TaskParent context={review.task.context} compact /> },
      ]}
      main={
        <>
          <ReviewTaskSummary review={review} task={task} taskLoading={taskLoading} />
          {deciding ? (
            <ReviewDecisionSection
              key={review.id}
              review={review}
              bridge={bridge}
              onDecided={() => setFocusResult(true)}
              onLostRace={() => {
                setFocusResult(true);
                setLostRaceId(review.id);
              }}
            />
          ) : null}
        </>
      }
      aside={
        <>
          {deciding ? null : (
            <ReviewStatusCard review={review} lostRace={lostRace} focus={focusResult || lostRace} />
          )}
          <DetailSection id="review-history-heading" title={t`Review history`} card>
            <ReviewHistory reviews={history} showScope={false} />
          </DetailSection>
        </>
      }
      decisionBar={deciding ? <ReviewDecisionBar review={review} bridge={bridge} /> : null}
    />
  );
}

export function ReviewDetailPage() {
  const { t } = useLingui();
  const { reviewId } = routeApi.useParams();
  const reviewQuery = useReview(reviewId);
  const review = reviewQuery.data;
  const taskQuery = useReviewedTask(review?.task_id);
  if (review && isUuid(reviewId)) {
    return <ReviewView review={review} task={taskQuery.data} taskLoading={taskQuery.isPending} />;
  }
  return (
    <DetailFallback
      query={reviewQuery}
      validId={isUuid(reviewId)}
      objectName={t`Review`}
      errorTitle={t`Review couldn’t be loaded`}
      unavailable={{
        title: t`Review not available`,
        list: { label: t`Go to Review queue`, link: { to: "/reviews" } },
      }}
    />
  );
}
