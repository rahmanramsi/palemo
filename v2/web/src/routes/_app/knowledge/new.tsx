import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";

import { KnowledgeCreatePage } from "@/features/knowledge/components/knowledge-create-page";

const title = msg`Create knowledge`;

// POST /knowledge (Idempotency-Key). Markdown textarea + SafeMarkdown preview (EXECUTION decision).
export const Route = createFileRoute("/_app/knowledge/new")({
  staticData: { title },
  component: KnowledgeCreatePage,
});
