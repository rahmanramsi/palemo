import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/mini";

import { NewProjectPage } from "@/features/projects/components/new-project-page";
import { uuid } from "@/shared/lib/search";

const title = msg`Create project`;

// `template=<id>` preselects a project template (shareable link; the form keeps it in sync).
const searchSchema = z.object({
  template: uuid,
});

export const Route = createFileRoute("/_app/projects/new")({
  validateSearch: searchSchema,
  staticData: { title },
  component: NewProjectPage,
});
