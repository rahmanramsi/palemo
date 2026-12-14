import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";

import { PlatformEcopaPage } from "@/features/ecopa/components/platform-page";

// Tab name: "Configuration – Ecopa integration – Palemo"; the page <h1> is the shared object
// header "Ecopa integration" (IA-36, F-r5-008).
const title = msg`Configuration`;

// W9 (Installation › Ecopa integration): configuration only (status, API token; IA-6). Account
// sync runs and "Sync accounts now" are on /platform/ecopa/sync (old `?cursor=` links redirect there, in the page). Shown in the nav only when
// `/me.permissions.manage_platform`; the API answers 403 `platform_admin_required` otherwise.
export const Route = createFileRoute("/_app/platform/ecopa/")({
  staticData: { title },
  component: PlatformEcopaPage,
});
