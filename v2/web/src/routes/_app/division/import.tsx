import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/mini";

import { ObjectiveImportPage } from "@/features/objective-import/components/import-page";
import { uuid, yearParam } from "@/shared/lib/search";

const title = msg`Import objectives`;

// Division › Import objectives (PLAN §4; contract-web.md §C): template download, .xlsx upload
// (≤ 10 MiB), preview per entity/row, confirm (Idempotency-Key), "Export Excel". Reached from the
// "Import from Excel" header action of Division › Objectives. No division → Division › Objectives.
const searchSchema = z.object({
  division: uuid,
  year: yearParam,
});

export type ObjectiveImportSearch = z.infer<typeof searchSchema>;

export const Route = createFileRoute("/_app/division/import")({
  validateSearch: searchSchema,
  staticData: { title },
  component: ObjectiveImportPage,
});
