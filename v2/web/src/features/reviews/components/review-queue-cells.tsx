// Cells and the mobile card of the review queue (J-V1, J-M3).
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { HourglassIcon } from "lucide-react";

import type { ReviewQueueItem } from "@/api/generated/model/reviewQueueItem";
import { ReviewStatusBadge } from "@/features/reviews/components/review-meta";
import { formatWaiting, isLongWait } from "@/features/reviews/format";
import { scopeIcons, scopeLabels } from "@/features/reviews/labels";
import { StatusBadge } from "@/shared/display/status-badge";
import { TaskParent } from "@/shared/display/task-parent";
import { useFormat } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";

/**
 * The task title, linked to the review page (decision panel). `stretched` (cards) makes the whole
 * positioned card the link's target (WCAG 2.5.8), with the focus ring drawn around the card.
 * `dir="auto"`: a title in another script (Arabic, Hebrew) gets its own base direction.
 */
export function ReviewTaskLink({
  item,
  stretched = false,
}: {
  item: ReviewQueueItem;
  stretched?: boolean;
}) {
  return (
    <Link
      to="/reviews/$reviewId"
      params={{ reviewId: item.id }}
      dir="auto"
      className={cn(
        // Two lines, then clipped (full title in `title`): similar titles stay apart (F-r3-028).
        "line-clamp-2 font-medium [overflow-wrap:anywhere] underline-offset-4 hover:underline focus-visible:underline",
        stretched &&
          "leading-6 outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-ring focus-visible:after:outline-solid",
      )}
      title={item.task.title}
    >
      {item.task.title}
    </Link>
  );
}

export function ScopeBadge({ item }: { item: ReviewQueueItem }) {
  const { i18n } = useLinguiRuntime();
  const scope = item.reviewer_scope;
  return (
    <StatusBadge tone="neutral" icon={scopeIcons[scope]}>
      {i18n._(scopeLabels[scope])}
    </StatusBadge>
  );
}

/**
 * Time since submission (pending) or until the decision (decided). Waits of 2 days or longer are
 * marked with an icon, weight and the spoken threshold (no judgement, F-r7-061), never red (UX §7.4: waiting is not the reviewer's failure).
 */
/** `labelled` (cards, no column header): "Waiting 22 hours" instead of the bare value (W-1). */
export function WaitingTime({
  item,
  labelled = false,
}: {
  item: ReviewQueueItem;
  labelled?: boolean;
}) {
  const { t } = useLingui();
  const { locale } = useFormat();
  const long = item.status === "pending" && isLongWait(item.waiting_seconds);
  const duration = formatWaiting(locale, item.waiting_seconds);
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 font-numeric tabular-nums",
        long ? "font-medium text-foreground" : null,
      )}
    >
      {long ? <HourglassIcon aria-hidden="true" className="size-3.5" /> : null}
      {labelled ? t`Waiting ${duration}` : duration}
      {long ? <span className="sr-only">{t`(2 days or longer)`}</span> : null}
    </span>
  );
}

export function AssigneeName({ item }: { item: ReviewQueueItem }) {
  const { t } = useLingui();
  return (
    <span className="block truncate" title={item.task.assignee?.name}>
      {item.task.assignee?.name ?? t`Unassigned`}
    </span>
  );
}

export function SubmissionNo({ item }: { item: ReviewQueueItem }) {
  // "#2" / "ke-2" under the "Submission" / "Pengajuan" header (W-18, F-r5-028).
  const { t } = useLingui();
  const no = item.submission_no;
  return (
    <span className="font-numeric tabular-nums">
      {t({ message: `#${no}`, context: "submission number" })}
    </span>
  );
}

export function ReviewQueueCard({ item }: { item: ReviewQueueItem }) {
  const { t } = useLingui();
  const assignee = item.task.assignee?.name ?? t`Unassigned`;
  const no = item.submission_no;
  return (
    <div className="relative grid grid-cols-1 gap-2 rounded-xl border bg-card p-3">
      {/* The badge wraps under the title on narrow cards instead of cutting it (F-r3-028). */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-[1_1_12rem]">
          <ReviewTaskLink item={item} stretched />
          {/* The parent link sits above the card's stretched link, at least 24px tall (2.5.8). */}
          <TaskParent
            context={item.task.context}
            compact
            className="text-muted-foreground [&_a]:relative [&_a]:z-10 [&_a]:inline-flex [&_a]:min-h-6 [&_a]:items-center"
          />
        </div>
        {item.status === "pending" ? (
          <ScopeBadge item={item} />
        ) : (
          <ReviewStatusBadge status={item.status} />
        )}
      </div>
      <p className="flex flex-wrap justify-between gap-x-3 text-sm text-muted-foreground">
        <span className="min-w-0 truncate">{assignee}</span>
        <span className="flex gap-3">
          <span className="font-numeric tabular-nums">{t`Submission #${no}`}</span>
          <WaitingTime item={item} labelled />
        </span>
      </p>
    </div>
  );
}
