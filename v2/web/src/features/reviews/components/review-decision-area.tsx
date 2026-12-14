// Decision parts of the review page (D-11): while the review is pending and the user may decide,
// the notes form in the main column (lazy) and the sticky decision bar (Approve / Request revision
// / Reject) at the bottom of every width; otherwise a status card in the aside ("waiting" for the
// assignee/submitter, or the recorded decision once decided).
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { CheckIcon, InfoIcon, RotateCcwIcon, XIcon } from "lucide-react";
import { Suspense, useEffect, useSyncExternalStore } from "react";

import { lazyWithRetry } from "@/shared/lib/lazy";
import type { ReviewDecision } from "@/api/generated/model/reviewDecision";
import type { ReviewQueueItem } from "@/api/generated/model/reviewQueueItem";
import { useSession } from "@/app/session";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  ReviewerScopeText,
  ReviewStatusBadge,
  When,
} from "@/features/reviews/components/review-meta";
import { decisionLabels } from "@/features/reviews/labels";
import { SkeletonBlock } from "@/shared/async/skeletons";
import { DetailSection } from "@/shared/detail/detail-page";

const ReviewDecisionForm = lazyWithRetry(
  () => import("@/features/reviews/components/review-decision-form"),
);

type BridgeState = { busy: boolean; choose: (decision: ReviewDecision) => void } | null;

/** Link between the decision bar (page chunk) and the lazy notes form that submits. */
export interface DecisionBridge {
  set: (state: BridgeState) => void;
  get: () => BridgeState;
  subscribe: (listener: () => void) => () => void;
}

export function createDecisionBridge(): DecisionBridge {
  let state: BridgeState = null;
  const listeners = new Set<() => void>();
  return {
    set: (next) => {
      state = next;
      listeners.forEach((l) => l());
    },
    get: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/** Display only: `permissions.can_decide` (optional in the contract; absent → no form). */
export function canDecideReview(review: ReviewQueueItem): boolean {
  return review.status === "pending" && review.permissions?.can_decide === true;
}

/** Main column: who reviews, the closed-year note and the notes field (lazy). */
export function ReviewDecisionSection({
  review,
  bridge,
  onDecided,
  onLostRace,
}: {
  review: ReviewQueueItem;
  bridge: DecisionBridge;
  onDecided: () => void;
  onLostRace: () => void;
}) {
  const { t } = useLingui();
  const canApprove = review.permissions?.can_approve === true;
  return (
    <DetailSection id="review-decision-heading" title={t`Decision`}>
      <ReviewerScopeText scope={review.reviewer_scope} reviewers={review.reviewers} />
      {canApprove ? null : (
        <p className="text-sm text-muted-foreground">{t`Closed year · Only admins can approve`}</p>
      )}
      <Suspense fallback={<SkeletonBlock className="h-44 rounded-lg" />}>
        <ReviewDecisionForm
          review={review}
          bridge={bridge}
          onDecided={onDecided}
          onLostRace={onLostRace}
        />
      </Suspense>
    </DetailSection>
  );
}

/** Sticky bottom bar of the review page (D-11, D-23): the final actions, always in reach. */
export function ReviewDecisionBar({
  review,
  bridge,
}: {
  review: ReviewQueueItem;
  bridge: DecisionBridge;
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const state = useSyncExternalStore(bridge.subscribe, bridge.get);
  // Until the form chunk is loaded (or while saving) the buttons stay focusable but inert.
  const inert = !state || state.busy;
  const choose = (decision: ReviewDecision) => {
    if (!inert) state.choose(decision);
  };
  const canApprove = review.permissions?.can_approve === true;
  // Full labels at every width (W-15, W-30), on ONE row at 360 px (F-r4-018: two rows plus the
  // bottom nav took a third of the screen): below sm the icons are left out and each button grows
  // from its label's width. Approve (primary) is last in DOM and focus order. The bar is sticky in
  // flow, so it never covers the end of the page; focused fields stay above it (D-23).
  const button = "pointer-coarse:h-11 max-sm:min-w-0 max-sm:flex-auto max-sm:px-2";
  const icon = "max-sm:hidden";
  return (
    <div className="flex flex-nowrap items-center justify-end gap-2">
      {/* Status text only while saving (no instructional copy); the empty slot keeps the layout. */}
      <p className="me-auto hidden text-sm text-muted-foreground sm:block">
        {state?.busy ? t`Saving decision…` : null}
      </p>
      <Button
        type="button"
        variant="outline"
        className={button}
        aria-disabled={inert || undefined}
        onClick={() => choose("reject")}
      >
        <XIcon aria-hidden="true" data-icon="inline-start" className={icon} />
        {i18n._(decisionLabels.reject)}
      </Button>
      <Button
        type="button"
        variant={canApprove ? "outline" : "default"}
        className={button}
        aria-disabled={inert || undefined}
        onClick={() => choose("request_revision")}
      >
        <RotateCcwIcon aria-hidden="true" data-icon="inline-start" className={icon} />
        {i18n._(decisionLabels.request_revision)}
      </Button>
      {canApprove ? (
        <Button
          type="button"
          className={button}
          aria-disabled={inert || undefined}
          onClick={() => choose("approve")}
        >
          <CheckIcon aria-hidden="true" data-icon="inline-start" className={icon} />
          {i18n._(decisionLabels.approve)}
        </Button>
      ) : null}
    </div>
  );
}

/** Aside: the recorded decision, or why this user waits instead of deciding. */
export function ReviewStatusCard({
  review,
  lostRace,
  focus,
}: {
  review: ReviewQueueItem;
  lostRace: boolean;
  focus: boolean;
}) {
  const { t } = useLingui();
  const me = useSession().me;
  useEffect(() => {
    if (focus) document.getElementById("review-status-heading")?.focus();
  }, [focus]);
  if (review.status === "pending") {
    // `own` only picks the explanation; the API rejects anyone who may not decide anyway.
    const own =
      me !== null &&
      (review.task.assignee?.id === me.user.id || review.submitted_by.id === me.user.id);
    return (
      <DetailSection id="review-status-heading" title={t`In review`} card>
        <ReviewerScopeText scope={review.reviewer_scope} reviewers={review.reviewers} />
        <p className="text-sm text-muted-foreground">
          {own ? t`Can’t review own work` : t`Not a reviewer of this task`}
        </p>
      </DetailSection>
    );
  }
  const decider = review.decided_by?.name;
  return (
    <DetailSection id="review-status-heading" title={t`Decision`} card>
      {lostRace ? (
        <Alert>
          <InfoIcon aria-hidden="true" />
          <AlertTitle>{t`Someone else decided first`}</AlertTitle>
          <AlertDescription>
            {t`Decision not saved · The review already has a decision`}
          </AlertDescription>
        </Alert>
      ) : null}
      <ReviewStatusBadge status={review.status} />
      {decider && review.decided_at ? (
        <div className="grid gap-1 text-sm">
          <p>{t`Decided by ${decider}`}</p>
          <When timestamp={review.decided_at} />
        </div>
      ) : null}
      {review.decision_notes ? (
        <p className="rounded-lg bg-muted p-3 text-sm [overflow-wrap:anywhere] whitespace-pre-line">
          {review.decision_notes}
        </p>
      ) : null}
      <Link
        to="/reviews"
        className={buttonVariants({ variant: "outline", className: "w-fit pointer-coarse:h-11" })}
      >
        {t`Back to review queue`}
      </Link>
    </DetailSection>
  );
}
