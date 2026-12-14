import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/mini";

import { DashboardDurationsPage } from "@/features/dashboard/components/durations-page";
import { isoDate, optionalText, uuid } from "@/shared/lib/search";

const title = msg`Project durations`;

// W6 (J-M4): GET /dashboard/durations?project_type=&division_id=&from=&to=. Defaults (API):
// from = January 1, to = today (org time zone); range ≤ 1830 days, else 400 invalid_parameter.
const searchSchema = z.object({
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
