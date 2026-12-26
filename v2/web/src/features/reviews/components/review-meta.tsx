import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";

import type { Review } from "@/api/generated/model/review";
import type { ReviewerScope } from "@/api/generated/model/reviewerScope";
import type { UserSummary } from "@/api/generated/model/userSummary";
import type { NotDecidingReason } from "@/features/reviews/decision-model";
import { formatNameList } from "@/features/reviews/format";
import {
  isEscalatedScope,
  isSharedScope,
  reviewIcons,
  reviewLabels,
  reviewTones,
} from "@/features/reviews/labels";
import { HelpPopover } from "@/shared/display/help-popover";
import { RelativeTime } from "@/shared/display/relative-time";
import { StatusBadge } from "@/shared/display/status-badge";
import { useFormat } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";

export function When({ timestamp }: { timestamp: string }) {
  return <RelativeTime timestamp={timestamp} className="text-xs text-muted-foreground" />;
}

export function ReviewStatusBadge({ status }: { status: Review["status"] }) {
  const { i18n } = useLinguiRuntime();
  return (
    <StatusBadge tone={reviewTones[status]} icon={reviewIcons[status]}>
      {i18n._(reviewLabels[status])}
    </StatusBadge>
  );
}

export function ReviewerScopeText({
  scope,
  reviewers,
  className,
}: {
  scope: ReviewerScope;
  reviewers?: UserSummary[] | undefined;
  className?: string;
}) {
  const { t } = useLingui();
  const { locale } = useFormat();
  let value: string;
  switch (scope) {
    case "assigned_reviewers": {
      const names = formatNameList(
        locale,
        (reviewers ?? []).map((r) => r.name),
      );
      value = names || t`Assigned reviewers`;
      break;
    }
    case "supervisors":
      value = t`Division supervisors (default)`;
      break;
    case "managers":
      value = t`All managers (shared)`;
      break;
    case "admins":
      value = t`All admins (shared)`;
      break;
  }
  return (
    <div className={cn("flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-sm", className)}>
      <span className="text-muted-foreground">{t`Reviewer`}</span>
      <span className="[overflow-wrap:anywhere]">{value}</span>
      {isSharedScope(scope) ? <SharedQueueHelp /> : null}
    </div>
  );
}

export function SharedQueueHelp() {
  const { t } = useLingui();
  return (
    <HelpPopover label={t`Shared queue`}>
      {t`Anyone in the queue can decide. The first decision wins and the task leaves everyone’s queue.`}
    </HelpPopover>
  );
}

export function NotDecidingReasonText({ reason }: { reason: NotDecidingReason }) {
  const { t } = useLingui();
  return (
    <p className="text-sm text-muted-foreground">
      {reason === "own_work" ? t`Can’t review own work` : t`Not a reviewer of this task`}
    </p>
  );
}

export function hasRunningDetails(review: Review, notDeciding: NotDecidingReason | null): boolean {
  return Boolean(review.submit_notes) || isEscalatedScope(review.reviewer_scope) || !!notDeciding;
}

function RunningEntry({
  review,
  numbered,
  notDeciding,
}: {
  review: Review;
  numbered: boolean;
  notDeciding: NotDecidingReason | null;
}) {
  const { t } = useLingui();
  const no = review.submission_no;
  return (
    <li className="grid gap-2 rounded-xl border p-3" data-running-submission="">
      {numbered ? (
        <span className="font-numeric text-sm font-medium tabular-nums">{t`Submission #${no}`}</span>
      ) : null}
      {review.submit_notes ? (
        <p className="text-sm [overflow-wrap:anywhere] whitespace-pre-line text-muted-foreground">
          {review.submit_notes}
        </p>
      ) : null}
      {isEscalatedScope(review.reviewer_scope) ? (
        <ReviewerScopeText scope={review.reviewer_scope} />
      ) : null}
      {notDeciding ? <NotDecidingReasonText reason={notDeciding} /> : null}
    </li>
  );
}

function ReviewEntry({
  review,
  highlightRevision,
  numbered,
  notDeciding,
}: {
  review: Review;
  highlightRevision: boolean;
  numbered: boolean;
  notDeciding: NotDecidingReason | null;
}) {
  const { t } = useLingui();
  const no = review.submission_no;
  const submitter = review.submitted_by.name;
  const decider = review.decided_by?.name;
  const revision = review.status === "revision_requested";
  return (
    <li className="grid gap-2 rounded-xl border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-numeric text-sm font-medium tabular-nums">
          {numbered ? t`Submission #${no}` : t`Submission`}
        </span>
        <ReviewStatusBadge status={review.status} />
      </div>
      <div className="grid gap-1 text-sm">
        <p>{t`Submitted by ${submitter}`}</p>
        <When timestamp={review.submitted_at} />
        {review.submit_notes ? (
          <p className="[overflow-wrap:anywhere] whitespace-pre-line text-muted-foreground">
            {review.submit_notes}
          </p>
        ) : null}
      </div>
      {review.status === "pending" ? (
        <div className="grid gap-1 border-t pt-2">
          <ReviewerScopeText scope={review.reviewer_scope} reviewers={review.reviewers} />
          {notDeciding ? <NotDecidingReasonText reason={notDeciding} /> : null}
        </div>
      ) : null}
      {decider && review.decided_at ? (
        <div className="grid gap-1 border-t pt-2 text-sm">
          <p>{t`Decided by ${decider}`}</p>
          <When timestamp={review.decided_at} />
          {review.decision_notes ? (
            <p
              className={cn(
                "[overflow-wrap:anywhere] whitespace-pre-line",
                revision && highlightRevision
                  ? "rounded-lg bg-status-warning-bg p-2 font-medium text-foreground"
                  : null,
              )}
            >
              {review.decision_notes}
            </p>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

export function ReviewHistory({
  reviews,
  highlightRevision = false,
  numbered,
  runningId,
  notDecidingReasonOf,
}: {
  reviews: readonly Review[];
  highlightRevision?: boolean;
  numbered: boolean;
  runningId: string | null;
  notDecidingReasonOf: (review: Review) => NotDecidingReason | null;
}) {
  return (
    <ol className="grid gap-2">
      {reviews.map((review) =>
        review.id === runningId ? (
          <RunningEntry
            key={review.id}
            review={review}
            numbered={numbered || review.submission_no > 1}
            notDeciding={notDecidingReasonOf(review)}
          />
        ) : (
          <ReviewEntry
            key={review.id}
            review={review}
            highlightRevision={highlightRevision}
            numbered={numbered || review.submission_no > 1}
            notDeciding={notDecidingReasonOf(review)}
          />
        ),
      )}
    </ol>
  );
}
