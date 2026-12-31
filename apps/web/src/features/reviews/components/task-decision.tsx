import { Trans, useLingui } from "@lingui/react/macro";
import { CheckIcon, InfoIcon, RotateCcwIcon, XIcon } from "lucide-react";
import {
  Suspense,
  useCallback,
  useEffect,
  useEffectEvent,
  useId,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";

import type { Review } from "@/api/generated/model/review";
import type { TaskDetail } from "@/api/generated/model/taskDetail";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import {
  NotDecidingReasonText,
  ReviewerScopeText,
  SubmissionLine,
} from "@/features/reviews/components/review-meta";
import { ReviewNote } from "@/features/reviews/components/review-note";
import {
  createDecisionBridge,
  TaskDecisionContext,
  useDecidingReview,
  useTaskDecision,
  type DecisionBridge,
} from "@/features/reviews/decision-context";
import {
  decidableReview,
  keepDraft,
  lostDecision,
  notDecidingReason,
  shownDecision,
  type DecisionDraft,
  type LostDecision,
} from "@/features/reviews/decision-model";
import { isEscalatedScope } from "@/features/reviews/labels";
import { useTaskDeleted } from "@/features/tasks/detail/task-gone";
import { PrimaryShortcutKey } from "@/features/tasks/detail/shortcut-key";
import { useSession } from "@/app/session";
import { SkeletonBlock, SkeletonText } from "@/shared/async/skeletons";
import { MarkdownEditor } from "@/shared/editor/markdown-editor";
import { DetailSection } from "@/shared/detail/detail-section";
import { lazyWithRetry } from "@/shared/lib/lazy";
import { keyAreaOf } from "@/shared/list-reader/dom";

const ReviewDecisionForm = lazyWithRetry(
  () => import("@/features/reviews/components/review-decision-form"),
);

const HEADING_ID = "task-decision-heading";

export function useCanDecideTask(task: TaskDetail): boolean {
  return useDecidingReview(task) !== null;
}

export function TaskDecisionProvider({
  task,
  children,
}: {
  task: TaskDetail;
  children: ReactNode;
}) {
  const [bridge] = useState(createDecisionBridge);
  const [held, hold] = useState<Review | null>(null);
  const [lostReviewId, setLostReviewId] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<readonly DecisionDraft[]>([]);
  const reportDraft = useCallback(
    (draft: DecisionDraft) => setDrafts((current) => keepDraft(current, draft)),
    [],
  );
  const review = shownDecision({ decidable: decidableReview(task), held, lostReviewId });
  return (
    <TaskDecisionContext
      value={{
        taskId: task.id,
        review,
        lost: lostDecision({ reviews: task.reviews, shown: review, drafts, lostReviewId }),
        bridge,
        hold,
        loseRace: (lost) => {
          setLostReviewId(lost.id);
          hold(null);
        },
        draftOf: (reviewId) => drafts.find((d) => d.review.id === reviewId),
        reportDraft,
      }}
    >
      {children}
    </TaskDecisionContext>
  );
}

export function TaskDecisionSection({ task }: { task: TaskDetail }) {
  const { t } = useLingui();
  const decision = useTaskDecision(task);
  if (!decision) return null;
  const { review, lost } = decision;
  const lostNotice = lost ? (
    <LostDecisionNotice key={lost.reviewId} task={task} lost={lost} headingId={HEADING_ID} />
  ) : null;
  if (!review) {
    return lostNotice ? (
      <DetailSection id={HEADING_ID} title={t`Decision`}>
        {lostNotice}
      </DetailSection>
    ) : null;
  }
  return (
    <DetailSection id={HEADING_ID} title={t`Decision`}>
      {lostNotice}
      <SubmissionLine review={review} />
      {review.submit_notes ? (
        <ReviewNote text={review.submit_notes} className="rounded-lg bg-muted p-3" />
      ) : null}
      {isEscalatedScope(review.reviewer_scope) ? (
        <ReviewerScopeText scope={review.reviewer_scope} />
      ) : null}
      {review.permissions?.can_approve === true ? null : (
        <p className="text-sm text-muted-foreground">{t`Closed year · Only admins can approve`}</p>
      )}
      <Suspense fallback={<DecisionFormSkeleton />}>
        <ReviewDecisionForm key={review.id} task={task} review={review} decision={decision} />
      </Suspense>
    </DetailSection>
  );
}

function DecisionFormSkeleton() {
  return (
    <div aria-hidden="true" className="grid gap-2">
      <SkeletonText width="8rem" className="h-[1.203125rem]" />
      <SkeletonBlock className="h-24 rounded-lg" />
      <SkeletonText width="14rem" className="h-[2.3125rem]" />
    </div>
  );
}

function LostReasonText({ task, lost }: { task: TaskDetail; lost: LostDecision }) {
  const { t } = useLingui();
  const { me } = useSession();
  if (lost.reason === "decided") return t`Decision not saved · The review already has a decision`;
  if (lost.reason === "withdrawn") return t`Submission withdrawn`;
  const review = task.reviews.find((r) => r.id === lost.reviewId);
  const viewer = me ? { id: me.user.id, reviewsTasks: true } : null;
  const reason = review ? notDecidingReason(task, review, viewer) : null;
  return reason ? <NotDecidingReasonText reason={reason} /> : null;
}

function LostDecisionNotice({
  task,
  lost,
  headingId,
}: {
  task: TaskDetail;
  lost: LostDecision;
  headingId: string;
}) {
  const { t } = useLingui();
  const notesId = useId();
  const deleted = useTaskDeleted();
  useEffect(() => {
    const focus = () => document.getElementById(headingId)?.focus();
    focus();
    const frame = requestAnimationFrame(() => requestAnimationFrame(focus));
    return () => cancelAnimationFrame(frame);
  }, [headingId]);
  return (
    <div className="grid gap-4" data-lost-decision={lost.reason}>
      <Alert>
        <InfoIcon aria-hidden="true" />
        <AlertTitle>
          {lost.reason === "decided" ? t`Already decided by someone else` : t`Decision not saved`}
        </AlertTitle>
        {deleted ? null : (
          <AlertDescription>
            <LostReasonText task={task} lost={lost} />
          </AlertDescription>
        )}
      </Alert>
      {lost.notes ? (
        <Field>
          <FieldLabel htmlFor={notesId}>{t`Notes for the PIC`}</FieldLabel>
          <MarkdownEditor
            id={notesId}
            variant="compact"
            readOnly
            value={lost.notes}
            onChange={() => undefined}
          />
        </Field>
      ) : null}
    </div>
  );
}

export function TaskDecisionBar({ task }: { task: TaskDetail }) {
  const decision = useTaskDecision(task);
  if (!decision?.review) return null;
  return <DecisionButtons review={decision.review} bridge={decision.bridge} />;
}

function isApproveKey(event: KeyboardEvent): boolean {
  return (
    event.key.toLowerCase() === "e" &&
    !(event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) &&
    !(event.repeat || event.isComposing || event.defaultPrevented) &&
    keyAreaOf(event.target, document.body) !== null
  );
}

function DecisionButtons({ review, bridge }: { review: Review; bridge: DecisionBridge }) {
  const { t } = useLingui();
  const state = useSyncExternalStore(bridge.subscribe, bridge.get);
  const inert = !state || state.busy;
  const choose = (decision: "request_revision" | "reject") => {
    if (!inert) state.choose(decision);
  };
  const approve = () => {
    if (!inert) state.approveNow();
  };
  const canApprove = review.permissions?.can_approve === true;
  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (inert || !canApprove || !isApproveKey(event)) return;
    event.preventDefault();
    state.approveNow();
  });
  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKeyDown(event);
    document.addEventListener("keydown", listener, true);
    return () => document.removeEventListener("keydown", listener, true);
  }, []);
  const button =
    "pointer-coarse:h-11 max-sm:min-w-0 max-sm:flex-auto max-sm:px-2 max-sm:pointer-coarse:px-2";
  const icon = "max-sm:hidden";
  return (
    <div className="flex flex-nowrap items-center justify-end gap-2">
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
        <span>
          <Trans>
            Reject<span className="max-sm:sr-only"> task</span>
          </Trans>
        </span>
      </Button>
      <Button
        type="button"
        variant={canApprove ? "outline" : "default"}
        className={button}
        aria-disabled={inert || undefined}
        onClick={() => choose("request_revision")}
      >
        <RotateCcwIcon aria-hidden="true" data-icon="inline-start" className={icon} />
        {t`Request revision`}
      </Button>
      {canApprove ? (
        <Button
          type="button"
          className={button}
          aria-disabled={inert || undefined}
          aria-keyshortcuts="E"
          onClick={approve}
        >
          <CheckIcon aria-hidden="true" data-icon="inline-start" className={icon} />
          <span>
            <Trans>
              Approve<span className="max-sm:sr-only"> task</span>
            </Trans>
          </span>
          <PrimaryShortcutKey />
        </Button>
      ) : null}
    </div>
  );
}
