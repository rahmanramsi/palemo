import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";

import { KnowledgeEditPage } from "@/features/knowledge/components/knowledge-edit-page";

const title = msg`Edit knowledge`;

// PATCH /knowledge/{knowledge_id} with If-Match; only changed fields are sent (W3 lesson).
export const Route = createFileRoute("/_app/knowledge/$id/edit")({
  staticData: { title },
  component: KnowledgeEditPage,
});
