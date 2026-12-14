// Organization › Settings (IA-8, IA-24, IA-33): tenant-wide settings as read-only summaries with
// "Edit" per section and a save per section. One column, the shared settings frame (F-r4-041). Admin only.
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { useState } from "react";

import { isForbiddenError } from "@/api/client";
import { Forbidden } from "@/app/access-pages";
import { AppearanceSection } from "@/features/org/components/appearance-section";
import { AuditRetentionSection } from "@/features/org/components/audit-retention-section";
import { OrgSectionNav } from "@/features/org/components/org-section-nav";
import { TimeZoneSection } from "@/features/org/components/time-zone-section";
import { useTenant } from "@/features/org/queries";
import { useCanManageTenant } from "@/features/org/use-can-manage-org";
import { ErrorState } from "@/shared/async/error-state";
import { PageHeader } from "@/shared/components/page";
import { SettingsPage, SettingsSections } from "@/shared/components/settings-frame";

// Same object header as /org (IA-36); "Settings" is the active section link.
const title = msg`Organization`;

export function OrgSettingsPage() {
  const canManageTenant = useCanManageTenant();
  if (!canManageTenant) return <Forbidden embedded />;
  return <OrgSettingsContent />;
}

// GET /tenant only for users who may manage the tenant (no request behind the forbidden page).
function OrgSettingsContent() {
  const tenant = useTenant();
  if (isForbiddenError(tenant.error))
    return <Forbidden embedded requestId={tenant.error.requestId} />;
  return (
    <SettingsPage>
      <PageHeader title={title} />
      <OrgSectionNav />
      <OrgSettingsSections />
    </SettingsPage>
  );
}

function OrgSettingsSections() {
  const { t } = useLingui();
  const tenant = useTenant();
  // GET /tenant failed with nothing cached: one page-level error with retry. `errorUpdateCount`
  // keeps the error visible while a retry is in flight (pending again, `error` cleared), so the
  // alert does not blink away.
  const failed = tenant.data === undefined && tenant.errorUpdateCount > 0;
  const [lastError, setLastError] = useState<unknown>(null);
  if (tenant.error && tenant.error !== lastError) setLastError(tenant.error);

  if (failed)
    return (
      <ErrorState
        title={t`Settings couldn’t be loaded`}
        error={tenant.error ?? lastError}
        onRetry={() => void tenant.refetch()}
      />
    );
  return (
    <SettingsSections>
      <TimeZoneSection />
      <AuditRetentionSection />
      <AppearanceSection />
    </SettingsSections>
  );
}
