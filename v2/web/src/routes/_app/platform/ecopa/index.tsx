import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";

import { PlatformEcopaPage } from "@/features/ecopa/components/platform-page";

const title = msg`Configuration`;

export const Route = createFileRoute("/_app/platform/ecopa/")({
  staticData: { title },
  component: PlatformEcopaPage,
});
