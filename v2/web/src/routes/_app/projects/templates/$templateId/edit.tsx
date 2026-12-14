import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";

import { EditTemplatePage } from "@/features/projects/components/edit-template-page";

const title = msg`Edit template`;

// Template builder pre-filled (manager/admin, UX §8.2 long form on its own route).
export const Route = createFileRoute("/_app/projects/templates/$templateId/edit")({
  staticData: { title },
  component: EditTemplatePage,
});
