import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";

import { KnowledgeNewDocumentPage } from "@/features/knowledge/editor/knowledge-new-document-page";
import { optionalEnum, searchObject } from "@/shared/lib/search";

const title = msg`New document`;

const searchSchema = searchObject({ template: optionalEnum(["blank", "sop", "guide"]) });

export const Route = createFileRoute("/_app/knowledge/new")({
  validateSearch: searchSchema,
  staticData: { title },
  component: KnowledgeNewDocumentPage,
});
