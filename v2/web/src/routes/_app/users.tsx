import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";

import { UsersPage } from "@/features/users/components/users-page";
import {
  type InferSearch,
  listSearchMiddlewares,
  listSearchSchema,
  optionalBoolean,
  optionalEnum,
  optionalText,
  uuid,
} from "@/shared/lib/search";

const title = msg`Users`;

const searchSchema = listSearchSchema({
  q: optionalText(100),
  role: optionalEnum(["admin", "manager", "supervisor", "staff"]),
  status: optionalEnum(["active", "disabled"]),
  division_id: uuid,
  ecopa_linked: optionalBoolean,
  new: optionalEnum(["user"]),
});

export type UsersSearch = InferSearch<typeof searchSchema>;

export const Route = createFileRoute("/_app/users")({
  validateSearch: searchSchema,
  search: { middlewares: listSearchMiddlewares<UsersSearch>() },
  staticData: { title },
  component: UsersPage,
});
