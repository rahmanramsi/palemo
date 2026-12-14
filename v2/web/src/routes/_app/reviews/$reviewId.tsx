import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";

import { ReviewDetailPage } from "@/features/reviews/components/review-detail-page";

const title = msg`Review`;

// One review with task context and the decision panel (J-V2): GET /reviews/{review_id},
// POST /reviews/{review_id}/decision. A page (not a ?review= overlay) so a review is linkable and
// Back returns to the queue with its filters. Not readable / other tenant → 404 "not found".
export const Route = createFileRoute("/_app/reviews/$reviewId")({
  staticData: { title },
  component: ReviewDetailPage,
});
