// Platform admin: Ecopa integration › Configuration (W9, ECOPA.md §12). Only for
// `/me.permissions.manage_platform` (platform admin, display gate; fail closed). Every call is
// authorized by the API (403 `platform_admin_required`). Status and API token only (IA-6): the
// account sync command and its runs are on /platform/ecopa/sync.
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
  // Old links paged the sync runs here (`?cursor=&limit=`): the runs are on /platform/ecopa/sync.
  // The cursor is tied to its page size, so the limit goes along (validated as the sync route's
  // `limit`; out-of-range values fall back to the default).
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
        {/* Token section, then "Delete API token" as the last card (IA-25). */}
        {data ? <ApiTokenSection hasToken={data.has_api_token} /> : null}
      </SettingsSections>
    </SettingsPage>
  );
}
