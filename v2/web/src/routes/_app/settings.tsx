import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";

import { SettingsPage } from "@/features/settings/components/settings-page";

const title = msg`My settings`;

// Personal settings (IA-34): profile, language, theme. Every role; opened from the user menu
// (md+) and "More" (phones). The page component is code-split by autoCodeSplitting.
export const Route = createFileRoute("/_app/settings")({
  staticData: { title },
  component: SettingsPage,
});
