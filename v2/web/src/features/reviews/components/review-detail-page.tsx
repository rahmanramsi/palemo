import { useLingui } from "@lingui/react/macro";
import { getRouteApi, Link } from "@tanstack/react-router";
import { ChevronDownIcon } from "lucide-react";
import { useId, useState } from "react";

import type { ReviewQueueItem } from "@/api/generated/model/reviewQueueItem";
import type { Review } from "@/api/generated/model/review";
import type { TaskDetail } from "@/api/generated/model/taskDetail";
import { Button } from "@/components/ui/button";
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
import { submitterIsOnlyPic } from "@/features/reviews/people";
import { isUuid, useReview, useReviewedTask } from "@/features/reviews/queries";
import { DetailPage } from "@/shared/detail/detail-page";
import { DetailFallback } from "@/shared/detail/detail-states";
import { DueDate } from "@/shared/display/due-date";
import { RelativeTime } from "@/shared/display/relative-time";
import { TaskParent } from "@/shared/display/task-parent";
import { recallListSearch } from "@/shared/lib/list-memory";
import { revealOnOpen } from "@/shared/lib/motion";
import { cn } from "@/shared/lib/utils";
import { PicCell } from "@/shared/display/pic-avatars";

const routeApi = getRouteApi("/_app/reviews/$reviewId");

function ReviewHistoryDisclosure({ reviews }: { reviews: readonly Review[] }) {
  const { t } = useLingui();
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const count = reviews.length;
  return (
    <section aria-labelledby="review-history-heading" className="grid min-w-0 gap-3">
      <h2 id="review-history-heading" tabIndex={-1} className="outline-none">
        <Button
          type="button"
          variant="ghost"
          className="-ms-2 h-auto min-h-9 justify-start px-2 font-heading text-lg font-semibold pointer-coarse:min-h-11"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((v) => !v)}
        >
          <ChevronDownIcon
            aria-hidden="true"
            data-icon="inline-start"
            className={cn(
              "shrink-0 transition-transform motion-reduce:transition-none",
              open ? "rotate-0" : "-rotate-90",
            )}
          />
          {t`Review history (${count})`}
        </Button>
      </h2>
      <div id={panelId} hidden={!open} className={revealOnOpen}>
        {open ? <ReviewHistory reviews={reviews} showScope={false} /> : null}
      </div>
    </section>
  );
}

function TaskLinkMeta({ taskId }: { taskId: string }) {
  const { t } = useLingui();
  return (
    <Link
      to="/tasks/$taskId"
      params={{ taskId }}
      className="font-medium text-foreground underline underline-offset-4 hover:no-underline"
    >
      {t`Task page`}
    </Link>
  );
}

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
  const [lostRaceId, setLostRaceId] = useState<string | null>(null);
  const [focusResult, setFocusResult] = useState(false);
  const lostRace = lostRaceId === review.id;
  const deciding = canDecideReview(review);
  const history = task?.reviews ?? [review];
  const no = review.submission_no;
  const submitter = review.submitted_by.name;
  const samePerson = submitterIsOnlyPic(review, task);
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
      meta={
        <>
          {no > 1 ? (
            <span className="font-numeric tabular-nums">{t`Submission #${no}`}</span>
          ) : null}
          <TaskLinkMeta taskId={review.task_id} />
        </>
      }
      banner={<DecisionAnnouncement />}
      facts={[
        samePerson
          ? { label: t`Submitted by (PIC)`, value: submitter }
          : { label: t`Submitted by`, value: submitter },
        { label: t`Submitted`, value: <RelativeTime timestamp={review.submitted_at} /> },
        !samePerson && {
          label: t`PIC`,
          value: task ? (
            <PicCell people={task.assignees} />
          ) : (
            (review.task.assignee?.name ?? t`No PIC`)
          ),
        },
        {
          label: t`Due date`,
          value: <DueDate dueDate={review.task.due_date} stacked label={false} />,
        },
        { label: t`Part of`, value: <TaskParent context={review.task.context} compact wrapName /> },
      ]}
      main={<ReviewTaskSummary review={review} task={task} taskLoading={taskLoading} />}
      asideTop={
        deciding ? (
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
        ) : null
      }
      aside={
        <>
          {deciding ? null : (
            <ReviewStatusCard review={review} lostRace={lostRace} focus={focusResult || lostRace} />
          )}
          <ReviewHistoryDisclosure reviews={history} />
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
