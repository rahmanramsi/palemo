import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";

import { optionalEnum, searchObject } from "@/shared/lib/search";

import { TemplateDetailPage } from "@/features/projects/components/template-detail-page";

const title = msg`Project template`;

const searchSchema = searchObject({ tasks: optionalEnum(["all"]) });

export const Route = createFileRoute("/_app/projects/templates/$templateId/")({
  validateSearch: searchSchema,
  staticData: { title },
  component: TemplateDetailPage,
});
