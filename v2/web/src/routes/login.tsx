import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/mini";

import { LoginPage } from "@/features/ecopa/components/login-page";
import { optionalEnum } from "@/shared/lib/search";

const title = msg`Sign in`;

// `redirect` is re-validated (same-origin path only) by safeRedirectPath before it is used.
// `error` is only ever mapped to known messages (never rendered); `signed_out`/`idp` come from the
// app's own sign-out (W9).
const searchSchema = z.object({
  redirect: z.catch(z.optional(z.string().check(z.maxLength(2048))), undefined),
  error: z.catch(z.optional(z.string().check(z.maxLength(64))), undefined),
  signed_out: optionalEnum(["this_device", "all_devices"]),
  idp: optionalEnum(["ecopa"]),
});

export const Route = createFileRoute("/login")({
  validateSearch: searchSchema,
  staticData: { title },
  component: LoginPage,
});
