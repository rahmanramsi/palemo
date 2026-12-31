import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";

import { SettingsPage } from "@/features/settings/components/settings-page";

const title = msg`My settings`;

export const Route = createFileRoute("/_app/settings")({
  staticData: { title },
  component: SettingsPage,
});
