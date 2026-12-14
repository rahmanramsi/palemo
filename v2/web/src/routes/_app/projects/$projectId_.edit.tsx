import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";

import { EditProjectPage } from "@/features/projects/components/edit-project-page";

const title = msg`Edit project`;

// Own route (UX §8.2: five fields with a long description; F-r3-029). Not nested in the project
// page (`$projectId_`), so it replaces it. PATCH /projects/{id} with If-Match; changed fields only.
export const Route = createFileRoute("/_app/projects/$projectId_/edit")({
  staticData: { title },
  component: EditProjectPage,
});
