import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";

import { NewProjectPage } from "@/features/projects/components/new-project-page";

const title = msg`Create project`;

export const Route = createFileRoute("/_app/projects/new")({
  staticData: { title },
  component: NewProjectPage,
});
