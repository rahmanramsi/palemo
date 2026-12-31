import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";

import { keepNavigationOrigin, originSearchParam } from "@/app/navigation-origin";
import { KnowledgeDocumentPage } from "@/features/knowledge/editor/knowledge-document-page";
import { type InferSearch, optionalEnum, searchObject, uuid } from "@/shared/lib/search";

const title = msg`Knowledge`;

const searchSchema = searchObject({
  from: originSearchParam,
  version: uuid,
  template: optionalEnum(["blank", "sop", "guide"]),
  view: optionalEnum(["pages"]),
  mode: optionalEnum(["edit"]),
});

export const Route = createFileRoute("/_editor/knowledge/$id/")({
  validateSearch: searchSchema,
  search: { middlewares: [keepNavigationOrigin<InferSearch<typeof searchSchema>>()] },
  staticData: { title },
  component: KnowledgeDocumentPage,
});
