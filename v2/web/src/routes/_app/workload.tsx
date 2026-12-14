import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/mini";

import { DashboardWorkloadPage } from "@/features/dashboard/components/workload-page";
import { isoWeek, uuid } from "@/shared/lib/search";

const title = msg`Workload`;

// W6 (J-V3): GET /dashboard/workload?division_id=&week=YYYY-Www. `division_id` is required by the
// API; without it the page picks the caller's first readable division. Week default: current week.
const searchSchema = z.object({
  division_id: uuid,
  week: isoWeek,
});

export const Route = createFileRoute("/_app/workload")({
  validateSearch: searchSchema,
  staticData: { title },
  component: DashboardWorkloadPage,
});
