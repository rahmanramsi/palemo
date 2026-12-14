import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";
import type { z } from "zod/mini";

import { KnowledgeListPage } from "@/features/knowledge/components/knowledge-list-page";
import {
  listSearchMiddlewares,
  listSearchSchema,
  optionalEnum,
  searchQuery,
  uuid,
} from "@/shared/lib/search";

const title = msg`Knowledge`;

// Filters per contract (GET /knowledge): q (1–200, full-text), kind, division_id. Order is fixed
// (updated_at DESC), so there is no sort param. The page component is code-split.
const searchSchema = listSearchSchema({
  q: searchQuery,
  kind: optionalEnum(["sop", "guide", "reference", "note"]),
  division_id: uuid,
});

export type KnowledgeSearch = z.infer<typeof searchSchema>;

export const Route = createFileRoute("/_app/knowledge/")({
  validateSearch: searchSchema,
  search: { middlewares: listSearchMiddlewares<KnowledgeSearch>() },
  staticData: { title },
  component: KnowledgeListPage,
});
