import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";

import { LoginPage } from "@/features/ecopa/components/login-page";
import { optionalEnum, optionalString, searchObject } from "@/shared/lib/search";

const title = msg`Sign in`;

const searchSchema = searchObject({
  redirect: optionalString(2048),
  error: optionalString(64),
  signed_out: optionalEnum(["this_device", "all_devices"]),
  idp: optionalEnum(["ecopa"]),
});

export const Route = createFileRoute("/login")({
  validateSearch: searchSchema,
  staticData: { title },
  component: LoginPage,
});
