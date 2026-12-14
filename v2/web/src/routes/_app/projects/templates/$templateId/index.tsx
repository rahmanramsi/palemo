import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/mini";

import { optionalEnum } from "@/shared/lib/search";

import { TemplateDetailPage } from "@/features/projects/components/template-detail-page";

const title = msg`Project template`;

// `tasks=all`: every task of the plan instead of the first 10 (D-12, like the project detail).
const searchSchema = z.object({ tasks: optionalEnum(["all"]) });

// One template (J-M2): details, task plan, Use for a new project, Edit, Delete. Readable by every
// member; Edit/Delete are shown with `manage_templates` (the API decides, 403).
export const Route = createFileRoute("/_app/projects/templates/$templateId/")({
  validateSearch: searchSchema,
  staticData: { title },
  component: TemplateDetailPage,
});
