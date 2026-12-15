import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";

import { KnowledgeEditorPage } from "@/features/knowledge/editor/knowledge-editor-page";
import { optionalEnum, searchObject } from "@/shared/lib/search";

const title = msg`Edit document`;

const searchSchema = searchObject({ template: optionalEnum(["blank", "sop", "guide"]) });

export const Route = createFileRoute("/_editor/knowledge/$id/edit")({
  validateSearch: searchSchema,
  staticData: { title },
  component: KnowledgeEditorPage,
});
