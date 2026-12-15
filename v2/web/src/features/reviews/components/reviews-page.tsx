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
  ResubmissionNo,
  ReviewParent,
  ReviewQueueCard,
  ReviewRowMenu,
  ReviewTaskLink,
  ScopeBadge,
  WaitingTime,
} from "@/features/reviews/components/review-queue-cells";
import { ReviewQueueFilter } from "@/features/reviews/components/review-queue-filter";
import { useReviewQueue } from "@/features/reviews/queries";
import { EmptyState } from "@/shared/async/empty-state";
import { PageHeader } from "@/shared/components/page";
import { DataTable } from "@/shared/data-table/data-table";
import type { DataTableColumn } from "@/shared/data-table/types";
import { HelpPopover } from "@/shared/display/help-popover";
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
  if (me && me.permissions.review_tasks !== true) return <Forbidden embedded />;

  const pending = status === "pending";
  const items = query.data?.items ?? [];
  const showScope =
    pending && items.some((r) => r.reviewer_scope !== "division_supervisors");
  const columns: DataTableColumn<ReviewQueueItem>[] = [
    {
      id: "task",
      header: t`Task`,
      minWidth: "11rem",
      rowHeader: true,
      cell: (r) => (
        <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
          <ReviewTaskLink item={r} />
          <ResubmissionNo item={r} />
        </span>
      ),
    },
    {
      id: "parent",
      header: t`Part of`,
      width: "11rem",
      skeletonWidth: "8rem",
      cell: (r) => <ReviewParent item={r} />,
    },
    {
      id: "assignee",
      header: t`PIC`,
      width: "9rem",
      skeletonWidth: "6rem",
      cell: (r) => <AssigneeName item={r} />,
    },
    pending
      ? {
          id: "waiting",
          header: (
            <span className="inline-flex items-center gap-0.5">
              {t`Waiting`}
              <HelpPopover label={t`Waiting`} className="-my-1">
                {t`Hourglass: waiting 2 days or longer`}
              </HelpPopover>
            </span>
          ),
          width: "7rem",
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
    ...(pending
      ? showScope
        ? [
            {
              id: "scope",
              header: t`Queue`,
              width: "11rem",
              skeletonWidth: "7rem",
              cell: (r: ReviewQueueItem) => <ScopeBadge item={r} />,
            },
          ]
        : []
      : [
          {
            id: "result",
            header: t`Decision`,
            width: "9rem",
            skeletonWidth: "6rem",
            cell: (r: ReviewQueueItem) => <ReviewStatusBadge status={r.status} />,
          },
        ]),
    {
      id: "actions",
      header: t`Actions`,
      width: "3.5rem",
      headerHidden: true,
      align: "end",
      skeletonWidth: "2rem",
      cell: (r) => <ReviewRowMenu item={r} />,
    },
  ];

  return (
    <>
      <PageHeader title={title} />
      <div className="grid gap-4">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div className="flex items-end gap-2">
            <ReviewQueueFilter current={status} />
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
          renderCard={(r) => <ReviewQueueCard item={r} showScope={showScope} />}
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
