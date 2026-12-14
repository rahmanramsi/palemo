import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";
import type { z } from "zod/mini";

import { DivisionMembersPage } from "@/features/objectives/components/division-members-page";
import {
  listSearchMiddlewares,
  listSearchSchema,
  optionalEnum,
  uuid,
  yearParam,
} from "@/shared/lib/search";

const title = msg`Members`;

// Sibling page of /division (IA-36): same division header and switchers, so `year` and the
// vision/mission overlay (`about=edit`) are kept while moving between the two.
const searchSchema = listSearchSchema({
  division: uuid,
  year: yearParam,
  about: optionalEnum(["edit", "mission"]),
  // Rename dialog of the division frame (F-r3-017).
  rename: optionalEnum(["division"]),
  // Supervisors dialog of the division frame (F-r5-007).
  supervisors: optionalEnum(["edit"]),
});

export const Route = createFileRoute("/_app/division/members")({
  validateSearch: searchSchema,
  search: { middlewares: listSearchMiddlewares<z.infer<typeof searchSchema>>() },
  staticData: { title },
  component: DivisionMembersPage,
});
