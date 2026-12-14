import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";

import { OrgSettingsPage } from "@/features/org/components/org-settings-page";

// Tab name: the document title reads "Settings – Organization – Palemo" (D-18).
const title = msg`Settings`;

// Admin (IA-33): organization-wide settings (time zone, audit log retention, appearance), one
// section each with its own save. `manage_tenant` only hides the page; PATCH /tenant answers 403.
export const Route = createFileRoute("/_app/org/settings")({
  staticData: { title },
  component: OrgSettingsPage,
});
