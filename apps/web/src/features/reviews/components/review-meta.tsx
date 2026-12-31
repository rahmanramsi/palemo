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
import { ReviewNote } from "@/features/reviews/components/review-note";
import { HelpPopover } from "@/shared/display/help-popover";
import { PersonTime } from "@/shared/display/person-time";
import { StatusBadge } from "@/shared/display/status-badge";
import { useFormat } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";

export function SubmissionLine({ review }: { review: Review }) {
  const { t } = useLingui();
  const no = review.submission_no;
  return (
    <div className="grid min-w-0 gap-0.5 text-sm">
      <p className="font-numeric font-medium tabular-nums">{t`Submission #${no}`}</p>
      <PersonTime
        name={review.submitted_by.name}
        at={review.submitted_at}
        className="text-muted-foreground"
      />
    </div>
  );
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
  return <HelpPopover label={t`Shared queue`}>{t`One decision is enough`}</HelpPopover>;
}

export function NotDecidingReasonText({ reason }: { reason: NotDecidingReason }) {
  const { t } = useLingui();
  return (
    <p className="text-sm text-muted-foreground">
      {reason === "own_work" ? t`Can’t review own work` : t`Not a reviewer of this task`}
    </p>
  );
}
