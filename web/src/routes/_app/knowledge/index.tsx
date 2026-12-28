import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";

import { KnowledgeListPage } from "@/features/knowledge/components/knowledge-list-page";
import {
  type InferSearch,
  listSearchMiddlewares,
  listSearchSchema,
  optionalEnum,
  searchQuery,
} from "@/shared/lib/search";

const title = msg`Knowledge`;

const searchSchema = listSearchSchema({
  q: searchQuery,
  kind: optionalEnum(["sop", "guide", "reference", "note"]),
  status: optionalEnum(["draft"]),
  comments: optionalEnum(["open"]),
  source: optionalEnum(["shared"]),
});

export type KnowledgeSearch = InferSearch<typeof searchSchema>;

export const Route = createFileRoute("/_app/knowledge/")({
  validateSearch: searchSchema,
  search: { middlewares: listSearchMiddlewares<KnowledgeSearch>() },
  staticData: { title },
  component: KnowledgeListPage,
});
