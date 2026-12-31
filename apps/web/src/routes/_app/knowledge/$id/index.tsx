import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";

import { keepNavigationOrigin, originSearchParam } from "@/app/navigation-origin";
import { KnowledgeDocumentPage } from "@/features/knowledge/document/knowledge-document-page";
import { type InferSearch, searchObject, uuid } from "@/shared/lib/search";

const title = msg`Knowledge`;

const searchSchema = searchObject({
  from: originSearchParam,
  version: uuid,
});

export const Route = createFileRoute("/_app/knowledge/$id/")({
  validateSearch: searchSchema,
  search: { middlewares: [keepNavigationOrigin<InferSearch<typeof searchSchema>>()] },
  staticData: { title },
  component: KnowledgeDocumentPage,
});
