import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { Navigate } from "@tanstack/react-router";

import { isForbiddenError } from "@/api/client";
import { Forbidden } from "@/app/access-pages";
import { ApiTokenSection } from "@/features/ecopa/components/api-token-section";
import {
  IntegrationStatus,
  IntegrationStatusSkeleton,
} from "@/features/ecopa/components/integration-status";
import { EcopaSectionNav } from "@/features/ecopa/components/ecopa-section-nav";
import { useCanManagePlatform, useEcopaIntegration } from "@/features/ecopa/queries";
import { ErrorState } from "@/shared/async/error-state";
import { PageHeader } from "@/shared/components/page";
import { SettingsCard, SettingsPage, SettingsSections } from "@/shared/components/settings-frame";
import { useLegacySearchParam } from "@/shared/lib/legacy-search";
import { defaultPageSize, isPageSize } from "@/shared/lib/search";

const title = msg`Ecopa integration`;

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
    <SettingsPage>
      <PageHeader title={title} eyebrow={t`Installation`} />
      <EcopaSectionNav />
      <SettingsSections>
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
        {data ? <ApiTokenSection hasToken={data.has_api_token} /> : null}
      </SettingsSections>
    </SettingsPage>
  );
}
