// Platform admin: Ecopa integration › Account sync (W9): "Sync accounts now" (POST
// /platform/ecopa/reconcile) and the runs list. A workflow command, so it is not on the
// configuration page (IA-6). Display gate `manage_platform` (fail closed); the API decides (403).
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";

import { isForbiddenError } from "@/api/client";
import { Forbidden } from "@/app/access-pages";
import { EcopaSectionNav } from "@/features/ecopa/components/ecopa-section-nav";
import { ReconcileSection } from "@/features/ecopa/components/reconcile-section";
import { useCanManagePlatform, useEcopaIntegration } from "@/features/ecopa/queries";
import { ErrorState } from "@/shared/async/error-state";
import { LoadingStatus, SkeletonBlock } from "@/shared/async/skeletons";
import { PageHeader } from "@/shared/components/page";

// Same object header as the configuration page (IA-36); "Account sync" is the active section link.
const title = msg`Ecopa integration`;

export function EcopaSyncPage() {
  const { t } = useLingui();
  const allowed = useCanManagePlatform();
  const integration = useEcopaIntegration(allowed);

  if (!allowed) return <Forbidden embedded />;
  if (isForbiddenError(integration.error))
    return <Forbidden embedded requestId={integration.error.requestId} />;

  return (
    <>
      <PageHeader title={title} eyebrow={t`Installation`} />
      <EcopaSectionNav />
      {integration.data ? (
        <ReconcileSection integration={integration.data} />
      ) : integration.isPending ? (
        <div className="grid gap-4">
          <SkeletonBlock className="h-9 w-48 rounded-lg" />
          <SkeletonBlock className="h-64 rounded-xl" />
          <LoadingStatus />
        </div>
      ) : (
        <ErrorState
          title={t`Integration couldn’t be loaded`}
          error={integration.error}
          onRetry={() => void integration.refetch()}
        />
      )}
    </>
  );
}
