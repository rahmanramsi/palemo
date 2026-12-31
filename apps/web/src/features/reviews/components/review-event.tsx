import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import type { LucideIcon } from "lucide-react";
import { ClipboardCheckIcon } from "lucide-react";
import type { ReactNode } from "react";

import type { Review } from "@/api/generated/model/review";
import type { TaskDetail } from "@/api/generated/model/taskDetail";
import { useSession } from "@/app/session";
import {
  NotDecidingReasonText,
  ReviewerScopeText,
} from "@/features/reviews/components/review-meta";
import { ReviewNote } from "@/features/reviews/components/review-note";
import { useDecidingReview } from "@/features/reviews/decision-context";
import { isSubmissionShownAbove, notDecidingReason } from "@/features/reviews/decision-model";
import {
  isEscalatedScope,
  reviewIcons,
  reviewLabels,
  reviewTones,
} from "@/features/reviews/labels";
import { PersonTime } from "@/shared/display/person-time";
import type { StatusTone } from "@/shared/display/status-badge";
import { cn } from "@/shared/lib/utils";

const iconTones: Record<StatusTone, string> = {
  neutral: "text-muted-foreground",
  info: "text-info",
  success: "text-status-success",
  warning: "text-status-warning",
  late: "text-status-late",
  danger: "text-destructive",
};

function ReviewEvent({
  kind,
  icon: Icon,
  tone,
  title,
  name,
  at,
  note,
  children,
}: {
  kind: "submission" | "decision";
  icon: LucideIcon;
  tone: StatusTone;
  title: string;
  name: string | undefined;
  at: string;
  note: string | null;
  children?: ReactNode;
}) {
  return (
    <div data-review-event={kind} className="flex min-w-0 gap-3 py-2">
      <span
        aria-hidden="true"
        className={cn(
          "grid size-8 shrink-0 place-items-center rounded-full border",
          iconTones[tone],
        )}
      >
        <Icon className="size-4" />
      </span>
      <div className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)] gap-0.5 text-sm">
        <p className="font-medium tabular-nums">{title}</p>
        <PersonTime name={name} at={at} className="text-muted-foreground [&>time]:text-xs" />
        {note ? <ReviewNote text={note} className="mt-1" /> : null}
        {children}
      </div>
    </div>
  );
}

function PendingDetails({ task, review }: { task: TaskDetail; review: Review }) {
  const { me } = useSession();
  const deciding = useDecidingReview(task);
  if (review.id === deciding?.id) return null;
  const viewer = me ? { id: me.user.id, reviewsTasks: me.permissions.review_tasks } : null;
  const reason = notDecidingReason(task, review, viewer);
  const showsScope =
    !isSubmissionShownAbove(task, review) || isEscalatedScope(review.reviewer_scope);
  return (
    <>
      {showsScope ? (
        <ReviewerScopeText scope={review.reviewer_scope} reviewers={review.reviewers} />
      ) : null}
      {reason ? <NotDecidingReasonText reason={reason} /> : null}
    </>
  );
}

export function SubmissionEvent({ task, review }: { task: TaskDetail; review: Review }) {
  const { t } = useLingui();
  const no = review.submission_no;
  return (
    <ReviewEvent
      kind="submission"
      icon={ClipboardCheckIcon}
      tone="info"
      title={t`Submission #${no}`}
      name={review.submitted_by.name}
      at={review.submitted_at}
      note={review.submit_notes}
    >
      {review.status === "pending" ? <PendingDetails task={task} review={review} /> : null}
    </ReviewEvent>
  );
}

export function DecisionEvent({ review, at }: { review: Review; at: string }) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const { status } = review;
  return (
    <ReviewEvent
      kind="decision"
      icon={reviewIcons[status]}
      tone={reviewTones[status]}
      title={status === "withdrawn" ? t`Submission withdrawn` : i18n._(reviewLabels[status])}
      name={review.decided_by?.name}
      at={at}
      note={review.decision_notes}
    />
  );
}
