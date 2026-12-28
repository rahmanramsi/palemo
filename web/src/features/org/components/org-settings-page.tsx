import { useLingui } from "@lingui/react/macro";
import { useState } from "react";

import { isForbiddenError } from "@/api/client";
import { Forbidden } from "@/app/access-pages";
import { AuditRetentionSection } from "@/features/org/components/audit-retention-section";
import { TimeZoneSection } from "@/features/org/components/time-zone-section";
import { useTenant } from "@/features/org/queries";
import { useCanManageTenant } from "@/features/org/use-can-manage-org";
import { ErrorState } from "@/shared/async/error-state";
import { PageFrame } from "@/shared/components/page-frame";
import { SettingsSections } from "@/shared/components/settings-frame";

export function OrgSettingsPage() {
  const canManageTenant = useCanManageTenant();
  if (!canManageTenant) return <Forbidden embedded />;
  return <OrgSettingsContent />;
}

function OrgSettingsContent() {
  const { t } = useLingui();
  const tenant = useTenant();
  if (isForbiddenError(tenant.error))
    return <Forbidden embedded requestId={tenant.error.requestId} />;
  return (
    <PageFrame title={t`Settings`} width="form">
      <OrgSettingsSections />
    </PageFrame>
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
    </SettingsSections>
  );
}
