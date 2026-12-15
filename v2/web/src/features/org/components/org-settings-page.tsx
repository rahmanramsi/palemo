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

const title = msg`Organization`;

export function OrgSettingsPage() {
  const canManageTenant = useCanManageTenant();
  if (!canManageTenant) return <Forbidden embedded />;
  return <OrgSettingsContent />;
}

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
  const failedWithNothingCached = tenant.data === undefined && tenant.errorUpdateCount > 0;
  const [lastError, setLastError] = useState<unknown>(null);
  if (tenant.error && tenant.error !== lastError) setLastError(tenant.error);

  if (failedWithNothingCached)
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
