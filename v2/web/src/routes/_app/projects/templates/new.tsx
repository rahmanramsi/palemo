import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";

import { NewTemplatePage } from "@/features/projects/components/new-template-page";

const title = msg`Create template`;

export const Route = createFileRoute("/_app/projects/templates/new")({
  staticData: { title },
  component: NewTemplatePage,
});
