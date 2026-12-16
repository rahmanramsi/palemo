import { useLingui } from "@lingui/react/macro";
import { CheckSquareIcon, SquareIcon } from "lucide-react";

import type { ReviewQueueItem } from "@/api/generated/model/reviewQueueItem";
import type { TaskDetail } from "@/api/generated/model/taskDetail";
import { submitterIsOnlyPic } from "@/features/reviews/people";
import { ProgressBar } from "@/shared/display/progress-bar";
import { SkeletonBlock, SkeletonText } from "@/shared/async/skeletons";

const sectionTitle = "font-heading text-lg font-semibold";

function Checklist({ task }: { task: TaskDetail }) {
  const { t } = useLingui();
  const done = task.checklist_done;
  const total = task.checklist_total;
  if (total === 0) return <p className="text-sm text-muted-foreground">{t`No checklist`}</p>;
  return (
    <div className="grid gap-2">
      <ProgressBar value={(done / total) * 100} label={t`Checklist ${done} of ${total} done`} />
      <p className="font-numeric text-sm tabular-nums">{t`${done} of ${total} done`}</p>
      <ul className="grid gap-1 text-sm">
        {task.checklist.map((item) => (
          <li key={item.id} className="flex items-start gap-2">
            {item.done ? (
              <CheckSquareIcon
                aria-hidden="true"
                className="mt-0.5 size-4 shrink-0 text-status-on-track"
              />
            ) : (
              <SquareIcon
                aria-hidden="true"
                className="mt-0.5 size-4 shrink-0 text-muted-foreground"
              />
            )}
            <span className="[overflow-wrap:anywhere]">
              <span className="sr-only">{item.done ? t`Done` : t`Open`}, </span>
              {item.title}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ReviewTaskSummary({
  review,
  task,
  taskLoading = false,
}: {
  review: ReviewQueueItem;
  task: TaskDetail | undefined;
  taskLoading?: boolean;
}) {
  const { t } = useLingui();
  const submitter = review.submitted_by.name;
  return (
    <section
      aria-labelledby="review-task-heading"
      className="grid gap-4 rounded-xl border bg-card p-4"
    >
      <h2 id="review-task-heading" className={sectionTitle}>
        {t`Submitted work`}
      </h2>
      {review.submit_notes ? (
        <div className="grid gap-1">
          <h3 className="text-sm font-medium">
            {submitterIsOnlyPic(review, task) ? t`Note` : t`Note from ${submitter}`}
          </h3>
          <p className="rounded-lg bg-muted p-3 text-sm [overflow-wrap:anywhere] whitespace-pre-line">
            {review.submit_notes}
          </p>
        </div>
      ) : null}
      {task ? (
        <>
          <div className="grid gap-1">
            <h3 className="text-sm font-medium">{t`Description`}</h3>
            <p className="text-sm [overflow-wrap:anywhere] whitespace-pre-line text-muted-foreground">
              {task.description ?? t`No description`}
            </p>
          </div>
          <div className="grid gap-2">
            <h3 className="text-sm font-medium">{t`Checklist`}</h3>
            <Checklist task={task} />
          </div>
        </>
      ) : taskLoading ? (
        <div className="grid gap-4 text-sm" aria-hidden="true">
          <div className="grid gap-1">
            <SkeletonText width="6rem" />
            {review.task.has_description ? (
              <SkeletonBlock className="h-10 rounded-lg" />
            ) : (
              <SkeletonText width="8rem" />
            )}
          </div>
          <div className="grid gap-2">
            <SkeletonText width="5rem" />
            {review.task.checklist_total > 0 ? (
              <div className="grid gap-2">
                <SkeletonText />
                <SkeletonText width="6rem" />
                <div className="grid gap-1">
                  {Array.from({ length: Math.min(review.task.checklist_total, 50) }, (_, i) => (
                    <SkeletonText key={i} width="70%" />
                  ))}
                </div>
              </div>
            ) : (
              <SkeletonText width="7rem" />
            )}
          </div>
        </div>
      ) : null}
    </section>
  );
}
