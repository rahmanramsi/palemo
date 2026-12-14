// Review queue (J-V1, J-M3): GET /me/reviews. "Waiting for me" lists reviews I may decide now,
// oldest first, including shared queues (all division supervisors / all managers / admins);
// "Decided by me" lists my past decisions, newest first. Rows open /reviews/$reviewId.
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { getRouteApi } from "@tanstack/react-router";
import { CheckCheckIcon } from "lucide-react";

import { isForbiddenError } from "@/api/client";
import type { ReviewQueueItem } from "@/api/generated/model/reviewQueueItem";
import { Forbidden } from "@/app/access-pages";
import { useSession } from "@/app/session";
import { DecisionAnnouncement } from "@/features/reviews/components/decision-announcement";
import {
  ReviewStatusBadge,
  SharedQueueHelp,
  When,
} from "@/features/reviews/components/review-meta";
import {
  AssigneeName,
  ReviewQueueCard,
  ReviewTaskLink,
  ScopeBadge,
  SubmissionNo,
  WaitingTime,
} from "@/features/reviews/components/review-queue-cells";
import { ReviewQueueFilter } from "@/features/reviews/components/review-queue-filter";
import { useReviewQueue } from "@/features/reviews/queries";
import { EmptyState } from "@/shared/async/empty-state";
import { PageHeader } from "@/shared/components/page";
import { DataTable } from "@/shared/data-table/data-table";
import type { DataTableColumn } from "@/shared/data-table/types";
import { HelpPopover } from "@/shared/display/help-popover";
import { TaskParent } from "@/shared/display/task-parent";
import { useRememberListSearch } from "@/shared/lib/list-memory";

const routeApi = getRouteApi("/_app/reviews/");
const title = msg`Review queue`;

export function ReviewsPage() {
  const { t } = useLingui();
  const search = routeApi.useSearch();
  useRememberListSearch();
  const status = search.status ?? "pending";
  const query = useReviewQueue(search);
  const { role, me } = useSession();

  if (isForbiddenError(query.error))
    return <Forbidden embedded requestId={query.error.requestId} />;
  // PLAN §4: the queue belongs to reviewers (`review_tasks`). Without the flag the page is "not
  // available" like any route the role has no entry for (F-r3-068); display only, the API decides.
  if (me && me.permissions.review_tasks !== true) return <Forbidden embedded />;

  const pending = status === "pending";
  const columns: DataTableColumn<ReviewQueueItem>[] = [
    {
      // No width: the title takes the space left (at least 11rem), so the row fits at 1280 and
      // the Queue column is never cut at the edge (F-r3-046).
      id: "task",
      header: t`Task`,
      minWidth: "11rem",
      rowHeader: true,
      cell: (r) => <ReviewTaskLink item={r} />,
    },
    {
      id: "parent",
      header: t`Part of`,
      width: "10rem",
      skeletonWidth: "8rem",
      cell: (r) => <TaskParent context={r.task.context} compact />,
    },
    {
      id: "assignee",
      header: t`Assignee`,
      // Wide enough for a typical full name (F-r4-065); long names still truncate with a title.
      width: "10rem",
      skeletonWidth: "6rem",
      cell: (r) => <AssigneeName item={r} />,
    },
    {
      id: "submission",
      // "Submission" / "Pengajuan" over "#2" / "ke-2" (one ICU string per cell, W-18, F-r5-028).
      // 6rem: "Pengajuan" is one word that can't wrap (F-r8-004); the title gives up the 1rem.
      header: t`Submission`,
      width: "6rem",
      align: "end",
      skeletonWidth: "2rem",
      cell: (r) => <SubmissionNo item={r} />,
    },
    pending
      ? {
          id: "waiting",
          // The long-wait mark's threshold is published here (W-36, F-r7-061), not judged.
          header: (
            <span className="inline-flex items-center gap-0.5">
              {t`Waiting`}
              <HelpPopover label={t`Waiting`} className="-my-1">
                {t`Hourglass: waiting 2 days or longer`}
              </HelpPopover>
            </span>
          ),
          width: "8rem",
          align: "end",
          skeletonWidth: "4rem",
          cell: (r) => <WaitingTime item={r} />,
        }
      : {
          id: "decided",
          header: t`Decided`,
          width: "10rem",
          skeletonWidth: "8rem",
          cell: (r) => (r.decided_at ? <When timestamp={r.decided_at} /> : null),
        },
    pending
      ? {
          id: "scope",
          header: t`Queue`,
          width: "11rem",
          skeletonWidth: "7rem",
          cell: (r) => <ScopeBadge item={r} />,
        }
      : {
          id: "result",
          header: t`Decision`,
          width: "9rem",
          skeletonWidth: "6rem",
          cell: (r) => <ReviewStatusBadge status={r.status} />,
        },
  ];

  return (
    <>
      <PageHeader title={title} />
      <div className="grid gap-4">
        {/* "<decision>. 0 remaining." after the last pending review was decided. */}
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div className="flex items-end gap-2">
            <ReviewQueueFilter current={status} />
            {/* Shared-queue rule behind "?" (W-5), next to the filter so phones reach it too. */}
            {pending && role !== "staff" ? (
              <span className="flex h-9 items-center pointer-coarse:h-11">
                <SharedQueueHelp />
              </span>
            ) : null}
          </div>
          <DecisionAnnouncement />
        </div>
        <DataTable<ReviewQueueItem>
          caption={pending ? t`Waiting reviews` : t`Decided reviews`}
          errorTitle={t`Reviews couldn’t be loaded`}
          query={query}
          getRowKey={(r) => r.id}
          paginationLabel={t`Review pages`}
          columns={columns}
          renderCard={(r) => <ReviewQueueCard item={r} />}
          cardSkeletonClassName="h-[6.5rem]"
          empty={
            <EmptyState
              kind="no-data"
              icon={<CheckCheckIcon aria-hidden="true" className="size-5" />}
              title={pending ? t`Nothing to review` : t`No decisions yet`}
            />
          }
        />
      </div>
    </>
  );
}
