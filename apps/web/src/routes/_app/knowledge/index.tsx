import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";

import { KnowledgeListPage } from "@/features/knowledge/components/knowledge-list-page";
import {
  type InferSearch,
  optionalEnum,
  searchObject,
  searchQuery,
  uuid,
} from "@/shared/lib/search";

const title = msg`Knowledge`;

const searchSchema = searchObject({
  q: searchQuery,
  kind: optionalEnum(["sop", "guide", "reference", "note"]),
  status: optionalEnum(["draft"]),
  comments: optionalEnum(["open"]),
  source: optionalEnum(["shared"]),
  doc: uuid,
});

export type KnowledgeSearch = InferSearch<typeof searchSchema>;

export const Route = createFileRoute("/_app/knowledge/")({
  validateSearch: searchSchema,
  staticData: { title },
  component: KnowledgeListPage,
});
