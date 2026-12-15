import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";

import { NewProjectPage } from "@/features/projects/components/new-project-page";
import { searchObject, uuid } from "@/shared/lib/search";

const title = msg`Create project`;

const searchSchema = searchObject({
  template: uuid,
});

export const Route = createFileRoute("/_app/projects/new")({
  validateSearch: searchSchema,
  staticData: { title },
  component: NewProjectPage,
});
