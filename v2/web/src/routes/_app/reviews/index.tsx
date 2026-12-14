import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";
import type { z } from "zod/mini";

import { ReviewsPage } from "@/features/reviews/components/reviews-page";
import { listSearchMiddlewares, listSearchSchema, optionalEnum } from "@/shared/lib/search";

const title = msg`Review queue`;

// Review queue (J-V1, J-M3): GET /me/reviews. `status` per contract (ListMyReviewsStatus):
// `pending` (default, oldest first) or `decided` (newest decision first). No other filters exist.
// The page component is code-split by autoCodeSplitting.
const searchSchema = listSearchSchema({
  status: optionalEnum(["pending", "decided"]),
});

export type ReviewsSearch = z.infer<typeof searchSchema>;

export const Route = createFileRoute("/_app/reviews/")({
  validateSearch: searchSchema,
  search: { middlewares: listSearchMiddlewares<ReviewsSearch>() },
  staticData: { title },
  component: ReviewsPage,
});
