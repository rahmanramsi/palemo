import { useLingui } from "@lingui/react/macro";
import { getRouteApi, Navigate } from "@tanstack/react-router";

import { isUuid, useReview } from "@/features/reviews/queries";
import { DetailFallback } from "@/shared/detail/detail-states";

const routeApi = getRouteApi("/_app/reviews/$reviewId");

export function ReviewRedirect() {
  const { t } = useLingui();
  const { reviewId } = routeApi.useParams();
  const { from } = routeApi.useSearch();
  const query = useReview(reviewId);
  if (query.data && isUuid(reviewId)) {
    return (
      <Navigate
        to="/tasks/$taskId"
        params={{ taskId: query.data.task_id }}
        search={from ? { from } : {}}
        replace
      />
    );
  }
  return (
    <DetailFallback
      query={query}
      validId={isUuid(reviewId)}
      objectName={t`Review`}
      errorTitle={t`Review couldn’t be loaded`}
      unavailable={{
        title: t`Review not available`,
        list: { label: t`Go to Review queue`, link: { to: "/reviews" } },
      }}
    />
  );
}
