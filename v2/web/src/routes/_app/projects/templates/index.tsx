import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";
import type { z } from "zod/mini";

import { TemplatesPage } from "@/features/projects/components/templates-page";
import { listSearchMiddlewares, listSearchSchema, optionalText } from "@/shared/lib/search";

const title = msg`Project templates`;

// GET /project-templates pages by cursor (ordered by name); `q` searches the name (1–100). A row
// opens /projects/templates/$templateId. The old preview-sheet param `?template=<id>` redirects to
// that page (in TemplatesPage: no entry-chunk code).
const searchSchema = listSearchSchema({
  q: optionalText(100),
});

export type TemplatesSearch = z.infer<typeof searchSchema>;

export const Route = createFileRoute("/_app/projects/templates/")({
  validateSearch: searchSchema,
  search: { middlewares: listSearchMiddlewares<TemplatesSearch>() },
  staticData: { title },
  component: TemplatesPage,
});
