import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";

import { EcopaSyncPage } from "@/features/ecopa/components/sync-page";
import { type InferSearch, listSearchMiddlewares, listSearchSchema } from "@/shared/lib/search";

const title = msg`Account sync`;

const searchSchema = listSearchSchema({});

export const Route = createFileRoute("/_app/platform/ecopa/sync")({
  validateSearch: searchSchema,
  search: { middlewares: listSearchMiddlewares<InferSearch<typeof searchSchema>>() },
  staticData: { title },
  component: EcopaSyncPage,
});
