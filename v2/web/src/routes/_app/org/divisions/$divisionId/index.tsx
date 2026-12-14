import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";
import type { z } from "zod/mini";

import { DivisionPage } from "@/features/org/components/division-page";
import {
  listSearchMiddlewares,
  listSearchSchema,
  optionalEnum,
  optionalText,
  uuid,
} from "@/shared/lib/search";

const title = msg`Division`;

// Division › Teams (IA-36 sibling of /division and /division/members). `new=team` opens the
// create-team dialog, `team=<id>` the team sheet, `supervisors=edit` the supervisors dialog,
// `about=edit` the vision and mission dialog (URL-driven overlays, §8.2).
// `q`: team name search (GET /teams `q`, 1–100 characters).
const searchSchema = listSearchSchema({
  q: optionalText(100),
  new: optionalEnum(["team"]),
  team: uuid,
  supervisors: optionalEnum(["edit"]),
  about: optionalEnum(["edit", "mission"]),
  // Rename dialog of the division frame (F-r3-017).
  rename: optionalEnum(["division"]),
});

export const Route = createFileRoute("/_app/org/divisions/$divisionId/")({
  validateSearch: searchSchema,
  search: { middlewares: listSearchMiddlewares<z.infer<typeof searchSchema>>() },
  staticData: { title },
  component: DivisionPage,
});
