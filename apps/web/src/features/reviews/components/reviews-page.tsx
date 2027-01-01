import { useLingui } from "@lingui/react/macro";
import { getRouteApi } from "@tanstack/react-router";
import { CheckCheckIcon } from "lucide-react";

import { isForbiddenError } from "@/api/client";
import type { ReviewQueueItem } from "@/api/generated/model/reviewQueueItem";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { Forbidden } from "@/app/access-pages";
import { useSession } from "@/app/session";
import { DecisionAnnouncement } from "@/features/reviews/components/decision-announcement";
import { ReviewStatusBadge, SharedQueueHelp } from "@/features/reviews/components/review-meta";
import {
  DecidedTime,
  ResubmissionNo,
  ReviewParent,
  ReviewPic,
  ReviewQueueCard,
  ReviewRowMenu,
  ReviewTaskFacts,
  ReviewTaskLink,
  ScopeBadge,
  WaitingTime,
} from "@/features/reviews/components/review-queue-cells";
import { ReviewQueueTabs } from "@/features/reviews/components/review-queue-tabs";
import { useReviewQueue } from "@/features/reviews/queries";
import { useScopeShown } from "@/features/reviews/queue-scope";
import { useReturnToOpenedReview } from "@/features/reviews/queue-return";
import { EmptyState } from "@/shared/async/empty-state";
import { PageFrame } from "@/shared/components/page-frame";
import { DataTable } from "@/shared/data-table/data-table";
import type { DataTableColumn } from "@/shared/data-table/types";
import { useRememberListSearch } from "@/shared/lib/list-memory";

const routeApi = getRouteApi("/_app/reviews/");

export function ReviewsPage() {
  const { t } = useLingui();
  const search = routeApi.useSearch();
  useRememberListSearch();
  useReturnToOpenedReview();
  const status = search.status ?? "pending";
  const query = useReviewQueue(search);
  const { role, me } = useSession();

  const pending = status === "pending";
  const scopeShown = useScopeShown(pending ? query.data?.items : undefined, role !== "supervisor");

  if (isForbiddenError(query.error))
    return <Forbidden embedded requestId={query.error.requestId} />;
  if (me && me.permissions.review_tasks !== true) return <Forbidden embedded />;

  const showScope = pending && scopeShown;
  const columns: DataTableColumn<ReviewQueueItem>[] = [
    {
      id: "task",
      header: t`Task`,
      minWidth: showScope ? "9rem" : "11rem",
      rowHeader: true,
      cell: (r) => (
        <span className="grid min-w-0 gap-0.5">
          <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
            <ReviewTaskLink item={r} />
            <ResubmissionNo item={r} />
          </span>
          <ReviewTaskFacts item={r} />
        </span>
      ),
    },
    {
      id: "parent",
      header: t`KPI or project`,
      width: showScope ? "8rem" : "11rem",
      grow: showScope ? 18 : 28,
      skeletonWidth: "8rem",
      cell: (r) => <ReviewParent item={r} />,
    },
    {
      id: "assignee",
      header: t`PIC`,
      width: showScope ? "8rem" : "9rem",
      grow: 15,
      skeletonWidth: "6rem",
      cell: (r) => <ReviewPic item={r} />,
    },
    pending
      ? {
          id: "waiting",
          header: t`Waiting`,
          width: "6.5rem",
          grow: 8,
          align: "end",
          skeletonWidth: "4rem",
          cell: (r) => <WaitingTime item={r} />,
        }
      : {
          id: "decided",
          header: t`Decided`,
          width: "10rem",
          skeletonWidth: "8rem",
          cell: (r) => <DecidedTime item={r} />,
        },
    ...(pending
      ? showScope
        ? [
            {
              id: "scope",
              header: t`Queue`,
              width: "9rem",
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
    <Tabs value={status} className="contents">
      <PageFrame
        title={t`Review queue`}
        help={pending && role !== "staff" ? <SharedQueueHelp /> : null}
        tabs={
          <div className="px-4 pt-3 pb-1">
            <ReviewQueueTabs />
          </div>
        }
      >
        <TabsContent value={status} className="grid grid-cols-[minmax(0,1fr)] content-start gap-4">
          <DecisionAnnouncement />
          <DataTable<ReviewQueueItem>
            caption={pending ? t`Waiting reviews` : t`Decided reviews`}
            errorTitle={t`Reviews couldn’t be loaded`}
            query={query}
            getRowKey={(r) => r.id}
            paginationLabel={t`Review pages`}
            columns={columns}
            rowClassName="relative h-[3.875rem]"
            renderCard={(r) => <ReviewQueueCard item={r} showScope={showScope} />}
            cardSkeletonClassName={pending && !showScope ? "h-[6.625rem]" : "h-[8.5rem]"}
            empty={
              <EmptyState
                kind="no-data"
                icon={<CheckCheckIcon aria-hidden="true" className="size-5" />}
                title={pending ? t`Nothing to review` : t`No decisions yet`}
              />
            }
          />
        </TabsContent>
      </PageFrame>
    </Tabs>
  );
}
