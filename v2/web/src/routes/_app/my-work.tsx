import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";

import { MyWorkPage } from "@/features/my-work/components/my-work-page";
import {
  enumWithDefault,
  type InferSearch,
  optionalEnum,
  searchObject,
  searchQuery,
  uuid,
} from "@/shared/lib/search";

const title = msg`My work`;

const searchSchema = searchObject({
  due: enumWithDefault(["today", "overdue", "week", "all", "closed"], "today"),
  q: searchQuery,
  new: optionalEnum(["task"]),
  division_id: uuid,
  kpi: uuid,
  checkin: optionalEnum(["new", "all"]),
  view: optionalEnum(["board"]),
  rejected: optionalEnum(["show"]),
});

export type MyWorkSearch = InferSearch<typeof searchSchema>;

export const Route = createFileRoute("/_app/my-work")({
  validateSearch: searchSchema,
  staticData: { title },
  component: MyWorkPage,
});
