import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";

import { OrgPage } from "@/features/org/components/org-page";
import {
  type InferSearch,
  listSearchMiddlewares,
  listSearchSchema,
  optionalBoolean,
  optionalEnum,
  optionalText,
} from "@/shared/lib/search";

const title = msg`Divisions`;

const searchSchema = listSearchSchema({
  q: optionalText(100),
  archived: optionalBoolean,
  new: optionalEnum(["division"]),
});

export const Route = createFileRoute("/_app/org/")({
  validateSearch: searchSchema,
  search: { middlewares: listSearchMiddlewares<InferSearch<typeof searchSchema>>() },
  staticData: { title },
  component: OrgPage,
});
