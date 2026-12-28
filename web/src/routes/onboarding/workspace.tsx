import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";

import { OnboardingWorkspacePage } from "@/features/ecopa/components/onboarding-page";

const title = msg`Set up organization`;

export const Route = createFileRoute("/onboarding/workspace")({
  staticData: { title },
  component: OnboardingWorkspacePage,
});
