import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";

import { DashboardDurationsPage } from "@/features/dashboard/components/durations-page";
import { isoDate, optionalText, searchObject, uuid } from "@/shared/lib/search";

const title = msg`Project durations`;

const searchSchema = searchObject({
  project_type: optionalText(100),
  division_id: uuid,
  from: isoDate,
  to: isoDate,
});

export const Route = createFileRoute("/_app/project-durations")({
  validateSearch: searchSchema,
  staticData: { title },
  component: DashboardDurationsPage,
});
