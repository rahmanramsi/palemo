import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";

import { EditProjectPage } from "@/features/projects/components/edit-project-page";

const title = msg`Edit project`;

export const Route = createFileRoute("/_app/projects/$projectId_/edit")({
  staticData: { title },
  component: EditProjectPage,
});
