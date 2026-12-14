// Building blocks shared by the task panel and the review page: timestamps, the "who can review"
// text for a reviewer scope, and the append-only review history.
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";

import type { Review } from "@/api/generated/model/review";
import type { ReviewerScope } from "@/api/generated/model/reviewerScope";
import type { UserSummary } from "@/api/generated/model/userSummary";
import { formatNameList } from "@/features/reviews/format";
import { isSharedScope, reviewIcons, reviewLabels, reviewTones } from "@/features/reviews/labels";
import { HelpPopover } from "@/shared/display/help-popover";
import { RelativeTime } from "@/shared/display/relative-time";
import { StatusBadge } from "@/shared/display/status-badge";
import { useFormat } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";

/** Relative time; the exact time opens on tap, hover or keyboard (W-12, UX §10). */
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

/**
 * Who may decide a pending review (contract ReviewerScope, PLAN §2b) as label + value (W-1). The
 * shared-queue rule (first decision wins, J-M3) sits in a "?" popover (W-5).
 */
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
    // One glossary term for the default reviewer on objective, project and task (F-r8-008).
    case "division_supervisors":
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

/** "?" popover with the shared-queue rule (W-5). */
export function SharedQueueHelp() {
  const { t } = useLingui();
  return (
    <HelpPopover label={t`Shared queue`}>
      {t`Anyone in the queue can decide. The first decision wins and the task leaves everyone’s queue.`}
    </HelpPopover>
  );
}

function ReviewEntry({
  review,
  highlightRevision,
  showScope,
}: {
  review: Review;
  highlightRevision: boolean;
  showScope: boolean;
}) {
  const { t } = useLingui();
  const no = review.submission_no;
  const submitter = review.submitted_by.name;
  const decider = review.decided_by?.name;
  const revision = review.status === "revision_requested";
  return (
    <li className="grid gap-2 rounded-xl border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-numeric text-sm font-medium tabular-nums">{t`Submission #${no}`}</span>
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
      {review.status === "pending" && showScope ? (
        <ReviewerScopeText
          scope={review.reviewer_scope}
          reviewers={review.reviewers}
          className="border-t pt-2"
        />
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
                  ? "rounded-lg bg-status-at-risk-bg p-2 font-medium text-foreground"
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

/** Every submission, newest first (the API order). Never edited, only appended. */
export function ReviewHistory({
  reviews,
  highlightRevision = false,
  showScope = true,
}: {
  reviews: readonly Review[];
  /** Assignee view: make revision reasons stand out (J-S6). */
  highlightRevision?: boolean;
  /** Reviewer of a pending entry; off where the page already shows it (review detail). */
  showScope?: boolean;
}) {
  return (
    <ol className="grid gap-3">
      {reviews.map((review) => (
        <ReviewEntry
          key={review.id}
          review={review}
          highlightRevision={highlightRevision}
          showScope={showScope}
        />
      ))}
    </ol>
  );
}
