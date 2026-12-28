import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";

import { ReviewsPage } from "@/features/reviews/components/reviews-page";
import {
  type InferSearch,
  listSearchMiddlewares,
  listSearchSchema,
  optionalEnum,
} from "@/shared/lib/search";

const title = msg`Review queue`;

const searchSchema = listSearchSchema({
  status: optionalEnum(["pending", "decided"]),
});

export type ReviewsSearch = InferSearch<typeof searchSchema>;

export const Route = createFileRoute("/_app/reviews/")({
  validateSearch: searchSchema,
  search: { middlewares: listSearchMiddlewares<ReviewsSearch>() },
  staticData: { title },
  component: ReviewsPage,
});
