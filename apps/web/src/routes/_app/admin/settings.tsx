import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";

import { OrgSettingsPage } from "@/features/org/components/org-settings-page";

const title = msg`Settings`;

export const Route = createFileRoute("/_app/admin/settings")({
  staticData: { title },
  component: OrgSettingsPage,
});
