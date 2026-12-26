import { useLingui } from "@lingui/react/macro";

import { isForbiddenError } from "@/api/client";
import { Forbidden } from "@/app/access-pages";
import { EcopaFrame } from "@/features/ecopa/components/ecopa-frame";
import { ReconcileSection } from "@/features/ecopa/components/reconcile-section";
import { useCanManagePlatform, useEcopaIntegration } from "@/features/ecopa/queries";
import { ErrorState } from "@/shared/async/error-state";
import { LoadingStatus, SkeletonBlock, SkeletonText } from "@/shared/async/skeletons";

export function EcopaSyncPage() {
  const { t } = useLingui();
  const allowed = useCanManagePlatform();
  const integration = useEcopaIntegration(allowed);

  if (!allowed) return <Forbidden embedded />;
  if (isForbiddenError(integration.error))
    return <Forbidden embedded requestId={integration.error.requestId} />;

  if (integration.data) return <ReconcileSection integration={integration.data} />;
  return (
    <EcopaFrame
      actions={
        integration.isPending ? (
          <SkeletonBlock className="h-9 w-9 rounded-lg sm:w-44 pointer-coarse:h-11" />
        ) : null
      }
    >
      {integration.isPending ? (
        <>
          <SkeletonText width="9rem" className="h-5" />
          <SkeletonBlock className="h-64 rounded-xl" />
          <LoadingStatus />
        </>
      ) : (
        <ErrorState
          title={t`Integration couldn’t be loaded`}
          error={integration.error}
          onRetry={() => void integration.refetch()}
        />
      )}
    </EcopaFrame>
  );
}
