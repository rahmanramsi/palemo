import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";

import { keepNavigationOrigin, originSearchParam } from "@/app/navigation-origin";
import { ReviewDetailPage } from "@/features/reviews/components/review-detail-page";
import { type InferSearch, searchObject } from "@/shared/lib/search";

const title = msg`Review`;

const searchSchema = searchObject({ from: originSearchParam });

export const Route = createFileRoute("/_app/reviews/$reviewId")({
  validateSearch: searchSchema,
  search: { middlewares: [keepNavigationOrigin<InferSearch<typeof searchSchema>>()] },
  staticData: { title },
  component: ReviewDetailPage,
});
