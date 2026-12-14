import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";
import type { z } from "zod/mini";

import { UsersPage } from "@/features/users/components/users-page";
import {
  listSearchMiddlewares,
  listSearchSchema,
  optionalBoolean,
  optionalEnum,
  optionalText,
  uuid,
} from "@/shared/lib/search";

const title = msg`Users`;

// Filters per contract (GET /users): role, status, division_id, ecopa_linked (true|false), q (1–100 chars). `new=user` opens the
// "Add user" dialog (UX §8.2). The page component is code-split by autoCodeSplitting.
const searchSchema = listSearchSchema({
  q: optionalText(100),
  role: optionalEnum(["admin", "manager", "supervisor", "staff"]),
  status: optionalEnum(["active", "disabled"]),
  division_id: uuid,
  ecopa_linked: optionalBoolean,
  new: optionalEnum(["user"]),
});

export type UsersSearch = z.infer<typeof searchSchema>;

export const Route = createFileRoute("/_app/users")({
  validateSearch: searchSchema,
  search: { middlewares: listSearchMiddlewares<UsersSearch>() },
  staticData: { title },
  component: UsersPage,
});
