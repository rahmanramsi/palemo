import { msg } from "@lingui/core/macro";
import { createFileRoute, redirect } from "@tanstack/react-router";

import { KnowledgeSort } from "@/api/generated/model/knowledgeSort";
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
  sort: optionalEnum(KnowledgeSort),
  doc: uuid,
});

export type KnowledgeSearch = InferSearch<typeof searchSchema>;

export const Route = createFileRoute("/_app/knowledge/")({
  validateSearch: searchSchema,
  beforeLoad: ({ search: { doc } }) => {
    if (doc) throw redirect({ to: "/knowledge/$id", params: { id: doc }, replace: true });
  },
  staticData: { title },
  component: KnowledgeListPage,
});
