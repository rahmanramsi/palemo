import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";

import { ObjectiveImportPage } from "@/features/objective-import/components/import-page";
import { type InferSearch, searchObject, uuid, yearParam } from "@/shared/lib/search";

const title = msg`Import objectives`;

const searchSchema = searchObject({
  division: uuid,
  year: yearParam,
});

export type ObjectiveImportSearch = InferSearch<typeof searchSchema>;

export const Route = createFileRoute("/_app/division/import")({
  validateSearch: searchSchema,
  staticData: { title },
  component: ObjectiveImportPage,
});
