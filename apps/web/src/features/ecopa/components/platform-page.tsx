import { useLingui } from "@lingui/react/macro";
import { Navigate } from "@tanstack/react-router";

import { isForbiddenError } from "@/api/client";
import { Forbidden } from "@/app/access-pages";
import { ApiTokenSection, ApiTokenSkeleton } from "@/features/ecopa/components/api-token-section";
import {
  IntegrationStatus,
  IntegrationStatusSkeleton,
} from "@/features/ecopa/components/integration-status";
import { EcopaFrame } from "@/features/ecopa/components/ecopa-frame";
import { useCanManagePlatform, useEcopaIntegration } from "@/features/ecopa/queries";
import { ErrorState } from "@/shared/async/error-state";
import { SettingsCard, SettingsSections } from "@/shared/components/settings-frame";
import { useLegacySearchParam } from "@/shared/lib/legacy-search";
import { defaultPageSize, isPageSize } from "@/shared/lib/search";

export function PlatformEcopaPage() {
  const { t } = useLingui();
  const allowed = useCanManagePlatform();
  const legacyCursor = useLegacySearchParam("cursor");
  const legacyLimit = Number(useLegacySearchParam("limit"));
  const integration = useEcopaIntegration(allowed && !legacyCursor);
  if (legacyCursor) {
    return (
      <Navigate
        to="/platform/ecopa/sync"
        search={{
          cursor: legacyCursor,
          limit: isPageSize(legacyLimit) ? legacyLimit : defaultPageSize,
        }}
        replace
      />
    );
  }

  if (!allowed) return <Forbidden embedded />;
  if (isForbiddenError(integration.error))
    return <Forbidden embedded requestId={integration.error.requestId} />;

  const data = integration.data;
  return (
    <EcopaFrame page="configuration" width="form">
      <SettingsSections>
        {data ? (
          <ApiTokenSection hasToken={data.has_api_token} />
        ) : integration.isPending ? (
          <ApiTokenSkeleton />
        ) : null}
        <SettingsCard id="ecopa-status-heading" heading={t`Status`}>
          {integration.isPending ? (
            <IntegrationStatusSkeleton />
          ) : data ? (
            <IntegrationStatus integration={data} />
          ) : (
            <ErrorState
              title={t`Integration couldn’t be loaded`}
              error={integration.error}
              onRetry={() => void integration.refetch()}
            />
          )}
        </SettingsCard>
      </SettingsSections>
    </EcopaFrame>
  );
}
