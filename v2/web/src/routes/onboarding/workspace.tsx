import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";

import { OnboardingWorkspacePage } from "@/features/ecopa/components/onboarding-page";

const title = msg`Set up organization`;

// W9: outside the `_app` guard (no session yet). The Ecopa callback sets the HttpOnly onboarding
// cookie; GET /auth/ecopa/onboarding answers 401 without it (the page then goes to /login).
export const Route = createFileRoute("/onboarding/workspace")({
  staticData: { title },
  component: OnboardingWorkspacePage,
});
