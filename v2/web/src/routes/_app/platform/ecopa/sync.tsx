import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";
import type { z } from "zod/mini";

import { EcopaSyncPage } from "@/features/ecopa/components/sync-page";
import { listSearchMiddlewares, listSearchSchema } from "@/shared/lib/search";

const title = msg`Account sync`;

// cursor/limit page the reconciliation runs list.
const searchSchema = listSearchSchema({});

// W9: POST /platform/ecopa/reconcile and GET …/reconcile/runs (platform admin; 403 otherwise).
export const Route = createFileRoute("/_app/platform/ecopa/sync")({
  validateSearch: searchSchema,
  search: { middlewares: listSearchMiddlewares<z.infer<typeof searchSchema>>() },
  staticData: { title },
  component: EcopaSyncPage,
});
