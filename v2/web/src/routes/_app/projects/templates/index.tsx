import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";

import { TemplatesPage } from "@/features/projects/components/templates-page";
import {
  type InferSearch,
  listSearchMiddlewares,
  listSearchSchema,
  optionalText,
} from "@/shared/lib/search";

const title = msg`Project templates`;

const searchSchema = listSearchSchema({
  q: optionalText(100),
});

export type TemplatesSearch = InferSearch<typeof searchSchema>;

export const Route = createFileRoute("/_app/projects/templates/")({
  validateSearch: searchSchema,
  search: { middlewares: listSearchMiddlewares<TemplatesSearch>() },
  staticData: { title },
  component: TemplatesPage,
});
