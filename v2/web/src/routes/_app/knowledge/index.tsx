import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";

import { originSearchParam } from "@/app/navigation-origin";
import { KnowledgeListPage } from "@/features/knowledge/components/knowledge-list-page";
import {
  type InferSearch,
  listSearchMiddlewares,
  listSearchSchema,
  optionalEnum,
  searchQuery,
  uuid,
} from "@/shared/lib/search";

const title = msg`Knowledge`;

const searchSchema = listSearchSchema({
  q: searchQuery,
  kind: optionalEnum(["sop", "guide", "reference", "note"]),
  division_id: uuid,
  status: optionalEnum(["draft"]),
  comments: optionalEnum(["open"]),
  from: originSearchParam,
});

export type KnowledgeSearch = InferSearch<typeof searchSchema>;

export const Route = createFileRoute("/_app/knowledge/")({
  validateSearch: searchSchema,
  search: { middlewares: listSearchMiddlewares<KnowledgeSearch>() },
  staticData: { title },
  component: KnowledgeListPage,
});
