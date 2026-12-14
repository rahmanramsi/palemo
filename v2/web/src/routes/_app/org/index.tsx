import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";
import type { z } from "zod/mini";

import { OrgPage } from "@/features/org/components/org-page";
import {
  listSearchMiddlewares,
  listSearchSchema,
  optionalBoolean,
  optionalEnum,
  optionalText,
} from "@/shared/lib/search";

const title = msg`Divisions`;

// `q`: division name search (GET /divisions `q`, 1–100 characters). `archived=true`: the
// "Archived" filter (GET /divisions `archived=true`); anything else = active divisions.
const searchSchema = listSearchSchema({
  q: optionalText(100),
  archived: optionalBoolean,
  new: optionalEnum(["division"]),
});

// Admin screen (J-A1): Organization › Divisions; settings are on /org/settings. The API authorizes every call; /me permissions only hide navigation.
export const Route = createFileRoute("/_app/org/")({
  validateSearch: searchSchema,
  search: { middlewares: listSearchMiddlewares<z.infer<typeof searchSchema>>() },
  staticData: { title },
  component: OrgPage,
});
