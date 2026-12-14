import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";

import { KnowledgeDetailPage } from "@/features/knowledge/components/knowledge-detail-page";

const title = msg`Knowledge`;

// GET /knowledge/{knowledge_id}, rendered with SafeMarkdown. Not readable / other tenant → 404.
export const Route = createFileRoute("/_app/knowledge/$id/")({
  staticData: { title },
  component: KnowledgeDetailPage,
});
